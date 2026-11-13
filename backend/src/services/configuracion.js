import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { findEstablishment } from '../models/establecimientos.js';

const EDITABLE_FIELDS = [
  'nombre', 'direccion', 'telefono', 'correo', 'redes', 'moneda',
  'zona_horaria', 'tarifa_hora_centavos', 'abierto',
];

export async function readEstablishment(pool, tenantId) {
  return findEstablishment(pool, tenantId);
}

export async function updateEstablishment(pool, { actor, input }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const previous = await findEstablishment(client, actor.tenantId, true);
    if (input.zona_horaria) {
      try {
        new Intl.DateTimeFormat('es-EC', { timeZone: input.zona_horaria }).format();
      } catch {
        assert(false, 400, 'ZONA_HORARIA_INVALIDA', 'La zona horaria no es válida.');
      }
    }
    const changes = EDITABLE_FIELDS.filter((field) => Object.hasOwn(input, field)
      && JSON.stringify(input[field]) !== JSON.stringify(previous[field]));
    assert(changes.length > 0, 400, 'SIN_CAMBIOS', 'No hay cambios para guardar.');

    const assignments = changes.map((field, index) => `${field}=$${index + 1}`);
    const values = changes.map((field) => input[field]);
    const { rows } = await client.query(`
      UPDATE establecimientos
      SET ${assignments.join(', ')}, actualizado_en=NOW()
      WHERE id=$${values.length + 1}
      RETURNING id, nombre, logo_url, direccion, telefono, correo, redes, moneda,
        zona_horaria, tarifa_hora_centavos, abierto, actualizado_en
    `, [...values, actor.tenantId]);

    const details = Object.fromEntries(changes.map((field) => [field, {
      anterior: previous[field] ?? null,
      nuevo: rows[0][field] ?? null,
    }]));
    await client.query(`INSERT INTO auditoria
      (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
      VALUES ($1,$2,$3,'CONFIGURACION_ESTABLECIMIENTO_ACTUALIZADA',$2,$4)`,
    [randomUUID(), actor.tenantId, actor.userId, JSON.stringify({ cambios: details })]);
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* La conexión ya no permite revertir. */ }
    throw error;
  } finally {
    client.release();
  }
}
