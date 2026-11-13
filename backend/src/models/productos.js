import { assert } from '../errors.js';

export async function findProduct(client, productId, tenantId, lock = false) {
  const { rows } = await client.query(`
    SELECT * FROM productos
    WHERE id=$1 AND establecimiento_id=$2 ${lock ? 'FOR UPDATE' : ''}
  `, [productId, tenantId]);
  assert(rows[0], 404, 'PRODUCTO_NO_ENCONTRADO', 'El producto no existe en este establecimiento.');
  return rows[0];
}
