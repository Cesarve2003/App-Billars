import {
  createChatMessage, listChatMessages, listChatReports, pinChatMessage, reportChatMessage,
  resolveChatReport, silenceChatUser, unsilenceChatUser, withdrawChatMessage,
} from '../services/chat.js';

export function createChatController({ pool }) {
  return {
    list: async (req, res) => res.json(await listChatMessages(pool, req.actor, req.validatedQuery)),
    create: async (req, res) => res.status(201).json({ mensaje: await createChatMessage(pool, {
      actor: req.actor, input: req.validatedBody,
    }) }),
    report: async (req, res) => {
      const report = await reportChatMessage(pool, {
        actor: req.actor, messageId: req.params.messageId, input: req.validatedBody,
      });
      res.status(report.repetido ? 200 : 201).json({ reporte: report });
    },
    pin: async (req, res) => res.json({ mensaje: await pinChatMessage(pool, {
      actor: req.actor, messageId: req.params.messageId, input: req.validatedBody,
    }) }),
    withdraw: async (req, res) => res.json({ mensaje: await withdrawChatMessage(pool, {
      actor: req.actor, messageId: req.params.messageId, input: req.validatedBody,
    }) }),
    silence: async (req, res) => res.json({ silencio: await silenceChatUser(pool, {
      actor: req.actor, userId: req.params.userId, input: req.validatedBody,
    }) }),
    unsilence: async (req, res) => res.json({ silencio: await unsilenceChatUser(pool, {
      actor: req.actor, userId: req.params.userId,
    }) }),
    reports: async (req, res) => res.json(await listChatReports(pool, req.actor.tenantId, req.validatedQuery)),
    resolveReport: async (req, res) => res.json({ reporte: await resolveChatReport(pool, {
      actor: req.actor, reportId: req.params.reportId, input: req.validatedBody,
    }) }),
  };
}
