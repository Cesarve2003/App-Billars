import { Router } from 'express';
import multer from 'multer';
import { createAccountController } from '../controllers/cuentas.js';
import { createConsumptionController } from '../controllers/consumos.js';
import { createPaymentController } from '../controllers/pagos.js';
import { createConfigurationController } from '../controllers/configuracion.js';
import { createCatalogController } from '../controllers/catalogo.js';
import { createSessionController } from '../controllers/sesiones.js';
import { createCashController } from '../controllers/caja.js';
import { createHistoryController } from '../controllers/historial.js';
import { createAuthController } from '../controllers/auth.js';
import { createStaffController } from '../controllers/personal.js';
import { createClientController } from '../controllers/clientes.js';
import { createPublicationController } from '../controllers/publicaciones.js';
import { createChatController } from '../controllers/chat.js';
import { createNotificationController } from '../controllers/notificaciones.js';
import { AppError } from '../errors.js';
import { authenticate, requireRoles, requireUpdatedPassword } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  cancelConsumptionSchema, consumptionParamsSchema, consumptionSchema, paymentParamsSchema, sessionParamsSchema,
  timeChargeAdjustmentSchema,
} from '../validators/pagos.js';
import {
  createTableSchema, establishmentConfigurationSchema, tableParamsSchema, updateTableSchema,
} from '../validators/configuracion.js';
import {
  categoryParamsSchema, createCategorySchema, createProductSchema, createSupplierSchema,
  productParamsSchema, stockAdjustmentSchema, stockEntrySchema, supplierParamsSchema, updateCategorySchema,
  updateProductSchema, updateSupplierSchema,
} from '../validators/catalogo.js';
import {
  addPlayerSchema, changeModalitySchema, closeZeroBalanceSchema, extendSessionSchema, openSessionSchema, playerParamsSchema,
  reasonSchema, sessionOperationParamsSchema, tableSessionParamsSchema,
} from '../validators/sesiones.js';
import { cashMovementSchema, closeShiftSchema, openShiftSchema, shiftParamsSchema } from '../validators/caja.js';
import {
  historyQuerySchema, personalHistoryParamsSchema, staffHistoryParamsSchema,
} from '../validators/historial.js';
import {
  changePasswordSchema, clientLogoutSchema, clientRefreshSchema, createCashierSchema, firebaseClientLoginSchema,
  loginSchema, resetStaffPasswordSchema, staffParamsSchema, updateStaffSchema,
} from '../validators/auth.js';
import { clientSearchSchema } from '../validators/clientes.js';
import {
  feedListSchema, publicationListSchema, publicationParamsSchema, withdrawPublicationSchema,
} from '../validators/publicaciones.js';
import {
  chatListSchema, chatMessageParamsSchema, chatPinSchema, chatReasonSchema, chatReportListSchema,
  chatReportParamsSchema, chatResolveReportSchema, chatSilenceSchema, chatUserParamsSchema,
  createChatMessageSchema,
} from '../validators/chat.js';
import {
  deactivateNotificationDeviceSchema, notificationDeviceSchema, timeAlertParamsSchema,
} from '../validators/notificaciones.js';

