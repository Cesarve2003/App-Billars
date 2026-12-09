import { createHash, randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { findSession, findConsumptions } from '../models/cuentas.js';
import { accountSnapshot, accountSnapshotWithPlayers } from './cuentas.js';
import { enqueuePushNotifications } from './notificaciones.js';

export function requestHash(sessionId, input, imageHash) {
  return createHash('sha256').update(JSON.stringify({
    sessionId, modo: input.modo, version: input.version_cuenta,
    numeroComprobante: input.numero_comprobante,
    monto: input.monto_esperado_centavos, jugador: input.jugador_id ?? null,
    montoTiempo: input.monto_tiempo_centavos, verificado: input.verificado_visualmente,
    items: [...input.items].sort((a, b) => a.consumo_id.localeCompare(b.consumo_id)),
    imageHash,
  })).digest('hex');
}

export function checkoutRequestHash(sessionId, input, images) {
  return createHash('sha256').update(JSON.stringify({
    sessionId,
    input,
    imagenes: images.map((image) => image.sha256),
  })).digest('hex');
}

export async function registerPayment(pool, storage, {
  actor, sessionId, input, key, images,
}, clock = () => new Date()) {
  const client = await pool.connect();
  const fingerprint = checkoutRequestHash(sessionId, input, images);
  const storedKeys = [];
  let committed = false;
  let commitAttempted = false;
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM establecimientos WHERE id=$1 FOR UPDATE', [actor.tenantId]);
    const previous = await client.query(`SELECT request_hash,resultado FROM transacciones_pago
      WHERE establecimiento_id=$1 AND idempotency_key=$2`, [actor.tenantId, key]);
    if (previous.rows[0]) {
      assert(previous.rows[0].request_hash === fingerprint, 409, 'CLAVE_REUTILIZADA',
        'Esta clave ya corresponde a otro pago.');
      await client.query('COMMIT');
      const saved = typeof previous.rows[0].resultado === 'string'
        ? JSON.parse(previous.rows[0].resultado) : previous.rows[0].resultado;
      return { ...saved, repetido: true };
    }

    const transfers = input.asignaciones.flatMap((allocation) => (
      allocation.transferencia ? [allocation.transferencia] : []
    ));
    assert(transfers.every((transfer) => images[transfer.comprobante_indice]), 400,
      'COMPROBANTE_REQUERIDO', 'Cada transferencia requiere una fotografía del comprobante.');
    assert(images.length === transfers.length, 400, 'COMPROBANTES_NO_COINCIDEN',
      'La cantidad de fotografías no coincide con las transferencias registradas.');
    for (const transfer of transfers) {
      const duplicated = await client.query(`SELECT id FROM pagos_metodos
        WHERE establecimiento_id=$1 AND metodo='TRANSFERENCIA'
          AND lower(numero_comprobante)=lower($2)`, [actor.tenantId, transfer.numero_comprobante]);
      assert(!duplicated.rows[0], 409, 'NUMERO_COMPROBANTE_DUPLICADO',
        `El comprobante ${transfer.numero_comprobante} ya fue registrado.`);
    }

    const session = await findSession(client, sessionId, actor.tenantId, true);
    const { rows: shifts } = await client.query(`SELECT id FROM turnos_caja
      WHERE establecimiento_id=$1 AND usuario_id=$2 AND estado='ABIERTO' FOR UPDATE`,
    [actor.tenantId, actor.userId]);
    assert(shifts[0], 409, 'TURNO_CAJA_REQUERIDO', 'Abra un turno de caja antes de registrar cobros.');
    assert(session.estado !== 'FINALIZADA', 409, 'SESION_CERRADA', 'La sesión ya está cerrada.');
    assert(session.estado_mesa === 'OCUPADA', 409, 'MESA_INCONSISTENTE', 'La mesa requiere revisión.');
    assert(session.version === input.version_cuenta, 409, 'CUENTA_CAMBIO',
      'La cuenta cambió. Actualícela antes de cobrar.');
    const consumptions = await findConsumptions(client, sessionId, actor.tenantId);
    assert(consumptions.every((row) => row.inventario_registrado), 409, 'KARDEX_INCOMPLETO',
      'Hay consumos sin una salida de inventario íntegra. Corrija el Kardex antes de cobrar.');
    const now = clock();
    const account = accountSnapshot(session, consumptions, now);
    const amount = input.monto_esperado_centavos;
    assert(amount <= account.saldo_centavos, 409, 'IMPORTE_EXCEDIDO',
      'El pago supera el saldo pendiente de la cuenta.');
    assert(input.modo !== 'TOTAL' || amount === account.saldo_centavos, 409, 'IMPORTE_CAMBIO',
      'El total cambió. Actualice la cuenta antes de cobrar.');

    const { rows: players } = await client.query(`SELECT id,alias,usuario_id FROM sesion_jugadores
      WHERE sesion_id=$1 AND establecimiento_id=$2`, [sessionId, actor.tenantId]);
    const playerById = new Map(players.map((player) => [player.id, player]));
    for (const allocation of input.asignaciones) {
      if (allocation.jugador_id) {
        assert(playerById.has(allocation.jugador_id), 400, 'JUGADOR_INVALIDO',
          'Uno de los integrantes no pertenece a esta sesión.');
      }
    }

    const portions = allocateAccountAmount(account, consumptions, amount);
    const paymentId = randomUUID();
    const firstTransfer = transfers[0];
    const firstImage = firstTransfer ? images[firstTransfer.comprobante_indice] : null;
    const firstStorageKey = firstTransfer ? `${randomUUID()}.jpg` : null;
    const methodTypes = new Set(input.asignaciones.flatMap((allocation) => [
      ...(allocation.efectivo_centavos ? ['EFECTIVO'] : []),
      ...(allocation.transferencia ? ['TRANSFERENCIA'] : []),
    ]));
    const method = methodTypes.size > 1 ? 'MIXTO' : [...methodTypes][0];
    await client.query(`INSERT INTO transacciones_pago
      (id,establecimiento_id,sesion_id,cajero_id,turno_caja_id,metodo,estado,monto_centavos,
       comprobante_img_url,comprobante_storage_key,comprobante_sha256,comprobante_mime,
       idempotency_key,request_hash,resultado,verificado_visualmente,numero_comprobante)
      VALUES ($1,$2,$3,$4,$5,$6,'VALIDADO',$7,$8,$9,$10,$11,$12,$13,'{}',$14,$15)`, [
      paymentId, actor.tenantId, sessionId, actor.userId, shifts[0].id, method, amount,
      firstTransfer ? `/api/pagos/${paymentId}/comprobante` : null,
      firstStorageKey, firstImage?.sha256 ?? null, firstTransfer ? 'image/jpeg' : null,
      key, fingerprint, firstTransfer ? true : null, firstTransfer?.numero_comprobante ?? null,
    ]);

    const allocationResults = [];
    for (const allocation of input.asignaciones) {
      const allocationId = randomUUID();
      const player = allocation.jugador_id ? playerById.get(allocation.jugador_id) : null;
      const allocationAmount = allocation.efectivo_centavos
        + (allocation.transferencia?.monto_centavos ?? 0);
      await client.query(`INSERT INTO pagos_asignaciones
        (id,pago_id,sesion_id,establecimiento_id,jugador_id,jugador_alias,monto_centavos)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [
        allocationId, paymentId, sessionId, actor.tenantId, allocation.jugador_id ?? null,
        player?.alias ?? 'Cuenta general de la mesa', allocationAmount,
      ]);
      const methods = [];
      if (allocation.efectivo_centavos) {
        const methodId = randomUUID();
        await client.query(`INSERT INTO pagos_metodos
          (id,asignacion_id,pago_id,establecimiento_id,metodo,monto_centavos)
          VALUES ($1,$2,$3,$4,'EFECTIVO',$5)`, [
          methodId, allocationId, paymentId, actor.tenantId, allocation.efectivo_centavos,
        ]);
        methods.push({ id: methodId, metodo: 'EFECTIVO', monto_centavos: allocation.efectivo_centavos });
      }
      if (allocation.transferencia) {
        const methodId = randomUUID();
        const transfer = allocation.transferencia;
        const image = images[transfer.comprobante_indice];
        const storageKey = transfer === firstTransfer ? firstStorageKey : `${randomUUID()}.jpg`;
        const receiptUrl = `/api/pagos/metodos/${methodId}/comprobante`;
        await client.query(`INSERT INTO pagos_metodos
          (id,asignacion_id,pago_id,establecimiento_id,metodo,monto_centavos,
           numero_comprobante,comprobante_img_url,comprobante_storage_key,
           comprobante_sha256,comprobante_mime,verificado_visualmente)
          VALUES ($1,$2,$3,$4,'TRANSFERENCIA',$5,$6,$7,$8,$9,'image/jpeg',TRUE)`, [
          methodId, allocationId, paymentId, actor.tenantId, transfer.monto_centavos,
          transfer.numero_comprobante, receiptUrl, storageKey, image.sha256,
        ]);
        methods.push({ id: methodId, metodo: 'TRANSFERENCIA', monto_centavos: transfer.monto_centavos,
          numero_comprobante: transfer.numero_comprobante, comprobante_img_url: receiptUrl });
        await storage.save(storageKey, image.buffer);
        storedKeys.push(storageKey);
      }
      allocationResults.push({
        id: allocationId, jugador_id: allocation.jugador_id ?? null,
        jugador: player?.alias ?? 'Cuenta general de la mesa', monto_centavos: allocationAmount, metodos: methods,
      });
    }

    await persistAccountAllocation(client, {
      actor, sessionId, paymentId, portions, consumptions,
    });
    const close = session.estado === 'POR_COBRAR' && amount === account.saldo_centavos;
    await client.query(`UPDATE sesiones_juego SET tiempo_pagado_centavos=tiempo_pagado_centavos+$1,
      version=version+1,estado=CASE WHEN $2 THEN 'FINALIZADA' ELSE estado END,
      hora_cierre=CASE WHEN $2 THEN $3 ELSE hora_cierre END
      WHERE id=$4 AND establecimiento_id=$5`, [portions.timeAmount, close, now, sessionId, actor.tenantId]);
    if (close) {
      await client.query("UPDATE mesas SET estado='DISPONIBLE' WHERE id=$1 AND establecimiento_id=$2",
        [session.mesa_id, actor.tenantId]);
    }
    const updated = await accountSnapshotWithPlayers(
      client, await findSession(client, sessionId, actor.tenantId),
      await findConsumptions(client, sessionId, actor.tenantId), actor.tenantId, now,
    );
    assert(!close || updated.saldo_centavos === 0, 409, 'SALDO_PENDIENTE',
      'No puede liberar una mesa con deuda.');
    const result = {
      pago_id: paymentId, metodo: method, monto_centavos: amount,
      numero_comprobante: firstTransfer?.numero_comprobante ?? null,
      comprobante_img_url: firstTransfer ? `/api/pagos/${paymentId}/comprobante` : null,
      asignaciones: allocationResults, cuenta: updated,
    };
    await client.query('UPDATE transacciones_pago SET resultado=$1 WHERE id=$2',
      [JSON.stringify(result), paymentId]);
    await client.query(`INSERT INTO auditoria (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
      VALUES ($1,$2,$3,'PAGO_VALIDADO',$4,$5)`, [randomUUID(), actor.tenantId, actor.userId,
      paymentId, JSON.stringify({ sesion_id: sessionId, modo: input.modo, metodo: method,
        monto_centavos: amount, asignaciones: allocationResults })]);
    await enqueueAccountEvent(client, actor.tenantId, sessionId, updated);
    for (const allocation of allocationResults) {
      const player = allocation.jugador_id ? playerById.get(allocation.jugador_id) : null;
      const recipients = player?.usuario_id
        ? [player.usuario_id] : (!allocation.jugador_id ? players.filter((entry) => entry.usuario_id)
          .map((entry) => entry.usuario_id) : []);
      await enqueuePaymentEvent(client, actor.tenantId, sessionId, paymentId, allocation, recipients, now, updated);
    }
    commitAttempted = true;
    await client.query('COMMIT');
    committed = true;
    return { ...result, repetido: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    if (!committed && !commitAttempted) {
      await Promise.allSettled(storedKeys.map((storageKey) => storage.remove(storageKey)));
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function registerTransfer(pool, storage, { actor, sessionId, input, key, image }, clock = () => new Date()) {
  const client = await pool.connect();
  const fingerprint = requestHash(sessionId, input, image.sha256);
  let storedKey;
  let committed = false;
  let commitAttempted = false;
  try {
    await client.query('BEGIN');
    // Serializa la misma clave incluso si se reintenta contra otra sesión.
    await client.query('SELECT id FROM establecimientos WHERE id=$1 FOR UPDATE', [actor.tenantId]);
    const previous = await client.query(`SELECT request_hash, resultado FROM transacciones_pago
      WHERE establecimiento_id=$1 AND idempotency_key=$2`, [actor.tenantId, key]);
    if (previous.rows[0]) {
      assert(previous.rows[0].request_hash === fingerprint, 409, 'CLAVE_REUTILIZADA',
        'Esta clave ya corresponde a otro pago.');
      await client.query('COMMIT');
      const savedResult = typeof previous.rows[0].resultado === 'string'
        ? JSON.parse(previous.rows[0].resultado) : previous.rows[0].resultado;
      return { ...savedResult, repetido: true };
    }
    const duplicatedReceipt = await client.query(`SELECT id FROM transacciones_pago
      WHERE establecimiento_id=$1 AND lower(numero_comprobante)=lower($2)`,
    [actor.tenantId, input.numero_comprobante]);
    assert(!duplicatedReceipt.rows[0], 409, 'NUMERO_COMPROBANTE_DUPLICADO',
      'Este número de comprobante ya fue registrado en otro pago.');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    const { rows: shifts } = await client.query(`SELECT id FROM turnos_caja
      WHERE establecimiento_id=$1 AND usuario_id=$2 AND estado='ABIERTO' FOR UPDATE`,
    [actor.tenantId, actor.userId]);
    assert(shifts[0], 409, 'TURNO_CAJA_REQUERIDO', 'Abra un turno de caja antes de registrar cobros.');
    assert(session.estado !== 'FINALIZADA', 409, 'SESION_CERRADA', 'La sesión ya está cerrada.');
    assert(session.estado_mesa === 'OCUPADA', 409, 'MESA_INCONSISTENTE', 'La mesa requiere revisión.');
    assert(session.version === input.version_cuenta, 409, 'CUENTA_CAMBIO', 'La cuenta cambió. Actualícela antes de cobrar.');
    const consumptions = await findConsumptions(client, sessionId, actor.tenantId);
    assert(consumptions.every((row) => row.inventario_registrado), 409, 'KARDEX_INCOMPLETO',
      'Hay consumos sin una salida de inventario íntegra. Corrija el Kardex antes de cobrar.');
    let recipientUserIds = [];
    if (input.jugador_id) {
      const player = await client.query(`SELECT id FROM sesion_jugadores
        WHERE id=$1 AND sesion_id=$2 AND establecimiento_id=$3`, [input.jugador_id, sessionId, actor.tenantId]);
      assert(player.rowCount === 1, 400, 'JUGADOR_INVALIDO', 'El jugador no pertenece a esta sesión.');
      const recipient = await client.query(`SELECT usuario_id FROM sesion_jugadores
        WHERE id=$1 AND sesion_id=$2 AND establecimiento_id=$3 AND usuario_id IS NOT NULL`,
      [input.jugador_id, sessionId, actor.tenantId]);
      recipientUserIds = recipient.rows.map((row) => row.usuario_id);
    } else {
      const recipients = await client.query(`SELECT DISTINCT usuario_id FROM sesion_jugadores
        WHERE sesion_id=$1 AND establecimiento_id=$2 AND usuario_id IS NOT NULL`,
      [sessionId, actor.tenantId]);
      recipientUserIds = recipients.rows.map((row) => row.usuario_id);
    }
    const now = clock();
    const account = accountSnapshot(session, consumptions, now);
    const timeAmount = input.modo === 'TOTAL'
      ? account.tiempo_saldo_centavos : input.monto_tiempo_centavos;
    assert(timeAmount <= account.tiempo_saldo_centavos, 409, 'TIEMPO_EXCEDIDO',
      'El monto de tiempo supera el saldo facturable pendiente.');
    const selected = input.modo === 'TOTAL'
      ? consumptions.filter((row) => row.cantidad > row.cantidad_pagada)
        .map((row) => ({ consumo_id: row.id, cantidad: row.cantidad - row.cantidad_pagada }))
      : input.items;
    const details = selected.map((item) => {
      const consumption = consumptions.find((row) => row.id === item.consumo_id);
      assert(consumption && item.cantidad <= consumption.cantidad - consumption.cantidad_pagada,
        409, 'CONSUMO_NO_DISPONIBLE', 'Las unidades seleccionadas no están pendientes en esta mesa.');
      return { ...item, monto: item.cantidad * consumption.precio_unitario_centavos };
    });
    const amount = timeAmount + details.reduce((sum, item) => sum + item.monto, 0);
    assert(amount > 0 && amount <= 1000000000, 400, 'IMPORTE_INVALIDO', 'El pago debe tener un importe positivo válido.');
    assert(amount === input.monto_esperado_centavos, 409, 'IMPORTE_CAMBIO',
      'El importe cambió, posiblemente por el tiempo transcurrido. Revise la cuenta.');

    const paymentId = randomUUID();
    const storageKey = `${randomUUID()}.jpg`;
    const receiptUrl = `/api/pagos/${paymentId}/comprobante`;
    await client.query(`INSERT INTO transacciones_pago
      (id, establecimiento_id, sesion_id, jugador_id, cajero_id, turno_caja_id, metodo, estado, monto_centavos,
       comprobante_img_url, comprobante_storage_key, comprobante_sha256, comprobante_mime,
       idempotency_key, request_hash, resultado, verificado_visualmente,numero_comprobante)
      VALUES ($1,$2,$3,$4,$5,$6,'TRANSFERENCIA','VALIDADO',$7,$8,$9,$10,'image/jpeg',$11,$12,'{}',TRUE,$13)`,
    [paymentId, actor.tenantId, sessionId, input.jugador_id ?? null, actor.userId,
      shifts[0].id, amount, receiptUrl, storageKey, image.sha256, key, fingerprint,
      input.numero_comprobante]);
    const legacyAllocationId = randomUUID();
    const legacyMethodId = randomUUID();
    const { rows: legacyPlayer } = input.jugador_id
      ? await client.query('SELECT alias FROM sesion_jugadores WHERE id=$1', [input.jugador_id])
      : { rows: [] };
    await client.query(`INSERT INTO pagos_asignaciones
      (id,pago_id,sesion_id,establecimiento_id,jugador_id,jugador_alias,monto_centavos)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [legacyAllocationId, paymentId, sessionId, actor.tenantId,
      input.jugador_id ?? null, legacyPlayer[0]?.alias ?? 'Cuenta general de la mesa', amount]);
    await client.query(`INSERT INTO pagos_metodos
      (id,asignacion_id,pago_id,establecimiento_id,metodo,monto_centavos,numero_comprobante,
       comprobante_img_url,comprobante_storage_key,comprobante_sha256,comprobante_mime,verificado_visualmente)
      VALUES ($1,$2,$3,$4,'TRANSFERENCIA',$5,$6,$7,$8,$9,'image/jpeg',TRUE)`, [
      legacyMethodId, legacyAllocationId, paymentId, actor.tenantId, amount,
      input.numero_comprobante, `/api/pagos/metodos/${legacyMethodId}/comprobante`,
      storageKey, image.sha256,
    ]);

    for (const item of details) {
      await client.query(`INSERT INTO pagos_detalle
        (id,pago_id,sesion_id,establecimiento_id,tipo,consumo_id,cantidad,monto_centavos)
        VALUES ($1,$2,$3,$4,'PRODUCTO',$5,$6,$7)`,
      [randomUUID(), paymentId, sessionId, actor.tenantId, item.consumo_id, item.cantidad, item.monto]);
      await client.query(`UPDATE detalle_consumos SET cantidad_pagada=cantidad_pagada+$1,
        monto_pagado_centavos=monto_pagado_centavos+$1*precio_unitario_centavos
        WHERE id=$2 AND sesion_id=$3 AND establecimiento_id=$4`,
      [item.cantidad, item.consumo_id, sessionId, actor.tenantId]);
    }
    if (timeAmount) {
      await client.query(`INSERT INTO pagos_detalle
        (id,pago_id,sesion_id,establecimiento_id,tipo,monto_centavos)
        VALUES ($1,$2,$3,$4,'TIEMPO',$5)`,
      [randomUUID(), paymentId, sessionId, actor.tenantId, timeAmount]);
    }
    // Solo una sesión ya detenida se libera al quedar totalmente saldada.
    const close = session.estado === 'POR_COBRAR' && amount === account.saldo_centavos;
    await client.query(`UPDATE sesiones_juego SET tiempo_pagado_centavos=tiempo_pagado_centavos+$1, version=version+1,
      estado=CASE WHEN $2 THEN 'FINALIZADA' ELSE estado END,
      hora_fin_facturable=CASE WHEN $2 THEN COALESCE(hora_fin_facturable,$3) ELSE hora_fin_facturable END,
      hora_cierre=CASE WHEN $2 THEN $3 ELSE hora_cierre END
      WHERE id=$4 AND establecimiento_id=$5`, [timeAmount, close, now, sessionId, actor.tenantId]);
    if (close) {
      await client.query(`UPDATE sesion_segmentos_tiempo SET fin_en=$1
        WHERE sesion_id=$2 AND establecimiento_id=$3 AND fin_en IS NULL`, [now, sessionId, actor.tenantId]);
      await client.query("UPDATE mesas SET estado='DISPONIBLE' WHERE id=$1 AND establecimiento_id=$2",
        [session.mesa_id, actor.tenantId]);
    }
    const updated = await accountSnapshotWithPlayers(
      client,
      await findSession(client, sessionId, actor.tenantId),
      await findConsumptions(client, sessionId, actor.tenantId), actor.tenantId, now,
    );
    assert(!close || updated.saldo_centavos === 0, 409, 'SALDO_PENDIENTE', 'No puede liberar una mesa con deuda.');
    const timeSummary = {
      segundos_reales: updated.segundos_facturables,
      importe_calculado_centavos: updated.tiempo_calculado_centavos,
      importe_cobrado_centavos: updated.tiempo_cobrado_centavos,
      diferencia_centavos: updated.tiempo_ajuste_centavos,
      motivo_ajuste: updated.tiempo_ajuste_motivo,
    };
    const result = {
      pago_id: paymentId, numero_comprobante: input.numero_comprobante,
      monto_centavos: amount, comprobante_img_url: receiptUrl,
      tiempo: timeSummary, cuenta: updated,
    };
    await client.query('UPDATE transacciones_pago SET resultado=$1 WHERE id=$2', [JSON.stringify(result), paymentId]);
    await client.query(`INSERT INTO auditoria (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
      VALUES ($1,$2,$3,'TRANSFERENCIA_VALIDADA',$4,$5)`,
    [randomUUID(), actor.tenantId, actor.userId, paymentId, JSON.stringify({
      monto_centavos: amount, numero_comprobante: input.numero_comprobante,
      sesion_id: sessionId, modo: input.modo, tiempo: timeSummary,
    })]);
    const eventId = randomUUID();
    await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
      VALUES ($1,$2,'cuenta:actualizada',$3)`,
    [eventId, actor.tenantId, JSON.stringify({ evento_id: eventId, sesion_id: sessionId, version: updated.version, cuenta: updated })]);
    const paymentEventId = randomUUID();
    await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
      VALUES ($1,$2,'pago:exitoso',$3)`, [paymentEventId, actor.tenantId, JSON.stringify({
      establecimiento_id: actor.tenantId,
      evento_id: paymentEventId,
      sesion_id: sessionId,
      pago_id: paymentId,
      numero_comprobante: input.numero_comprobante,
      monto_centavos: amount,
      jugador_id: input.jugador_id ?? null,
      destinatarios_usuario_ids: recipientUserIds,
      validado_en: now.toISOString(),
    })]);
    await enqueuePaymentPush(client, actor.tenantId, sessionId, paymentId, amount,
      recipientUserIds, updated, now, null, paymentEventId);
    await storage.save(storageKey, image.buffer);
    storedKey = storageKey;
    // Ante un resultado incierto de COMMIT se conserva la evidencia para reconciliarla.
    commitAttempted = true;
    await client.query('COMMIT');
    committed = true;
    return { ...result, repetido: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida: conservar evidencia hasta reconciliar. */ }
    if (storedKey && !committed && !commitAttempted) {
      try { await storage.remove(storedKey); } catch (cleanupError) {
        console.error('No se pudo eliminar un comprobante huérfano:', cleanupError);
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

function allocateAccountAmount(account, consumptions, amount) {
  let remaining = amount;
  const timeAmount = Math.min(remaining, account.tiempo_saldo_centavos);
  remaining -= timeAmount;
  const products = [];
  for (const consumption of consumptions) {
    if (!remaining) break;
    const total = Number(consumption.cantidad) * Number(consumption.precio_unitario_centavos);
    const paid = Number(consumption.monto_pagado_centavos ?? (
      Number(consumption.cantidad_pagada) * Number(consumption.precio_unitario_centavos)
    ));
    const productAmount = Math.min(remaining, total - paid);
    if (productAmount) products.push({ consumption, amount: productAmount });
    remaining -= productAmount;
  }
  assert(remaining === 0, 409, 'IMPORTE_EXCEDIDO', 'El pago supera el saldo pendiente de la cuenta.');
  return { timeAmount, products };
}

async function persistAccountAllocation(client, { actor, sessionId, paymentId, portions }) {
  if (portions.timeAmount) {
    await client.query(`INSERT INTO pagos_detalle
      (id,pago_id,sesion_id,establecimiento_id,tipo,monto_centavos)
      VALUES ($1,$2,$3,$4,'TIEMPO',$5)`, [
      randomUUID(), paymentId, sessionId, actor.tenantId, portions.timeAmount,
    ]);
  }
  for (const portion of portions.products) {
    await client.query(`INSERT INTO pagos_detalle
      (id,pago_id,sesion_id,establecimiento_id,tipo,consumo_id,cantidad,monto_centavos)
      VALUES ($1,$2,$3,$4,'PRODUCTO',$5,NULL,$6)`, [
      randomUUID(), paymentId, sessionId, actor.tenantId, portion.consumption.id, portion.amount,
    ]);
    await client.query(`UPDATE detalle_consumos SET
      monto_pagado_centavos=monto_pagado_centavos+$1,
      cantidad_pagada=FLOOR((monto_pagado_centavos+$1)::numeric/precio_unitario_centavos)::int
      WHERE id=$2 AND sesion_id=$3 AND establecimiento_id=$4`, [
      portion.amount, portion.consumption.id, sessionId, actor.tenantId,
    ]);
  }
}

async function enqueueAccountEvent(client, tenantId, sessionId, account) {
  const id = randomUUID();
  await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
    VALUES ($1,$2,'cuenta:actualizada',$3)`, [id, tenantId,
    JSON.stringify({ evento_id: id, sesion_id: sessionId, version: account.version, cuenta: account })]);
}

async function enqueuePaymentEvent(client, tenantId, sessionId, paymentId, allocation, recipients, now, account) {
  const id = randomUUID();
  await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
    VALUES ($1,$2,'pago:exitoso',$3)`, [id, tenantId, JSON.stringify({
    establecimiento_id: tenantId,
    evento_id: id, sesion_id: sessionId, pago_id: paymentId,
    numero_comprobante: allocation.metodos.find((method) => method.metodo === 'TRANSFERENCIA')
      ?.numero_comprobante ?? null,
    monto_centavos: allocation.monto_centavos,
    jugador_id: allocation.jugador_id,
    destinatarios_usuario_ids: recipients,
    validado_en: now.toISOString(),
  })]);
  await enqueuePaymentPush(client, tenantId, sessionId, paymentId, allocation.monto_centavos,
    recipients, account, now, allocation.id, id);
}

async function enqueuePaymentPush(client, tenantId, sessionId, paymentId, amount, recipients, account, now, allocationId, eventId) {
  await enqueuePushNotifications(client, {
    tenantId, tipo: 'PAGO_REGISTRADO', titulo: 'Pago registrado',
    cuerpo: `Se registró un pago de $${(amount / 100).toFixed(2)} en la Mesa ${account.numero_mesa}.`
      + (account.estado_sesion === 'FINALIZADA' ? ' La cuenta quedó saldada.' : ''),
    datos: { evento_id: eventId, sesion_id: sessionId, pago_id: paymentId, numero_mesa: account.numero_mesa,
      monto_centavos: amount,
      url: account.estado_sesion === 'FINALIZADA' ? '/(app)/historial' : '/(app)/cuenta' },
    tag: `pago-${paymentId}-${allocationId ?? 'general'}`,
    claveEvento: `pago:${paymentId}:${allocationId ?? 'general'}`,
    usuarioIds: recipients, now,
  });
}
