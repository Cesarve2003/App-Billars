import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { findTable, findTableByNumber } from '../models/mesas.js';

const TABLE_COLUMNS = 'id, establecimiento_id, numero, nombre, activo, estado';

export async function listTables(pool, tenantId) {
  const { rows } = await pool.query(`SELECT ${TABLE_COLUMNS} FROM mesas
    WHERE establecimiento_id=$1 ORDER BY numero, id`, [tenantId]);
  return rows;
}

export async function createTable(pool, { actor, input }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM establecimientos WHERE id=$1 FOR UPDATE', [actor.tenantId]);
    assert(!await findTableByNumber(client, input.numero, actor.tenantId), 409,
      'NUMERO_MESA_DUPLICADO', 'Ya existe una mesa con ese número.');
    const id = randomUUID();
    const { rows } = await client.query(`INSERT INTO mesas
      (id,establecimiento_id,numero,nombre) VALUES ($1,$2,$3,$4)
      RETURNING ${TABLE_COLUMNS}`,
    [id, actor.tenantId, input.numero, input.nombre ?? null]);
    await auditTable(client, actor, 'MESA_CREADA', id, { nuevo: rows[0] });
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* La conexión ya no permite revertir. */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function updateTable(pool, { actor, tableId, input }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const previous = await findTable(client, tableId, actor.tenantId, true);
    if (input.numero !== undefined && input.numero !== previous.numero) {
      assert(!await findTableByNumber(client, input.numero, actor.tenantId, tableId), 409,
        'NUMERO_MESA_DUPLICADO', 'Ya existe una mesa con ese número.');
    }
    const openSession = await client.query(`SELECT id FROM sesiones_juego
      WHERE mesa_id=$1 AND establecimiento_id=$2
        AND estado IN ('ACTIVA','PAUSADA','AGOTADA','POR_COBRAR')`,
    [tableId, actor.tenantId]);
    const affectsAvailability = input.numero !== undefined || input.activo !== undefined || input.estado !== undefined;
    assert(!openSession.rows[0] || !affectsAvailability, 409, 'MESA_EN_USO',
      'No cambie número, disponibilidad o estado mientras la mesa tiene una sesión abierta.');

    const editable = ['numero', 'nombre', 'activo', 'estado'];
    const changes = editable.filter((field) => Object.hasOwn(input, field) && input[field] !== previous[field]);
    assert(changes.length > 0, 400, 'SIN_CAMBIOS', 'No hay cambios para guardar.');
    const assignments = changes.map((field, index) => `${field}=$${index + 1}`);
    const values = changes.map((field) => input[field]);
    const { rows } = await client.query(`UPDATE mesas SET ${assignments.join(', ')}
      WHERE id=$${values.length + 1} AND establecimiento_id=$${values.length + 2}
      RETURNING ${TABLE_COLUMNS}`, [...values, tableId, actor.tenantId]);
    await auditTable(client, actor, 'MESA_ACTUALIZADA', tableId, {
      cambios: Object.fromEntries(changes.map((field) => [field, {
        anterior: previous[field], nuevo: rows[0][field],
      }])),
    });
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* La conexión ya no permite revertir. */ }
    throw error;
  } finally {
    client.release();
  }
}

function auditTable(client, actor, action, entityId, data) {
  return client.query(`INSERT INTO auditoria
    (id,establecimiento_id,usuario_id,accion,entidad_id,datos) VALUES ($1,$2,$3,$4,$5,$6)`,
  [randomUUID(), actor.tenantId, actor.userId, action, entityId, JSON.stringify(data)]);
}
