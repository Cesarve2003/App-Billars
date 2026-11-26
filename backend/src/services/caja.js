import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';

const SHIFT_COLUMNS = `id,establecimiento_id,usuario_id,estado,fondo_inicial_centavos,
  abierto_en,cerrado_en,efectivo_esperado_centavos,efectivo_contado_centavos,
  diferencia_centavos,observacion_cierre`;
const SHIFT_REPORT_COLUMNS = SHIFT_COLUMNS.split(',').map((column) => `t.${column.trim()}`).join(',');

export async function readCurrentShift(pool, actor) {
  const { rows } = await pool.query(`SELECT ${SHIFT_COLUMNS} FROM turnos_caja
    WHERE establecimiento_id=$1 AND usuario_id=$2 AND estado='ABIERTO'`,
  [actor.tenantId, actor.userId]);
  if (!rows[0]) return null;
  return shiftSnapshot(pool, rows[0]);
}

export async function openShift(pool, { actor, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM establecimientos WHERE id=$1 FOR UPDATE', [actor.tenantId]);
    const { rows: existing } = await client.query(`SELECT id FROM turnos_caja
      WHERE establecimiento_id=$1 AND usuario_id=$2 AND estado='ABIERTO'`,
    [actor.tenantId, actor.userId]);
    assert(!existing[0], 409, 'TURNO_YA_ABIERTO', 'Ya tiene un turno de caja abierto.');
    const id = randomUUID();
    const now = clock();
    const { rows } = await client.query(`INSERT INTO turnos_caja
      (id,establecimiento_id,usuario_id,fondo_inicial_centavos,abierto_en)
      VALUES ($1,$2,$3,$4,$5) RETURNING ${SHIFT_COLUMNS}`,
    [id, actor.tenantId, actor.userId, input.fondo_inicial_centavos, now]);
    await audit(client, actor, 'TURNO_CAJA_ABIERTO', id, {
      fondo_inicial_centavos: input.fondo_inicial_centavos,
    });
    await client.query('COMMIT');
    return shiftSnapshot(pool, rows[0]);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function registerCashMovement(pool, { actor, shiftId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const shift = await findOwnOpenShift(client, shiftId, actor, true);
    const available = await expectedCash(client, shift);
    assert(input.monto_centavos <= available, 409, 'EFECTIVO_CAJA_INSUFICIENTE',
      'El movimiento supera el efectivo esperado disponible en caja.');
    const id = randomUUID();
    const { rows } = await client.query(`INSERT INTO movimientos_caja
      (id,turno_caja_id,establecimiento_id,usuario_id,tipo,monto_centavos,motivo,creado_en)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      RETURNING id,tipo,monto_centavos,motivo,creado_en`, [
      id, shiftId, actor.tenantId, actor.userId, input.tipo, input.monto_centavos, input.motivo, clock(),
    ]);
    await audit(client, actor, 'MOVIMIENTO_CAJA_REGISTRADO', id, {
      turno_caja_id: shiftId, tipo: input.tipo, monto_centavos: input.monto_centavos, motivo: input.motivo,
    });
    await client.query('COMMIT');
    return rows[0];
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function closeShift(pool, { actor, shiftId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const shift = await findOwnOpenShift(client, shiftId, actor, true);
    const expected = await expectedCash(client, shift);
    const difference = input.efectivo_contado_centavos - expected;
    const now = clock();
    const { rows } = await client.query(`UPDATE turnos_caja SET estado='CERRADO',cerrado_en=$1,
      efectivo_esperado_centavos=$2,efectivo_contado_centavos=$3,diferencia_centavos=$4,
      observacion_cierre=$5 WHERE id=$6 RETURNING ${SHIFT_COLUMNS}`, [
      now, expected, input.efectivo_contado_centavos, difference, input.observacion ?? null, shiftId,
    ]);
    await audit(client, actor, 'TURNO_CAJA_CERRADO', shiftId, {
      efectivo_esperado_centavos: expected, efectivo_contado_centavos: input.efectivo_contado_centavos,
      diferencia_centavos: difference, observacion: input.observacion ?? null,
    });
    await client.query('COMMIT');
    return readShiftReport(pool, actor.tenantId, rows[0].id);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function readShiftReport(pool, tenantId, shiftId) {
  const { rows: shifts } = await pool.query(`SELECT ${SHIFT_REPORT_COLUMNS},u.nombre AS responsable
    FROM turnos_caja t JOIN usuarios u ON u.id=t.usuario_id
    WHERE t.id=$1 AND t.establecimiento_id=$2`, [shiftId, tenantId]);
  assert(shifts[0], 404, 'TURNO_CAJA_NO_ENCONTRADO', 'El turno de caja no existe en este establecimiento.');
  const shift = shifts[0];
  const [{ rows: payments }, { rows: movements }, { rows: products }] = await Promise.all([
    pool.query(`SELECT p.id,p.sesion_id,p.numero_comprobante,p.metodo,p.monto_centavos,p.validado_en,
        m.numero AS numero_mesa,
        COALESCE((SELECT sum(pm.monto_centavos) FROM pagos_metodos pm
          WHERE pm.pago_id=p.id AND pm.metodo='EFECTIVO'),0)::int AS efectivo_centavos,
        COALESCE((SELECT sum(pm.monto_centavos) FROM pagos_metodos pm
          WHERE pm.pago_id=p.id AND pm.metodo='TRANSFERENCIA'),0)::int AS transferencia_centavos,
        (SELECT string_agg(pm.numero_comprobante,', ' ORDER BY pm.numero_comprobante)
          FROM pagos_metodos pm WHERE pm.pago_id=p.id AND pm.metodo='TRANSFERENCIA') AS comprobantes,
        COALESCE((SELECT sum(d.monto_centavos) FROM pagos_detalle d
          WHERE d.pago_id=p.id AND d.tipo='TIEMPO'),0)::int AS tiempo_centavos,
        COALESCE((SELECT sum(d.monto_centavos) FROM pagos_detalle d
          WHERE d.pago_id=p.id AND d.tipo='PRODUCTO'),0)::int AS productos_centavos
      FROM transacciones_pago p
      JOIN sesiones_juego s ON s.id=p.sesion_id AND s.establecimiento_id=p.establecimiento_id
      JOIN mesas m ON m.id=s.mesa_id AND m.establecimiento_id=s.establecimiento_id
      WHERE p.turno_caja_id=$1 AND p.establecimiento_id=$2 AND p.estado='VALIDADO'
      ORDER BY p.validado_en,p.id`, [shiftId, tenantId]),
    pool.query(`SELECT id,tipo,monto_centavos,motivo,creado_en FROM movimientos_caja
      WHERE turno_caja_id=$1 AND establecimiento_id=$2 ORDER BY creado_en,id`, [shiftId, tenantId]),
    pool.query(`SELECT d.nombre_producto AS producto,COALESCE(sum(pd.cantidad),0)::int AS cantidad,
        sum(pd.monto_centavos)::int AS monto_centavos
      FROM pagos_detalle pd
      JOIN transacciones_pago p ON p.id=pd.pago_id AND p.sesion_id=pd.sesion_id
        AND p.establecimiento_id=pd.establecimiento_id
      JOIN detalle_consumos d ON d.id=pd.consumo_id AND d.sesion_id=pd.sesion_id
        AND d.establecimiento_id=pd.establecimiento_id
      WHERE p.turno_caja_id=$1 AND p.establecimiento_id=$2 AND p.estado='VALIDADO'
        AND pd.tipo='PRODUCTO'
      GROUP BY d.nombre_producto ORDER BY sum(pd.monto_centavos) DESC,d.nombre_producto`, [shiftId, tenantId]),
  ]);
  const income = payments.reduce((sum, payment) => sum + Number(payment.monto_centavos), 0);
  const timeIncome = payments.reduce((sum, payment) => sum + Number(payment.tiempo_centavos), 0);
  const productIncome = payments.reduce((sum, payment) => sum + Number(payment.productos_centavos), 0);
  const expenses = movements.filter((movement) => movement.tipo === 'EGRESO')
    .reduce((sum, movement) => sum + Number(movement.monto_centavos), 0);
  const withdrawals = movements.filter((movement) => movement.tipo === 'RETIRO')
    .reduce((sum, movement) => sum + Number(movement.monto_centavos), 0);
  return {
    ...shift,
    resumen: {
      cobros: payments.length,
      sesiones_atendidas: new Set(payments.map((payment) => payment.sesion_id)).size,
      ingresos_centavos: income,
      ingresos_tiempo_centavos: timeIncome,
      ingresos_productos_centavos: productIncome,
      egresos_centavos: expenses,
      retiros_centavos: withdrawals,
      resultado_neto_centavos: income - expenses,
    },
    cobros: payments.map(numericAmounts),
    productos: products.map(numericAmounts),
    movimientos: movements.map(numericAmounts),
  };
}

async function shiftSnapshot(pool, shift) {
  const { rows: movements } = await pool.query(`SELECT id,tipo,monto_centavos,motivo,creado_en
    FROM movimientos_caja WHERE turno_caja_id=$1 ORDER BY creado_en,id`, [shift.id]);
  const expected = shift.estado === 'ABIERTO' ? await expectedCash(pool, shift) : shift.efectivo_esperado_centavos;
  return { ...shift, efectivo_esperado_actual_centavos: Number(expected), movimientos: movements };
}

async function expectedCash(client, shift) {
  const { rows } = await client.query(`SELECT
    COALESCE((SELECT SUM(pm.monto_centavos) FROM pagos_metodos pm
      JOIN transacciones_pago p ON p.id=pm.pago_id
      WHERE p.turno_caja_id=$1 AND p.estado='VALIDADO' AND pm.metodo='EFECTIVO'),0)::int AS ingresos,
    COALESCE((SELECT SUM(monto_centavos) FROM movimientos_caja
      WHERE turno_caja_id=$1 AND tipo IN ('EGRESO','RETIRO')),0)::int AS salidas`, [shift.id]);
  return Number(shift.fondo_inicial_centavos) + Number(rows[0].ingresos) - Number(rows[0].salidas);
}

async function findOwnOpenShift(client, shiftId, actor, lock) {
  const { rows } = await client.query(`SELECT ${SHIFT_COLUMNS} FROM turnos_caja
    WHERE id=$1 AND establecimiento_id=$2 AND usuario_id=$3 AND estado='ABIERTO'
    ${lock ? 'FOR UPDATE' : ''}`, [shiftId, actor.tenantId, actor.userId]);
  assert(rows[0], 404, 'TURNO_CAJA_NO_ENCONTRADO', 'No existe un turno de caja abierto propio con ese identificador.');
  return rows[0];
}

function audit(client, actor, action, entityId, data) {
  return client.query(`INSERT INTO auditoria
    (id,establecimiento_id,usuario_id,accion,entidad_id,datos) VALUES ($1,$2,$3,$4,$5,$6)`,
  [randomUUID(), actor.tenantId, actor.userId, action, entityId, JSON.stringify(data)]);
}

async function rollback(client) {
  try { await client.query('ROLLBACK'); } catch { /* La conexión ya no permite revertir. */ }
}

function numericAmounts(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key, value !== null && (key.endsWith('_centavos') || ['cantidad'].includes(key)) ? Number(value) : value,
  ]));
}
