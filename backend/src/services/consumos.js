import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { findConsumptions, findSession } from '../models/cuentas.js';
import { findProduct } from '../models/productos.js';
import { accountSnapshotWithPlayers } from './cuentas.js';
import { enqueuePushNotifications, listSessionPushRecipients } from './notificaciones.js';

export async function registerConsumption(pool, { actor, sessionId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(session.estado === 'ACTIVA' && session.estado_mesa === 'OCUPADA', 409,
      'SESION_NO_ADMITE_CONSUMOS', 'La sesión no admite nuevos consumos.');
    const product = await findProduct(client, input.producto_id, actor.tenantId, true);
    assert(product.activo, 409, 'PRODUCTO_INACTIVO', 'El producto está inactivo.');
    assert(product.stock >= input.cantidad, 409, 'STOCK_INSUFICIENTE', 'No hay stock suficiente.');

    const consumptionId = randomUUID();
    await client.query(`INSERT INTO detalle_consumos
      (id,sesion_id,establecimiento_id,producto_id,nombre_producto,cantidad,precio_unitario_centavos,creado_por)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [
      consumptionId, sessionId, actor.tenantId, product.id, product.nombre,
      input.cantidad, product.precio_centavos, actor.userId,
    ]);
    const newStock = product.stock - input.cantidad;
    await client.query('UPDATE productos SET stock=$1 WHERE id=$2 AND establecimiento_id=$3',
      [newStock, product.id, actor.tenantId]);
    await client.query(`INSERT INTO kardex_movimientos
      (id,establecimiento_id,producto_id,consumo_id,sesion_id,tipo,cantidad,saldo_anterior,
        saldo_nuevo,costo_unitario_centavos,costo_total_centavos,observaciones,creado_por)
       VALUES ($1,$2,$3,$4,$5,'SALIDA_POS',$6,$7,$8,$9,$10,$11,$12)`, [
       randomUUID(), actor.tenantId, product.id, consumptionId, sessionId, -input.cantidad,
       product.stock, newStock, product.costo_unitario_centavos,
       product.costo_unitario_centavos * input.cantidad,
       `Consumo registrado en mesa ${session.numero_mesa}`, actor.userId,
     ]);
    await client.query('UPDATE sesiones_juego SET version=version+1 WHERE id=$1 AND establecimiento_id=$2',
      [sessionId, actor.tenantId]);

    const now = clock();
    const updatedSession = await findSession(client, sessionId, actor.tenantId);
    const updatedConsumptions = await findConsumptions(client, sessionId, actor.tenantId);
    const account = await accountSnapshotWithPlayers(
      client, updatedSession, updatedConsumptions, actor.tenantId, now,
    );
    const eventId = randomUUID();
    await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
      VALUES ($1,$2,'cuenta:actualizada',$3)`, [eventId, actor.tenantId,
      JSON.stringify({ evento_id: eventId, sesion_id: sessionId, cambio: 'CONSUMO_AGREGADO', version: account.version, cuenta: account })]);
    await enqueuePushNotifications(client, {
      tenantId: actor.tenantId,
      tipo: 'CONSUMO_AGREGADO',
      titulo: 'Consumo agregado a tu mesa',
      cuerpo: `${input.cantidad} × ${product.nombre} · Mesa ${session.numero_mesa}`,
      datos: {
        sesion_id: sessionId, mesa_id: session.mesa_id, numero_mesa: session.numero_mesa,
        consumo_id: consumptionId, producto: product.nombre, cantidad: input.cantidad,
        url: '/(app)/cuenta',
      },
      tag: `consumo-${consumptionId}`,
      claveEvento: `consumo:${consumptionId}:agregado`,
      usuarioIds: await listSessionPushRecipients(client, actor.tenantId, sessionId),
      now,
    });
    await client.query('COMMIT');
    return {
      consumo: {
        id: consumptionId,
        producto_id: product.id,
        nombre: product.nombre,
        cantidad: input.cantidad,
        precio_unitario_centavos: product.precio_centavos,
      },
      stock_actual: newStock,
      cuenta: account,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* La conexión ya no permite revertir. */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function cancelConsumption(pool, { actor, sessionId, consumptionId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(!['FINALIZADA', 'CANCELADA'].includes(session.estado), 409,
      'SESION_CERRADA', 'No puede anular consumos de una sesión cerrada.');
    const { rows } = await client.query(`SELECT d.*,
      k.costo_unitario_centavos AS costo_salida_centavos
      FROM detalle_consumos d JOIN kardex_movimientos k
        ON k.consumo_id=d.id AND k.sesion_id=d.sesion_id
        AND k.establecimiento_id=d.establecimiento_id AND k.tipo='SALIDA_POS'
      WHERE d.id=$1 AND d.sesion_id=$2 AND d.establecimiento_id=$3 FOR UPDATE OF d`,
    [consumptionId, sessionId, actor.tenantId]);
    const consumption = rows[0];
    assert(consumption, 404, 'CONSUMO_NO_ENCONTRADO', 'El consumo no existe en esta sesión.');
    assert(Number(consumption.monto_pagado_centavos ?? 0) === 0, 409, 'CONSUMO_PAGADO',
      'Un consumo pagado requiere un reembolso autorizado, no una anulación de comanda.');
    const { rows: previous } = await client.query('SELECT consumo_id FROM consumo_anulaciones WHERE consumo_id=$1',
      [consumptionId]);
    assert(!previous[0], 409, 'CONSUMO_YA_ANULADO', 'El consumo ya fue anulado.');

    const now = clock();
    await client.query(`INSERT INTO consumo_anulaciones
      (consumo_id,sesion_id,establecimiento_id,tipo,motivo,anulado_por,anulado_en)
      VALUES ($1,$2,$3,'NO_ENTREGADO',$4,$5,$6)`, [
      consumptionId, sessionId, actor.tenantId, input.motivo, actor.userId, now,
    ]);
    const product = await findProduct(client, consumption.producto_id, actor.tenantId, true);
    const stockActual = Number(product.stock) + Number(consumption.cantidad);
    assert(Number.isSafeInteger(stockActual) && stockActual <= 1000000000, 409,
      'LIMITE_STOCK', 'La reposición supera el límite de inventario.');
    await client.query('UPDATE productos SET stock=$1,actualizado_en=NOW() WHERE id=$2 AND establecimiento_id=$3',
      [stockActual, product.id, actor.tenantId]);
    await client.query(`INSERT INTO kardex_movimientos
      (id,establecimiento_id,producto_id,consumo_id,sesion_id,tipo,cantidad,saldo_anterior,
       saldo_nuevo,costo_unitario_centavos,costo_total_centavos,observaciones,creado_por)
      VALUES ($1,$2,$3,$4,$5,'ANULACION_CONSUMO',$6,$7,$8,$9,$10,$11,$12)`, [
      randomUUID(), actor.tenantId, product.id, consumptionId, sessionId, consumption.cantidad,
      product.stock, stockActual, consumption.costo_salida_centavos,
      Number(consumption.costo_salida_centavos) * Number(consumption.cantidad),
      `Reposición por corrección de consumo: ${input.motivo}`, actor.userId,
    ]);
    await client.query('UPDATE sesiones_juego SET version=version+1 WHERE id=$1 AND establecimiento_id=$2',
      [sessionId, actor.tenantId]);
    await client.query(`INSERT INTO auditoria
      (id,establecimiento_id,usuario_id,accion,entidad_id,datos) VALUES ($1,$2,$3,'CONSUMO_ANULADO',$4,$5)`, [
      randomUUID(), actor.tenantId, actor.userId, consumptionId,
      JSON.stringify({ sesion_id: sessionId, tipo: 'NO_ENTREGADO', motivo: input.motivo,
        cantidad: consumption.cantidad, producto_id: consumption.producto_id, repuso_stock: true }),
    ]);
    const updatedSession = await findSession(client, sessionId, actor.tenantId);
    const updatedConsumptions = await findConsumptions(client, sessionId, actor.tenantId);
    const account = await accountSnapshotWithPlayers(
      client, updatedSession, updatedConsumptions, actor.tenantId, now,
    );
    const eventId = randomUUID();
    await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
      VALUES ($1,$2,'cuenta:actualizada',$3)`, [eventId, actor.tenantId,
      JSON.stringify({ evento_id: eventId, sesion_id: sessionId, cambio: 'CONSUMO_ANULADO', version: account.version, cuenta: account })]);
    await enqueuePushNotifications(client, {
      tenantId: actor.tenantId,
      tipo: 'CONSUMO_ANULADO',
      titulo: 'Consumo anulado',
      cuerpo: `${consumption.nombre_producto} fue retirado de la Mesa ${session.numero_mesa}.`,
      datos: {
        sesion_id: sessionId, mesa_id: session.mesa_id, numero_mesa: session.numero_mesa,
        consumo_id: consumptionId, producto: consumption.nombre_producto,
        url: '/(app)/cuenta',
      },
      tag: `consumo-${consumptionId}`,
      claveEvento: `consumo:${consumptionId}:anulado`,
      usuarioIds: await listSessionPushRecipients(client, actor.tenantId, sessionId),
      now,
    });
    await client.query('COMMIT');
    return {
      anulacion: { consumo_id: consumptionId, tipo: 'NO_ENTREGADO', motivo: input.motivo, anulado_en: now.toISOString() },
      producto_id: consumption.producto_id, stock_actual: stockActual, cuenta: account,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* La conexión ya no permite revertir. */ }
    throw error;
  } finally { client.release(); }
}
