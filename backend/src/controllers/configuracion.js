import { readEstablishment, updateEstablishment } from '../services/configuracion.js';

export function createConfigurationController({ pool }) {
  return {
    getEstablishment: async (req, res) => {
      res.json({ establecimiento: await readEstablishment(pool, req.actor.tenantId) });
    },
    patchEstablishment: async (req, res) => {
      const establishment = await updateEstablishment(pool, { actor: req.actor, input: req.body });
      res.json({ establecimiento: establishment });
    },
  };
}
