import { getCurrentClientTable, listRegisteredClients } from '../services/clientes.js';
import { listConnectedClients } from '../services/presencia.js';

export function createClientController({ pool, getClientSockets }) {
  return {
    currentTable: async (req, res) => res.json(await getCurrentClientTable(pool, req.actor)),
    connected: async (req, res) => res.set('Cache-Control', 'no-store').json(
      await listConnectedClients(pool, getClientSockets, req.actor.tenantId),
    ),
    list: async (req, res) => res.json({
      clientes: await listRegisteredClients(pool, req.actor.tenantId, req.validatedQuery),
    }),
  };
}
