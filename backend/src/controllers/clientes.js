import { getCurrentClientTable } from '../services/clientes.js';

export function createClientController({ pool }) {
  return {
    currentTable: async (req, res) => res.json(await getCurrentClientTable(pool, req.actor)),
  };
}
