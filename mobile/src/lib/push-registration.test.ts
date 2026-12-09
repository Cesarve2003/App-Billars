import assert from 'node:assert/strict';
import test from 'node:test';
import { pushRegistrationFailure, registerPushDevice } from './push-registration';

function harness({ expoGo = false, permission = 'granted', canAskAgain = true } = {}) {
  const calls: string[] = [];
  const dependencies = {
    platform: 'android', expoGo,
    configureChannels: async () => { calls.push('channels'); },
    getPermission: async () => { calls.push('permission'); return { status: permission, granted: permission === 'granted', canAskAgain }; },
    requestPermission: async () => { calls.push('prompt'); return { status: 'granted', granted: true, canAskAgain: true }; },
    getToken: async () => { calls.push('token'); return { type: 'android', data: 'native-fcm-token' }; },
    upload: async (token: string) => { calls.push(`upload:${token}`); },
  };
  return { calls, dependencies };
}

test('registra FCM en la app Android instalada usando la detección nativa, no los metadatos del manifiesto', async () => {
  const { calls, dependencies } = harness();
  assert.equal((await registerPushDevice(dependencies)).state, 'active');
  assert.deepEqual(calls, ['channels', 'permission', 'token', 'upload:native-fcm-token']);
});

test('solo bloquea el registro cuando la detección nativa confirma Expo Go', async () => {
  const { calls, dependencies } = harness({ expoGo: true });
  assert.equal((await registerPushDevice(dependencies)).state, 'expo-go');
  assert.deepEqual(calls, []);
});

test('configura canales antes de pedir permiso y registrar el token', async () => {
  const { calls, dependencies } = harness({ permission: 'undetermined' });
  assert.equal((await registerPushDevice(dependencies)).state, 'active');
  assert.deepEqual(calls, ['channels', 'permission', 'prompt', 'token', 'upload:native-fcm-token']);
});

test('no oculta permisos denegados ni vuelve a pedirlos cada minuto', async () => {
  const { calls, dependencies } = harness({ permission: 'denied' });
  assert.equal((await registerPushDevice(dependencies)).state, 'permission-denied');
  assert.deepEqual(calls, ['channels', 'permission']);
  assert.equal((await registerPushDevice(dependencies, true)).state, 'active');
  assert.ok(calls.includes('prompt'));
});

test('si Android ya no permite solicitar el permiso indica que se necesitan los ajustes', async () => {
  const { calls, dependencies } = harness({ permission: 'denied', canAskAgain: false });
  assert.equal((await registerPushDevice(dependencies, true)).state, 'permission-denied');
  assert.equal(calls.includes('prompt'), false);
  assert.equal(calls.includes('token'), false);
});

test('no anuncia éxito cuando falta el token o falla el registro autenticado', async () => {
  const { dependencies } = harness();
  await assert.rejects(registerPushDevice({ ...dependencies,
    getToken: async () => ({ type: 'android', data: '' }),
  }), /FCM_TOKEN_NO_DISPONIBLE/);
  await assert.rejects(registerPushDevice({ ...dependencies,
    upload: async () => { throw new Error('Sin conexión'); },
  }), /Sin conexión/);
  assert.equal(pushRegistrationFailure({ status: 401 }).state, 'error');
  assert.match(pushRegistrationFailure({ status: 401 }).message, /Cierra e inicia sesión/);
  assert.match(pushRegistrationFailure(new Error('Error secreto que no se debe exponer')).message, /Revisa la conexión/);
});
