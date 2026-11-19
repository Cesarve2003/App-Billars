import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { findProduct } from '../models/productos.js';

export async function listCategories(pool, tenantId) {
  const { rows } = await pool.query(`SELECT c.id,c.nombre,c.activo,count(p.id)::int AS productos
    FROM categorias_productos c LEFT JOIN productos p
      ON p.categoria_id=c.id AND p.establecimiento_id=c.establecimiento_id
    WHERE c.establecimiento_id=$1 GROUP BY c.id ORDER BY lower(c.nombre)`, [tenantId]);
  return rows;
}

export function createCategory(pool, context) {
  return createNamedEntity(pool, context, 'categorias_productos', 'CATEGORIA_CREADA', 80);
}

export function updateCategory(pool, context) {
  return updateNamedEntity(pool, { ...context, entityId: context.categoryId },
    'categorias_productos', 'CATEGORIA_ACTUALIZADA', ['nombre', 'activo']);
}

export async function listSuppliers(pool, tenantId) {
  const { rows } = await pool.query(`SELECT id,nombre,contacto,telefono,correo,activo
    FROM proveedores WHERE establecimiento_id=$1 ORDER BY lower(nombre)`, [tenantId]);
  return rows;
}

export async function createSupplier(pool, { actor, input }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertUniqueName(client, 'proveedores', actor.tenantId, input.nombre);
    const id = randomUUID();
    const { rows } = await client.query(`INSERT INTO proveedores
      (id,establecimiento_id,nombre,contacto,telefono,correo) VALUES ($1,$2,$3,$4,$5,$6)
      RETURNING id,nombre,contacto,telefono,correo,activo`,
    [id, actor.tenantId, input.nombre, input.contacto ?? null, input.telefono ?? null, input.correo ?? null]);
    await audit(client, actor, 'PROVEEDOR_CREADO', id, { nuevo: rows[0] });
    await client.query('COMMIT');
    return rows[0];
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export function updateSupplier(pool, context) {
  return updateNamedEntity(pool, { ...context, entityId: context.supplierId },
    'proveedores', 'PROVEEDOR_ACTUALIZADO', ['nombre', 'contacto', 'telefono', 'correo', 'activo']);
}

export async function listProducts(pool, tenantId) {
  const { rows } = await pool.query(`SELECT p.id,p.nombre,p.categoria_id,c.nombre AS categoria,
      p.precio_centavos,p.costo_unitario_centavos,p.stock,p.stock_minimo,p.activo,p.actualizado_en,
      (SELECT max(k.fecha_documento)::text FROM kardex_movimientos k
        WHERE k.producto_id=p.id AND k.establecimiento_id=p.establecimiento_id AND k.tipo='ENTRADA')
        AS ultima_entrada_fecha,
      (p.stock <= p.stock_minimo) AS stock_bajo
    FROM productos p LEFT JOIN categorias_productos c
      ON c.id=p.categoria_id AND c.establecimiento_id=p.establecimiento_id
    WHERE p.establecimiento_id=$1 ORDER BY lower(p.nombre)`, [tenantId]);
  return rows;
}

export async function createProduct(pool, { actor, input }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertUniqueName(client, 'productos', actor.tenantId, input.nombre);
    await assertCategory(client, input.categoria_id, actor.tenantId);
    const id = randomUUID();
    const { rows } = await client.query(`INSERT INTO productos
      (id,establecimiento_id,categoria_id,nombre,precio_centavos,costo_unitario_centavos,stock_minimo)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [
      id, actor.tenantId, input.categoria_id ?? null, input.nombre, input.precio_centavos,
      input.costo_unitario_centavos, input.stock_minimo,
    ]);
    await audit(client, actor, 'PRODUCTO_CREADO', id, { nuevo: rows[0] });
    await client.query('COMMIT');
    return rows[0];
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function updateProduct(pool, { actor, productId, input }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const previous = await findProduct(client, productId, actor.tenantId, true);
    if (input.nombre && input.nombre.toLowerCase() !== previous.nombre.toLowerCase()) {
      await assertUniqueName(client, 'productos', actor.tenantId, input.nombre, productId);
    }
    if (Object.hasOwn(input, 'categoria_id')) await assertCategory(client, input.categoria_id, actor.tenantId);
    const fields = ['nombre', 'categoria_id', 'precio_centavos', 'costo_unitario_centavos', 'stock_minimo', 'activo'];
    const changes = fields.filter((field) => Object.hasOwn(input, field) && input[field] !== previous[field]);
    assert(changes.length, 400, 'SIN_CAMBIOS', 'No hay cambios para guardar.');
    const assignments = changes.map((field, index) => `${field}=$${index + 1}`);
    const values = changes.map((field) => input[field]);
    const { rows } = await client.query(`UPDATE productos SET ${assignments.join(', ')},actualizado_en=NOW()
      WHERE id=$${values.length + 1} AND establecimiento_id=$${values.length + 2} RETURNING *`,
    [...values, productId, actor.tenantId]);
    await audit(client, actor, 'PRODUCTO_ACTUALIZADO', productId, { cambios: diff(previous, rows[0], changes) });
    await client.query('COMMIT');
    return rows[0];
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function registerStockEntry(pool, { actor, productId, input }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const product = await findProduct(client, productId, actor.tenantId, true);
    const supplier = await findActiveSupplier(client, input.proveedor_id, actor.tenantId);
    const newStock = product.stock + input.cantidad;
    assert(Number.isSafeInteger(newStock) && newStock <= 1000000000, 409,
      'LIMITE_STOCK', 'La existencia supera el límite permitido.');
    await client.query('UPDATE productos SET stock=$1,actualizado_en=NOW() WHERE id=$2 AND establecimiento_id=$3',
      [newStock, productId, actor.tenantId]);
    const movementId = randomUUID();
    await client.query(`INSERT INTO kardex_movimientos
      (id,establecimiento_id,producto_id,tipo,cantidad,saldo_anterior,saldo_nuevo,
       costo_unitario_centavos,costo_total_centavos,proveedor_id,proveedor,observaciones,
       fecha_documento,creado_por)
      VALUES ($1,$2,$3,'ENTRADA',$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::date,CURRENT_DATE),$13)`, [
      movementId, actor.tenantId, productId, input.cantidad, product.stock, newStock,
      input.costo_unitario_centavos, input.costo_unitario_centavos * input.cantidad,
      supplier.id, supplier.nombre, input.observaciones, input.fecha_documento ?? null, actor.userId,
    ]);
    await audit(client, actor, 'ENTRADA_STOCK_REGISTRADA', movementId, {
      producto_id: productId, cantidad: input.cantidad, saldo_anterior: product.stock,
      saldo_nuevo: newStock, proveedor_id: supplier.id,
    });
    await client.query('COMMIT');
    return { movimiento_id: movementId, stock_anterior: product.stock, stock_actual: newStock };
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function registerStockAdjustment(pool, { actor, productId, input }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const product = await findProduct(client, productId, actor.tenantId, true);
    const difference = input.nuevo_stock - product.stock;
    assert(difference !== 0, 400, 'SIN_CAMBIOS', 'El stock contado coincide con el registrado.');
    await client.query('UPDATE productos SET stock=$1,actualizado_en=NOW() WHERE id=$2 AND establecimiento_id=$3',
      [input.nuevo_stock, productId, actor.tenantId]);
    const movementId = randomUUID();
    await client.query(`INSERT INTO kardex_movimientos
      (id,establecimiento_id,producto_id,tipo,cantidad,saldo_anterior,saldo_nuevo,
       costo_unitario_centavos,costo_total_centavos,observaciones,creado_por)
      VALUES ($1,$2,$3,'AJUSTE',$4,$5,$6,$7,$8,$9,$10)`, [
      movementId, actor.tenantId, productId, difference, product.stock, input.nuevo_stock,
      product.costo_unitario_centavos, Math.abs(difference) * product.costo_unitario_centavos,
      input.observaciones, actor.userId,
    ]);
    await audit(client, actor, 'AJUSTE_STOCK_REGISTRADO', movementId, {
      producto_id: productId, diferencia: difference, saldo_anterior: product.stock,
      saldo_nuevo: input.nuevo_stock, motivo: input.observaciones,
    });
    await client.query('COMMIT');
    return { movimiento_id: movementId, diferencia: difference, stock_anterior: product.stock, stock_actual: input.nuevo_stock };
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function listKardex(pool, tenantId, productId) {
  await findProduct(pool, productId, tenantId);
  const { rows } = await pool.query(`SELECT id,tipo,cantidad,saldo_anterior,saldo_nuevo,
      costo_unitario_centavos,costo_total_centavos,proveedor,observaciones,fecha_documento,creado_en
    FROM kardex_movimientos WHERE establecimiento_id=$1 AND producto_id=$2
    ORDER BY creado_en DESC,id DESC`, [tenantId, productId]);
  return rows.map((row) => ({ ...row, costo_total_centavos: Number(row.costo_total_centavos) }));
}

async function createNamedEntity(pool, { actor, input }, table, action) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assertUniqueName(client, table, actor.tenantId, input.nombre);
    const id = randomUUID();
    const { rows } = await client.query(`INSERT INTO ${table} (id,establecimiento_id,nombre)
      VALUES ($1,$2,$3) RETURNING id,nombre,activo`, [id, actor.tenantId, input.nombre]);
    await audit(client, actor, action, id, { nuevo: rows[0] });
    await client.query('COMMIT');
    return rows[0];
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

async function updateNamedEntity(pool, { actor, entityId, input }, table, action, allowed) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: found } = await client.query(`SELECT * FROM ${table}
      WHERE id=$1 AND establecimiento_id=$2 FOR UPDATE`, [entityId, actor.tenantId]);
    assert(found[0], 404, 'REGISTRO_NO_ENCONTRADO', 'El registro no existe en este establecimiento.');
    if (input.nombre && input.nombre.toLowerCase() !== found[0].nombre.toLowerCase()) {
      await assertUniqueName(client, table, actor.tenantId, input.nombre, entityId);
    }
    const changes = allowed.filter((field) => Object.hasOwn(input, field) && input[field] !== found[0][field]);
    assert(changes.length, 400, 'SIN_CAMBIOS', 'No hay cambios para guardar.');
    const assignments = changes.map((field, index) => `${field}=$${index + 1}`);
    const values = changes.map((field) => input[field]);
    const { rows } = await client.query(`UPDATE ${table} SET ${assignments.join(', ')}
      WHERE id=$${values.length + 1} AND establecimiento_id=$${values.length + 2} RETURNING *`,
    [...values, entityId, actor.tenantId]);
    await audit(client, actor, action, entityId, { cambios: diff(found[0], rows[0], changes) });
    await client.query('COMMIT');
    return rows[0];
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

async function assertUniqueName(client, table, tenantId, name, exceptId = null) {
  const { rows } = await client.query(`SELECT id FROM ${table}
    WHERE establecimiento_id=$1 AND lower(nombre)=lower($2) AND ($3::uuid IS NULL OR id<>$3)`,
  [tenantId, name, exceptId]);
  assert(!rows[0], 409, 'NOMBRE_DUPLICADO', 'Ya existe un registro con ese nombre.');
}

async function assertCategory(client, categoryId, tenantId) {
  if (!categoryId) return;
  const { rows } = await client.query(`SELECT id FROM categorias_productos
    WHERE id=$1 AND establecimiento_id=$2 AND activo=TRUE`, [categoryId, tenantId]);
  assert(rows[0], 400, 'CATEGORIA_INVALIDA', 'Seleccione una categoría activa del establecimiento.');
}

async function findActiveSupplier(client, supplierId, tenantId) {
  const { rows } = await client.query(`SELECT id,nombre FROM proveedores
    WHERE id=$1 AND establecimiento_id=$2 AND activo=TRUE FOR UPDATE`, [supplierId, tenantId]);
  assert(rows[0], 400, 'PROVEEDOR_INVALIDO', 'Seleccione un proveedor activo del establecimiento.');
  return rows[0];
}

function audit(client, actor, action, entityId, data) {
  return client.query(`INSERT INTO auditoria
    (id,establecimiento_id,usuario_id,accion,entidad_id,datos) VALUES ($1,$2,$3,$4,$5,$6)`,
  [randomUUID(), actor.tenantId, actor.userId, action, entityId, JSON.stringify(data)]);
}

function diff(previous, current, fields) {
  return Object.fromEntries(fields.map((field) => [field, { anterior: previous[field] ?? null, nuevo: current[field] ?? null }]));
}

async function rollback(client) {
  try { await client.query('ROLLBACK'); } catch { /* La conexión ya no permite revertir. */ }
}
