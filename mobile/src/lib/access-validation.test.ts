import assert from 'node:assert/strict';
import test from 'node:test';
import { accessValidation } from './access-validation';

const valid = { name: 'José O’Neill', email: 'jugador+mesa@example.com', password: 'Clave con espacios 2026!' };

test('el acceso admite correos con alias, nombres con tildes y contraseñas sin recortar', () => {
  assert.equal(accessValidation('register', valid), null);
  assert.equal(accessValidation('login', { ...valid, name: '', email: ' jugador@example.com ' }), null);
});

test('rechaza correos incompletos, espacios internos y longitudes excesivas', () => {
  for (const email of ['', 'sin-arroba', 'a@', 'a@@b.com', 'a b@example.com', 'a@.com', 'a@b..com', '.a@example.com',
    'a.@example.com', 'a..b@example.com', 'a@-example.com', 'a@example-.com', 'a@example.123', `${'a'.repeat(255)}@example.com`]) {
    assert.ok(accessValidation('login', { ...valid, email }), email);
  }
});

test('valida límites de claves y nombres según el formulario', () => {
  for (const password of ['', 'corta', 'x'.repeat(129)]) assert.ok(accessValidation('login', { ...valid, password }));
  for (const name of ['', '   ', 'A', 'x'.repeat(121)]) assert.ok(accessValidation('register', { ...valid, name }));
  assert.equal(accessValidation('reset', { ...valid, name: '', password: '' }), null);
});
