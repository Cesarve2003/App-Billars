import { z } from 'zod';

export const fcmToken = z.string().trim().min(20).max(4096).regex(/^\S+$/);

export const notificationDeviceSchema = z.object({
  token: fcmToken,
  proveedor: z.literal('FCM'),
  plataforma: z.literal('ANDROID'),
  dispositivo_id: z.string().trim().min(1).max(200).nullable().optional(),
  app_version: z.string().trim().min(1).max(40).nullable().optional(),
}).strict();

export const deactivateNotificationDeviceSchema = z.object({ token: fcmToken }).strict();
export const timeAlertParamsSchema = z.object({ alertId: z.uuid() }).strict();
