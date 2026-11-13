import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { findConsumptions, findSession } from '../models/cuentas.js';
import { findProduct } from '../models/productos.js';
import { accountSnapshot } from './cuentas.js';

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
    const account = accountSnapshot(updatedSession, updatedConsumptions, now);
    const eventId = randomUUID();
    await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
      VALUES ($1,$2,'cuenta:actualizada',$3)`, [eventId, actor.tenantId,
      JSON.stringify({ evento_id: eventId, sesion_id: sessionId, version: account.version, cuenta: account })]);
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
