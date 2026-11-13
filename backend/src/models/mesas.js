import { assert } from '../errors.js';

const COLUMNS = 'id, establecimiento_id, numero, nombre, activo, estado';

export async function findTable(client, tableId, tenantId, lock = false) {
  const { rows } = await client.query(`SELECT ${COLUMNS} FROM mesas
    WHERE id=$1 AND establecimiento_id=$2 ${lock ? 'FOR UPDATE' : ''}`, [tableId, tenantId]);
  assert(rows[0], 404, 'MESA_NO_ENCONTRADA', 'La mesa no existe en este establecimiento.');
  return rows[0];
}

export async function findTableByNumber(client, number, tenantId, exceptId = null) {
  const { rows } = await client.query(`SELECT ${COLUMNS} FROM mesas
    WHERE establecimiento_id=$1 AND numero=$2 AND ($3::uuid IS NULL OR id<>$3)`,
  [tenantId, number, exceptId]);
  return rows[0] ?? null;
}
