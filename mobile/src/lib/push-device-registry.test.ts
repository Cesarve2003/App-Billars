import assert from 'node:assert/strict';
import test from 'node:test';
import { createPushDeviceRegistry } from './push-device-registry';

test('espera el registro de Iter antes de cerrar y registrar a César en el mismo teléfono', async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const calls: string[] = [];
  let savedToken: string | null = null;
  const registry = createPushDeviceRegistry({
    readToken: async () => savedToken,
    saveToken: async (token) => { savedToken = token; },
    register: async (accessToken, token) => {
      calls.push(`register:${accessToken}:${token}`);
      if (accessToken === 'iter') { started.resolve(); await release.promise; }
    },
    close: async (accessToken, token, refreshToken) => { calls.push(`close:${accessToken}:${token}:${refreshToken}`); },
  });
  const iter = registry.open('iter');
  const oldRegistration = iter.register('same-phone');
  await started.promise;
  iter.stop();
  const closing = iter.close('refresh-iter');
  const cesar = registry.open('cesar');
  const newRegistration = cesar.register('same-phone');
  const lateCallback = iter.register('late-token');
  release.resolve();
  await Promise.all([oldRegistration, closing, newRegistration, lateCallback]);
  assert.deepEqual(calls, ['register:iter:same-phone', 'close:iter:same-phone:refresh-iter', 'register:cesar:same-phone']);
  assert.equal(savedToken, 'same-phone');
});

test('cancela registros que aún esperaban permisos o la cola cuando la cuenta ya cambió', async () => {
  const calls: string[] = [];
  const registry = createPushDeviceRegistry({
    readToken: async () => 'same-phone', saveToken: async () => {},
    register: async (accessToken) => { calls.push(accessToken); }, close: async () => {},
  });
  const iter = registry.open('iter');
  const queued = iter.register('same-phone');
  const cesar = registry.open('cesar');
  await Promise.all([queued, iter.register('late-token'), cesar.register('same-phone')]);
  assert.deepEqual(calls, ['cesar']);
});

test('conserva el token para la baja aunque falle la respuesta del registro y permite reintentar', async () => {
  let savedToken: string | null = null;
  let attempts = 0;
  let closedWith: string | null = null;
  const registry = createPushDeviceRegistry({
    readToken: async () => savedToken, saveToken: async (token) => { savedToken = token; },
    register: async () => { if (++attempts === 1) throw new Error('Respuesta perdida'); },
    close: async (_access, token) => { closedWith = token; },
  });
  const iter = registry.open('iter');
  await assert.rejects(iter.register('same-phone'), /Respuesta perdida/);
  await iter.close('refresh-iter');
  assert.equal(closedWith, 'same-phone');
  await registry.open('cesar').register('same-phone');
  assert.equal(attempts, 2);
});
