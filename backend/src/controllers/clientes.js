import { getCurrentClientTable, listRegisteredClients } from '../services/clientes.js';

export function createClientController({ pool }) {
  return {
    currentTable: async (req, res) => res.json(await getCurrentClientTable(pool, req.actor)),
    list: async (req, res) => res.json({
      clientes: await listRegisteredClients(pool, req.actor.tenantId, req.validatedQuery),
    }),
  };
}
