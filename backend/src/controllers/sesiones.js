import {
  addPlayer, cancelSession, changeSessionModality, closeSessionWithoutBalance, extendSession, listOperationalTables,
  openSession, pauseSession, readSession, removePlayer, resumeSession, stopSession,
} from '../services/sesiones.js';

export function createSessionController({ pool }) {
  return {
    listTables: async (req, res) => res.json({ mesas: await listOperationalTables(pool, req.actor.tenantId) }),
    get: async (req, res) => res.json({ sesion: await readSession(pool, req.params.sessionId, req.actor.tenantId) }),
    open: async (req, res) => res.status(201).json({ sesion: await openSession(pool, {
      actor: req.actor, tableId: req.params.mesaId, input: req.validatedBody,
    }) }),
    pause: async (req, res) => res.json({ sesion: await pauseSession(pool, {
      actor: req.actor, sessionId: req.params.sessionId, reason: req.validatedBody.motivo,
    }) }),
    resume: async (req, res) => res.json({ sesion: await resumeSession(pool, {
      actor: req.actor, sessionId: req.params.sessionId,
    }) }),
    extend: async (req, res) => res.json({ sesion: await extendSession(pool, {
      actor: req.actor, sessionId: req.params.sessionId, input: req.validatedBody,
    }) }),
    changeModality: async (req, res) => res.json({ sesion: await changeSessionModality(pool, {
      actor: req.actor, sessionId: req.params.sessionId, input: req.validatedBody,
    }) }),
    addPlayer: async (req, res) => res.status(201).json({ sesion: await addPlayer(pool, {
      actor: req.actor, sessionId: req.params.sessionId, input: req.validatedBody,
    }) }),
    removePlayer: async (req, res) => res.json({ sesion: await removePlayer(pool, {
      actor: req.actor, sessionId: req.params.sessionId, playerId: req.params.playerId,
    }) }),
    stop: async (req, res) => res.json({ sesion: await stopSession(pool, {
      actor: req.actor, sessionId: req.params.sessionId,
    }) }),
    closeWithoutBalance: async (req, res) => res.json(await closeSessionWithoutBalance(pool, {
      actor: req.actor, sessionId: req.params.sessionId, input: req.validatedBody,
    })),
    cancel: async (req, res) => res.json({ sesion: await cancelSession(pool, {
      actor: req.actor, sessionId: req.params.sessionId, reason: req.validatedBody.motivo,
    }) }),
  };
}
