import {
  closeShift, openShift, readCurrentShift, readShiftReport, registerCashMovement,
} from '../services/caja.js';

export function createCashController({ pool }) {
  return {
    current: async (req, res) => res.json({ turno: await readCurrentShift(pool, req.actor) }),
    open: async (req, res) => res.status(201).json({ turno: await openShift(pool, {
      actor: req.actor, input: req.validatedBody,
    }) }),
    movement: async (req, res) => res.status(201).json({ movimiento: await registerCashMovement(pool, {
      actor: req.actor, shiftId: req.params.shiftId, input: req.validatedBody,
    }) }),
    report: async (req, res) => res.json({
      turno: await readShiftReport(pool, req.actor.tenantId, req.params.shiftId),
    }),
    close: async (req, res) => res.json({ turno: await closeShift(pool, {
      actor: req.actor, shiftId: req.params.shiftId, input: req.validatedBody,
    }) }),
  };
}
