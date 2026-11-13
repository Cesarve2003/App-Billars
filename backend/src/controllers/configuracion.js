import { readEstablishment, updateEstablishment } from '../services/configuracion.js';
import { createTable, listTables, updateTable } from '../services/mesas.js';

export function createConfigurationController({ pool }) {
  return {
    getEstablishment: async (req, res) => {
      res.json({ establecimiento: await readEstablishment(pool, req.actor.tenantId) });
    },
    patchEstablishment: async (req, res) => {
      const establishment = await updateEstablishment(pool, { actor: req.actor, input: req.validatedBody });
      res.json({ establecimiento: establishment });
    },
    listTables: async (req, res) => {
      res.json({ mesas: await listTables(pool, req.actor.tenantId) });
    },
    createTable: async (req, res) => {
      const table = await createTable(pool, { actor: req.actor, input: req.validatedBody });
      res.status(201).json({ mesa: table });
    },
    updateTable: async (req, res) => {
      const table = await updateTable(pool, {
        actor: req.actor, tableId: req.params.mesaId, input: req.validatedBody,
      });
      res.json({ mesa: table });
    },
  };
}
