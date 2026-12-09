import assert from 'node:assert/strict';
import test from 'node:test';
import { loginSchema, createCashierSchema } from '../src/validators/auth.js';
import { calendarDate, phoneNumber, queryInteger, timeZone } from '../src/validators/campos.js';
import { createProductSchema, stockEntrySchema, stockAdjustmentSchema, createSupplierSchema } from '../src/validators/catalogo.js';
import { openShiftSchema, cashMovementSchema, closeShiftSchema } from '../src/validators/caja.js';
import { establishmentConfigurationSchema, createTableSchema } from '../src/validators/configuracion.js';
import { consumptionSchema, checkoutPaymentSchema, timeChargeAdjustmentSchema } from '../src/validators/pagos.js';
import { extendSessionSchema } from '../src/validators/sesiones.js';
import { chatSilenceSchema, chatListSchema } from '../src/validators/chat.js';
import { historyQuerySchema } from '../src/validators/historial.js';
import { clientSearchSchema } from '../src/validators/clientes.js';
import { feedListSchema, publicationListSchema } from '../src/validators/publicaciones.js';

const id = '10000000-0000-4000-8000-000000000001';

test('cantidades, minutos, mesas y existencias solo aceptan enteros reales dentro de su rango', () => {
  const cases = [
    [consumptionSchema, { producto_id: id, cantidad: 1 }, 'cantidad', 1000],
    [createTableSchema, { numero: 1 }, 'numero', 9999],
    [stockEntrySchema, { cantidad: 1, proveedor_id: id, costo_unitario_centavos: 100, observaciones: 'Compra' }, 'cantidad', 1000000],
    [stockAdjustmentSchema, { nuevo_stock: 1, observaciones: 'Conteo físico' }, 'nuevo_stock', 1000000000],
    [createProductSchema, { nombre: 'Cerveza', precio_centavos: 225, stock_minimo: 1 }, 'stock_minimo', 1000000],
    [extendSessionSchema, { segundos: 60, motivo: 'Tiempo adicional' }, 'segundos', 86400],
    [chatSilenceSchema, { motivo: 'Mensaje ofensivo', duracion_horas: 1 }, 'duracion_horas', 720],
  ];
  for (const [schema, input, field, max] of cases) {
    assert.ok(schema.safeParse(input).success, field);
    for (const bad of ['1', '1e2', 'abc', '', '2.5', 1.5, -1, max + 1, NaN, Infinity, null, true, [], {}]) {
      assert.equal(schema.safeParse({ ...input, [field]: bad }).success, false, `${field}: ${String(bad)}`);
    }
  }
});

test('importes se reciben en centavos enteros y nunca convierten texto ni fracciones silenciosamente', () => {
  const cases = [
    [createProductSchema, { nombre: 'Agua', precio_centavos: 50 }, 'precio_centavos'],
    [establishmentConfigurationSchema, { tarifa_hora_centavos: 600 }, 'tarifa_hora_centavos'],
    [openShiftSchema, { fondo_inicial_centavos: 0 }, 'fondo_inicial_centavos'],
    [closeShiftSchema, { efectivo_contado_centavos: 0 }, 'efectivo_contado_centavos'],
    [cashMovementSchema, { tipo: 'EGRESO', motivo: 'Compra', monto_centavos: 100 }, 'monto_centavos'],
    [timeChargeAdjustmentSchema, { version_cuenta: 1, monto_tiempo_centavos: 100 }, 'monto_tiempo_centavos'],
  ];
  for (const [schema, input, field] of cases) {
    assert.ok(schema.safeParse(input).success);
    for (const bad of ['225', '2,25', '2.25', '1e3', -1, 2.25, NaN, Infinity, null, true]) {
      assert.equal(schema.safeParse({ ...input, [field]: bad }).success, false, `${field}: ${String(bad)}`);
    }
  }
  const checkout = { modo: 'TOTAL', version_cuenta: 1, monto_esperado_centavos: 225,
    asignaciones: [{ efectivo_centavos: 225 }] };
  assert.ok(checkoutPaymentSchema.safeParse(checkout).success);
  assert.equal(checkoutPaymentSchema.safeParse({ ...checkout, asignaciones: [{ efectivo_centavos: '225' }] }).success, false);
});

test('teléfonos aceptan formato nacional o internacional sin letras ni extensiones ambiguas', () => {
  for (const value of ['0991234567', '+593 99-123-4567', '(02) 234 5678', '', ' 0991234567 ']) {
    assert.ok(phoneNumber.safeParse(value).success, value);
  }
  for (const value of ['abc', '099abc1234', '++593123456', '123', '+1234567890123456', '0991234567 ext 1']) {
    assert.equal(phoneNumber.safeParse(value).success, false, value);
    assert.equal(createSupplierSchema.safeParse({ nombre: 'Proveedor', telefono: value }).success, false);
  }
});

test('fechas inexistentes y zonas horarias incorrectas se rechazan antes de consultar PostgreSQL', () => {
  assert.ok(calendarDate.safeParse('2028-02-29').success);
  for (const value of ['2026-02-29', '2026-02-30', '2026-04-31', '2026-13-01', '09/12/2026', 'texto']) {
    assert.equal(calendarDate.safeParse(value).success, false, value);
  }
  assert.ok(timeZone.safeParse('America/Guayaquil').success);
  assert.equal(timeZone.safeParse('America/NoExiste').success, false);
  assert.equal(historyQuerySchema.safeParse({ desde: '2026-12-10', hasta: '2026-12-09' }).success, false);
});

test('paginación URL no admite exponentes, signos, vacíos, decimales o listas', () => {
  for (const schema of [historyQuerySchema, chatListSchema, clientSearchSchema, feedListSchema, publicationListSchema]) {
    assert.ok(schema.safeParse({}).success);
    assert.ok(schema.safeParse({ limite: '10' }).success);
    for (const value of ['1e1', '+10', '-1', '1.5', '', ' ', '0x10', '10abc', ['10'], 10]) {
      assert.equal(schema.safeParse({ limite: value }).success, false, String(value));
    }
  }
  assert.equal(queryInteger(0).parse('0'), 0);
  assert.equal(queryInteger(0).safeParse('9007199254740993').success, false);
});

test('correos se normalizan antes de validar; nombres y claves conservan sus caracteres válidos', () => {
  const result = loginSchema.parse({ correo: '  Cajero+turno@Example.com ', password: 'Clave con espacios 2026!' });
  assert.equal(result.correo, 'cajero+turno@example.com');
  assert.equal(result.password, 'Clave con espacios 2026!');
  assert.ok(createCashierSchema.safeParse({ nombre: 'José O’Neill', correo: 'cajero@example.com', password_temporal: 'Temporal-2026!' }).success);
  for (const correo of ['no-es-correo', 'a@@b.com', 'a b@example.com']) assert.equal(loginSchema.safeParse({ correo, password: 'Temporal-2026!' }).success, false);
  assert.equal(createProductSchema.safeParse({ nombre: ' '.repeat(3), precio_centavos: 100 }).success, false);
  assert.equal(createCashierSchema.safeParse({ nombre: 'x'.repeat(121), correo: 'a@b.com', password_temporal: 'Temporal-2026!' }).success, false);
});
