import { changePassword, login, logout, logoutClient, rotateRefresh } from '../services/auth.js';
import { loginFirebaseClient } from '../services/auth-clientes.js';

const COOKIE = 'app_billars_refresh';
const cookieOptions = (secure) => ({
  httpOnly: true, sameSite: 'strict', secure, path: '/api/auth', maxAge: 30 * 86400000,
});

function readCookie(req) {
  const cookies = Object.fromEntries((req.headers.cookie ?? '').split(';').flatMap((part) => {
    const index = part.indexOf('=');
    return index < 0 ? [] : [[part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())]];
  }));
  return cookies[COOKIE];
}

const metadata = (req) => ({ ip: req.ip, userAgent: req.get('user-agent')?.slice(0, 500) });

export function createAuthController({
  pool, jwt, firebaseAuth = null, mobileTenantId = null, production = false,
}) {
  const respond = (res, result) => {
    res.cookie(COOKIE, result.refresh.token, cookieOptions(production));
    res.json({ access_token: result.accessToken, usuario: result.usuario });
  };
  const respondClient = (res, result) => res.json({
    access_token: result.accessToken, refresh_token: result.refresh.token, usuario: result.usuario,
  });
  return {
    login: async (req, res) => respond(res, await login(pool, jwt, {
      input: req.validatedBody, metadata: metadata(req),
    })),
    refresh: async (req, res) => respond(res, await rotateRefresh(
      pool, jwt, readCookie(req), metadata(req),
    )),
    clientFirebase: async (req, res) => respondClient(res, await loginFirebaseClient(pool, jwt, {
      firebaseAuth, mobileTenantId, input: req.validatedBody, metadata: metadata(req),
    })),
    clientRefresh: async (req, res) => respondClient(res, await rotateRefresh(
      pool, jwt, req.validatedBody.refresh_token, metadata(req),
    )),
    clientLogout: async (req, res) => {
      await logoutClient(pool, req.validatedBody);
      res.status(204).end();
    },
    logout: async (req, res) => {
      await logout(pool, readCookie(req));
      res.clearCookie(COOKIE, { ...cookieOptions(production), maxAge: undefined });
      res.status(204).end();
    },
    me: async (req, res) => res.json({ usuario: req.actor }),
    changePassword: async (req, res) => respond(res, await changePassword(pool, jwt, {
      actor: req.actor, input: req.validatedBody, metadata: metadata(req),
    })),
  };
}
