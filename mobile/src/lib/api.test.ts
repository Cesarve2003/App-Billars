import assert from 'node:assert/strict';
import test from 'node:test';

test('registra y cancela la preinscripción autenticada de un torneo', async () => {
  const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://api.app-billars.test';
  const calls: { url: string; method: string; authorization: string | null }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    calls.push({
      url: String(input), method: init?.method ?? 'GET',
      authorization: new Headers(init?.headers).get('Authorization'),
    });
    return new Response(JSON.stringify({ preinscripcion: {
      publicacion_id: '11111111-1111-4111-8111-111111111111',
      estado: init?.method === 'DELETE' ? 'CANCELADA' : 'ACTIVA',
    } }), { status: init?.method === 'DELETE' ? 200 : 201,
    headers: { 'content-type': 'application/json' } });
  };
  try {
    const { cancelTournamentRegistration, registerTournament } = await import('./api');
    const publicationId = '11111111-1111-4111-8111-111111111111';
    assert.equal((await registerTournament('jwt-cliente', publicationId)).preinscripcion.estado, 'ACTIVA');
    assert.equal((await cancelTournamentRegistration('jwt-cliente', publicationId)).preinscripcion.estado, 'CANCELADA');
    assert.deepEqual(calls.map((call) => call.method), ['POST', 'DELETE']);
    assert.ok(calls.every((call) => call.url.endsWith(`/api/feed/publicaciones/${publicationId}/preinscripcion`)));
    assert.ok(calls.every((call) => call.authorization === 'Bearer jwt-cliente'));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
  }
});

test('envía mensajes y reportes autenticados al chat', async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.app-billars.test';
  const calls: { url: string; method: string; body?: string }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET', body: init?.body as string | undefined });
    const isReport = String(input).endsWith('/reportar');
    return new Response(JSON.stringify(isReport ? { reporte: { id: 'reporte-1', estado: 'PENDIENTE', repetido: false } }
      : { mensaje: { id: 'mensaje-1', contenido: 'Hola jugadores' } }), {
      status: 201, headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const { reportChatMessage, sendChatMessage } = await import('./api');
    await sendChatMessage('jwt-cliente', 'Hola jugadores');
    await reportChatMessage('jwt-cliente', 'mensaje-2', 'Contenido inapropiado');
    assert.deepEqual(calls.map((call) => call.method), ['POST', 'POST']);
    assert.deepEqual(JSON.parse(calls[0].body ?? '{}'), { contenido: 'Hola jugadores' });
    assert.deepEqual(JSON.parse(calls[1].body ?? '{}'), { motivo: 'Contenido inapropiado' });
    assert.ok(calls[1].url.endsWith('/api/chat/mensajes/mensaje-2/reportar'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('registra y desactiva el token FCM del dispositivo autenticado', async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.app-billars.test';
  const calls: { url: string; body?: string }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), body: init?.body as string | undefined });
    return new Response(JSON.stringify({ dispositivo: { id: 'device-1', activo: calls.length === 1 } }), {
      status: calls.length === 1 ? 201 : 200, headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const { deactivateNotificationDevice, registerNotificationDevice } = await import('./api');
    const token = `fcm-${'a'.repeat(80)}`;
    await registerNotificationDevice('jwt-cliente', {
      token, proveedor: 'FCM', plataforma: 'ANDROID', app_version: '1.0.0',
    });
    await deactivateNotificationDevice('jwt-cliente', token);
    assert.ok(calls[0].url.endsWith('/api/notificaciones/dispositivos'));
    assert.deepEqual(JSON.parse(calls[0].body ?? '{}'), {
      token, proveedor: 'FCM', plataforma: 'ANDROID', app_version: '1.0.0',
    });
    assert.ok(calls[1].url.endsWith('/api/notificaciones/dispositivos/desactivar'));
    assert.deepEqual(JSON.parse(calls[1].body ?? '{}'), { token });
  } finally { globalThis.fetch = originalFetch; }
});

test('cierra sesión y da de baja las push con el refresh token, sin depender de un JWT vigente', async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.app-billars.test';
  const originalFetch = globalThis.fetch;
  let sent: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    assert.ok(String(input).endsWith('/api/auth/cliente/logout'));
    sent = init;
    return new Response(null, { status: 204 });
  };
  try {
    const { logoutClientSession } = await import('./api');
    await logoutClientSession('refresh-iter', 'same-phone');
    assert.deepEqual(JSON.parse(sent?.body as string), {
      refresh_token: 'refresh-iter', token_notificacion: 'same-phone',
    });
    assert.equal(new Headers(sent?.headers).has('Authorization'), false);
  } finally { globalThis.fetch = originalFetch; }
});
