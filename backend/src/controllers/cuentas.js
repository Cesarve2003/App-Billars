import { readAccount } from '../services/cuentas.js';

export function createAccountController({ pool }) {
  return {
    get: async (req, res) => {
      const account = await readAccount(pool, req.params.sessionId, req.actor.tenantId);
      res.json({ cuenta: account });
    },
  };
}
