import { assert } from '../errors.js';

export async function findEstablishment(client, tenantId, lock = false) {
  const { rows } = await client.query(`
    SELECT id, nombre, logo_url, direccion, telefono, correo, redes, moneda,
      zona_horaria, tarifa_hora_centavos, abierto, actualizado_en
    FROM establecimientos
    WHERE id=$1 ${lock ? 'FOR UPDATE' : ''}
  `, [tenantId]);
  assert(rows[0], 404, 'ESTABLECIMIENTO_NO_ENCONTRADO', 'El establecimiento no existe.');
  return rows[0];
}
