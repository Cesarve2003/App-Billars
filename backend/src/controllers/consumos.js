import { cancelConsumption, registerConsumption } from '../services/consumos.js';

export function createConsumptionController({ pool }) {
  return {
    post: async (req, res) => {
      const result = await registerConsumption(pool, {
        actor: req.actor,
        sessionId: req.params.sessionId,
        input: req.validatedBody,
      });
      res.status(201).json(result);
    },
    cancel: async (req, res) => res.json(await cancelConsumption(pool, {
      actor: req.actor, sessionId: req.params.sessionId,
      consumptionId: req.params.consumptionId, input: req.validatedBody,
    })),
  };
}