export function createApiRouter(dependencies) {
  const router = Router();
  const accounts = createAccountController(dependencies);
  const consumptions = createConsumptionController(dependencies);
  const payments = createPaymentController(dependencies);
  const configuration = createConfigurationController(dependencies);
  const catalog = createCatalogController(dependencies);
  const sessions = createSessionController(dependencies);
  const cash = createCashController(dependencies);
  const history = createHistoryController(dependencies);
  const auth = createAuthController(dependencies);
  const staff = createStaffController(dependencies);
  const clients = createClientController(dependencies);
  const publications = createPublicationController(dependencies);
  const chat = createChatController(dependencies);
  const notifications = createNotificationController(dependencies);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: dependencies.maxReceiptBytes, files: 8, fields: 2, fieldSize: 128 * 1024 },
    fileFilter: (_req, file, callback) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        return callback(new AppError(415, 'TIPO_IMAGEN_INVALIDO', 'Use una imagen JPEG, PNG o WebP.'));
      }
      return callback(null, true);
    },
  });

  router.post('/auth/login', validateBody(loginSchema), auth.login);
  router.post('/auth/refresh', auth.refresh);
  router.post('/auth/logout', auth.logout);
  router.post('/auth/cliente/firebase', validateBody(firebaseClientLoginSchema), auth.clientFirebase);
  router.post('/auth/cliente/refresh', validateBody(clientRefreshSchema), auth.clientRefresh);
  router.post('/auth/cliente/logout', validateBody(clientLogoutSchema), auth.clientLogout);
  router.use(authenticate(dependencies.pool, dependencies.jwt));
  router.get('/auth/me', auth.me);
  router.post('/auth/cambiar-clave', validateBody(changePasswordSchema), auth.changePassword);
  router.use(requireUpdatedPassword);
  router.get('/mi-historial/:tipo', requireRoles('CLIENTE'),
    validateParams(personalHistoryParamsSchema), validateQuery(historyQuerySchema), history.personal);
  router.get('/mi-mesa', requireRoles('CLIENTE'), clients.currentTable);
  router.get('/feed/publicaciones', validateQuery(feedListSchema), publications.feed);
  router.post('/feed/publicaciones/:publicationId/preinscripcion', requireRoles('CLIENTE'),
    validateParams(publicationParamsSchema), publications.registerTournament);
  router.delete('/feed/publicaciones/:publicationId/preinscripcion', requireRoles('CLIENTE'),
    validateParams(publicationParamsSchema), publications.cancelTournamentRegistration);
  router.get('/publicaciones/:publicationId/imagen', validateParams(publicationParamsSchema), publications.image);
  router.post('/notificaciones/dispositivos', requireRoles('CLIENTE'),
    validateBody(notificationDeviceSchema), notifications.registerDevice);
  router.post('/notificaciones/dispositivos/desactivar', requireRoles('CLIENTE'),
    validateBody(deactivateNotificationDeviceSchema), notifications.deactivateDevice);
  router.get('/chat/mensajes', validateQuery(chatListSchema), chat.list);
  router.post('/chat/mensajes', requireRoles('CLIENTE', 'CAJERO', 'ADMIN'), validateBody(createChatMessageSchema), chat.create);
  router.post('/chat/mensajes/:messageId/reportar', requireRoles('CLIENTE'),
    validateParams(chatMessageParamsSchema), validateBody(chatReasonSchema), chat.report);
  router.get('/chat/reportes', requireRoles('ADMIN'), validateQuery(chatReportListSchema), chat.reports);
  router.patch('/chat/mensajes/:messageId/fijar', requireRoles('ADMIN'),
    validateParams(chatMessageParamsSchema), validateBody(chatPinSchema), chat.pin);
  router.post('/chat/mensajes/:messageId/retirar', requireRoles('ADMIN'),
    validateParams(chatMessageParamsSchema), validateBody(chatReasonSchema), chat.withdraw);
  router.post('/chat/usuarios/:userId/silenciar', requireRoles('ADMIN'),
    validateParams(chatUserParamsSchema), validateBody(chatSilenceSchema), chat.silence);
  router.delete('/chat/usuarios/:userId/silenciar', requireRoles('ADMIN'),
    validateParams(chatUserParamsSchema), chat.unsilence);
  router.post('/chat/reportes/:reportId/resolver', requireRoles('ADMIN'),
    validateParams(chatReportParamsSchema), validateBody(chatResolveReportSchema), chat.resolveReport);
  router.use(requireRoles('ADMIN', 'CAJERO'));
  router.get('/clientes/conectados', clients.connected);
  router.get('/notificaciones/alertas-pos', notifications.pendingPosAlerts);
  router.post('/notificaciones/alertas-pos/:alertId/reconocer',
    validateParams(timeAlertParamsSchema), notifications.acknowledgePosAlert);
  router.get('/clientes', validateQuery(clientSearchSchema), clients.list);
  router.get('/publicaciones', validateQuery(publicationListSchema), publications.list);
  router.post('/publicaciones', upload.single('imagen'), publications.create);
  router.patch('/publicaciones/:publicationId', validateParams(publicationParamsSchema),
    upload.single('imagen'), publications.update);
  router.post('/publicaciones/:publicationId/retirar', requireRoles('ADMIN'),
    validateParams(publicationParamsSchema), validateBody(withdrawPublicationSchema), publications.withdraw);
  router.get('/historial/:tipo', validateParams(staffHistoryParamsSchema),
    validateQuery(historyQuerySchema), history.staff);
  router.get('/personal', requireRoles('ADMIN'), staff.list);
  router.post('/personal', requireRoles('ADMIN'), validateBody(createCashierSchema), staff.create);
  router.patch('/personal/:usuarioId', requireRoles('ADMIN'), validateParams(staffParamsSchema),
    validateBody(updateStaffSchema), staff.update);
  router.post('/personal/:usuarioId/restablecer-clave', requireRoles('ADMIN'),
    validateParams(staffParamsSchema), validateBody(resetStaffPasswordSchema), staff.resetPassword);
  router.get('/configuracion/establecimiento', configuration.getEstablishment);
  router.patch('/configuracion/establecimiento', requireRoles('ADMIN'),
    validateBody(establishmentConfigurationSchema), configuration.patchEstablishment);
  router.get('/configuracion/mesas', configuration.listTables);
  router.post('/configuracion/mesas', requireRoles('ADMIN'),
    validateBody(createTableSchema), configuration.createTable);
  router.patch('/configuracion/mesas/:mesaId', requireRoles('ADMIN'),
    validateParams(tableParamsSchema), validateBody(updateTableSchema), configuration.updateTable);
  router.get('/catalogo/categorias', catalog.listCategories);
  router.post('/catalogo/categorias', requireRoles('ADMIN'),
    validateBody(createCategorySchema), catalog.createCategory);
  router.patch('/catalogo/categorias/:categoryId', requireRoles('ADMIN'),
    validateParams(categoryParamsSchema), validateBody(updateCategorySchema), catalog.updateCategory);
  router.get('/catalogo/proveedores', catalog.listSuppliers);
  router.post('/catalogo/proveedores', requireRoles('ADMIN'),
    validateBody(createSupplierSchema), catalog.createSupplier);
  router.patch('/catalogo/proveedores/:supplierId', requireRoles('ADMIN'),
    validateParams(supplierParamsSchema), validateBody(updateSupplierSchema), catalog.updateSupplier);
  router.get('/catalogo/productos', catalog.listProducts);
  router.post('/catalogo/productos', requireRoles('ADMIN'),
    validateBody(createProductSchema), catalog.createProduct);
  router.patch('/catalogo/productos/:productId', requireRoles('ADMIN'),
    validateParams(productParamsSchema), validateBody(updateProductSchema), catalog.updateProduct);
  router.post('/inventario/productos/:productId/entradas',
    validateParams(productParamsSchema), validateBody(stockEntrySchema), catalog.stockEntry);
  router.post('/inventario/productos/:productId/ajustes', requireRoles('ADMIN'),
    validateParams(productParamsSchema), validateBody(stockAdjustmentSchema), catalog.stockAdjustment);
  router.get('/inventario/productos/:productId/kardex',
    validateParams(productParamsSchema), catalog.listKardex);
  router.get('/mesas/estado', sessions.listTables);
  router.get('/caja/turno-actual', cash.current);
  router.post('/caja/turnos', validateBody(openShiftSchema), cash.open);
  router.get('/caja/turnos/:shiftId/reporte', validateParams(shiftParamsSchema), cash.report);
  router.post('/caja/turnos/:shiftId/movimientos', validateParams(shiftParamsSchema),
    validateBody(cashMovementSchema), cash.movement);
  router.post('/caja/turnos/:shiftId/cerrar', validateParams(shiftParamsSchema),
    validateBody(closeShiftSchema), cash.close);
  router.post('/mesas/:mesaId/sesiones', validateParams(tableSessionParamsSchema),
    validateBody(openSessionSchema), sessions.open);
  router.get('/sesiones/:sessionId', validateParams(sessionOperationParamsSchema), sessions.get);
  router.post('/sesiones/:sessionId/pausar',
    validateParams(sessionOperationParamsSchema), validateBody(reasonSchema), sessions.pause);
  router.post('/sesiones/:sessionId/reanudar',
    validateParams(sessionOperationParamsSchema), sessions.resume);
  router.post('/sesiones/:sessionId/extender', validateParams(sessionOperationParamsSchema),
    validateBody(extendSessionSchema), sessions.extend);
  router.post('/sesiones/:sessionId/cambiar-modalidad', validateParams(sessionOperationParamsSchema),
    validateBody(changeModalitySchema), sessions.changeModality);
  router.post('/sesiones/:sessionId/jugadores', validateParams(sessionOperationParamsSchema),
    validateBody(addPlayerSchema), sessions.addPlayer);
  router.delete('/sesiones/:sessionId/jugadores/:playerId',
    validateParams(playerParamsSchema), sessions.removePlayer);
  router.post('/sesiones/:sessionId/detener', validateParams(sessionOperationParamsSchema), sessions.stop);
  router.post('/sesiones/:sessionId/cerrar-sin-saldo', validateParams(sessionOperationParamsSchema),
    validateBody(closeZeroBalanceSchema), sessions.closeWithoutBalance);
  router.post('/sesiones/:sessionId/cancelar', validateParams(sessionOperationParamsSchema),
    validateBody(reasonSchema), sessions.cancel);
  router.get('/sesiones/:sessionId/cuenta', validateParams(sessionParamsSchema), accounts.get);
  router.patch('/sesiones/:sessionId/cuenta/tiempo', validateParams(sessionParamsSchema),
    validateBody(timeChargeAdjustmentSchema), accounts.adjustTime);
  router.post('/sesiones/:sessionId/consumos', validateParams(sessionParamsSchema),
    validateBody(consumptionSchema), consumptions.post);
  router.post('/sesiones/:sessionId/consumos/:consumptionId/anular',
    validateParams(consumptionParamsSchema), validateBody(cancelConsumptionSchema), consumptions.cancel);
  router.post('/sesiones/:sessionId/pagos/transferencia', validateParams(sessionParamsSchema),
    upload.single('comprobante'), payments.transfer);
  router.post('/sesiones/:sessionId/pagos', validateParams(sessionParamsSchema),
    upload.array('comprobantes', 8), payments.checkout);
  router.get('/pagos/:paymentId/comprobante', validateParams(paymentParamsSchema), payments.receipt);
  router.get('/pagos/metodos/:paymentId/comprobante', validateParams(paymentParamsSchema), payments.methodReceipt);
  return router;
}
