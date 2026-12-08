import {
  acknowledgePosAlert, deactivateNotificationDevice, listPendingPosAlerts, registerNotificationDevice,
} from '../services/dispositivos.js';

export function createNotificationController({ pool }) {
  return {
    registerDevice: async (req, res) => res.status(201).json({ dispositivo: await registerNotificationDevice(pool, {
      actor: req.actor, input: req.validatedBody,
    }) }),
    deactivateDevice: async (req, res) => res.json({ dispositivo: await deactivateNotificationDevice(pool, {
      actor: req.actor, token: req.validatedBody.token,
    }) }),
    pendingPosAlerts: async (req, res) => res.json({
      alertas: await listPendingPosAlerts(pool, req.actor.tenantId),
    }),
    acknowledgePosAlert: async (req, res) => {
      const alert = await acknowledgePosAlert(pool, { actor: req.actor, alertId: req.params.alertId });
      if (!alert) return res.status(404).json({
        error: { code: 'ALERTA_NO_ENCONTRADA', message: 'La alerta no existe en este establecimiento.' },
      });
      return res.json({ alerta: alert });
    },
  };
}
