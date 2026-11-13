import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAccount, getConfiguredTables, getEstablishmentConfiguration, submitTransfer } from '../api.js';

class FakeRequest {
  static instance;

  constructor() {
    FakeRequest.instance = this;
    this.headers = {};
    this.listeners = {};
    this.uploadListeners = {};
    this.upload = { addEventListener: (name, callback) => { this.uploadListeners[name] = callback; } };
    this.status = 201;
    this.response = { pago_id: 'payment-id' };
    this.responseText = '';
  }

  open(method, url) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name, value) {
    this.headers[name] = value;
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  send(body) {
    this.body = body;
    this.uploadListeners.progress?.({ lengthComputable: true, loaded: 1, total: 2 });
    queueMicrotask(() => this.listeners.load());
  }
}

describe('cliente de transferencias', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('extrae la cuenta del sobre estándar de la API', async () => {
    const account = { sesion_id: 'session-id', version: 2 };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ cuenta: account }),
    }));

    await expect(getAccount('session-id', 'jwt')).resolves.toEqual(account);
  });

  it('consulta configuración y mesas usando el token del personal', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ establecimiento: { nombre: 'App Billars' } }),
      })
      .mockResolvedValueOnce({
        ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ mesas: [{ id: 'mesa-1', numero: 1 }] }),
      });
    vi.stubGlobal('fetch', fetchMock);
    await expect(getEstablishmentConfiguration('jwt-admin')).resolves.toMatchObject({ nombre: 'App Billars' });
    await expect(getConfiguredTables('jwt-admin')).resolves.toHaveLength(1);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer jwt-admin');
  });

  it('envía multipart, Bearer e Idempotency-Key y reporta progreso', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeRequest);
    const progress = vi.fn();
    const payment = { modo: 'TOTAL', monto_esperado_centavos: 1000 };
    const result = await submitTransfer({
      sessionId: 'session-id',
      token: 'jwt',
      idempotencyKey: 'unique-key',
      payment,
      receipt: new File(['image'], 'receipt.jpg', { type: 'image/jpeg' }),
      onProgress: progress,
    });

    expect(result).toEqual({ pago_id: 'payment-id' });
    expect(FakeRequest.instance.method).toBe('POST');
    expect(FakeRequest.instance.headers).toEqual({ Authorization: 'Bearer jwt', 'Idempotency-Key': 'unique-key' });
    expect(FakeRequest.instance.body.get('comprobante')).toBeInstanceOf(File);
    expect(JSON.parse(FakeRequest.instance.body.get('pago'))).toEqual(payment);
    expect(progress).toHaveBeenCalledWith(50);
  });

  it('traduce un 413 sin respuesta JSON a un error accionable', async () => {
    class TooLargeRequest extends FakeRequest {
      constructor() {
        super();
        this.status = 413;
        this.response = null;
      }
    }
    vi.stubGlobal('XMLHttpRequest', TooLargeRequest);
    await expect(submitTransfer({
      sessionId: 'session-id', token: 'jwt', idempotencyKey: 'key', payment: {}, receipt: new File(['x'], 'x.jpg'),
    })).rejects.toEqual(expect.objectContaining({
      status: 413,
      message: expect.stringMatching(/tamaño permitido/i),
    }));
  });
});
