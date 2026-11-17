import { listPersonalHistory, listStaffHistory } from '../services/historial.js';

export function createHistoryController({ pool }) {
  return {
    staff: async (req, res) => res.json({
      tipo: req.params.tipo,
      ...await listStaffHistory(pool, req.actor, req.params.tipo, req.validatedQuery),
    }),
    personal: async (req, res) => res.json({
      tipo: req.params.tipo,
      ...await listPersonalHistory(pool, req.actor, req.params.tipo, req.validatedQuery),
    }),
  };
}
