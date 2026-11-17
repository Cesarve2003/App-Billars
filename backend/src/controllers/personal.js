import { createCashier, listStaff, resetStaffPassword, updateStaff } from '../services/personal.js';

export function createStaffController({ pool }) {
  return {
    list: async (req, res) => res.json({ personal: await listStaff(pool, req.actor.tenantId) }),
    create: async (req, res) => res.status(201).json({ usuario: await createCashier(pool, {
      actor: req.actor, input: req.validatedBody,
    }) }),
    update: async (req, res) => res.json({ usuario: await updateStaff(pool, {
      actor: req.actor, userId: req.params.usuarioId, input: req.validatedBody,
    }) }),
    resetPassword: async (req, res) => res.json(await resetStaffPassword(pool, {
      actor: req.actor, userId: req.params.usuarioId, input: req.validatedBody,
    })),
  };
}
