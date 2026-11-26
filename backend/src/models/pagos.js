import { assert } from '../errors.js';

export async function findReceipt(pool, paymentId, tenantId) {
  const { rows } = await pool.query(`
    SELECT id, comprobante_storage_key, comprobante_mime
    FROM transacciones_pago
    WHERE id=$1 AND establecimiento_id=$2 AND comprobante_storage_key IS NOT NULL
  `, [paymentId, tenantId]);
  assert(rows[0], 404, 'COMPROBANTE_NO_ENCONTRADO', 'El comprobante no existe en este establecimiento.');
  return rows[0];
}

export async function findMethodReceipt(pool, methodId, tenantId) {
  const { rows } = await pool.query(`SELECT id,comprobante_storage_key,comprobante_mime
    FROM pagos_metodos WHERE id=$1 AND establecimiento_id=$2 AND metodo='TRANSFERENCIA'`,
  [methodId, tenantId]);
  assert(rows[0], 404, 'COMPROBANTE_NO_ENCONTRADO', 'El comprobante no existe en este establecimiento.');
  return rows[0];
}
