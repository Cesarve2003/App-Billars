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
