import { Router } from 'express';
import multer from 'multer';
import { createAccountController } from '../controllers/cuentas.js';
import { createConsumptionController } from '../controllers/consumos.js';
import { createPaymentController } from '../controllers/pagos.js';
import { createConfigurationController } from '../controllers/configuracion.js';
import { AppError } from '../errors.js';
import { authenticate, requireRoles } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import {
  consumptionSchema, paymentParamsSchema, sessionParamsSchema,
} from '../validators/pagos.js';
import {
  createTableSchema, establishmentConfigurationSchema, tableParamsSchema, updateTableSchema,
} from '../validators/configuracion.js';

export function createApiRouter(dependencies) {
  const router = Router();
  const accounts = createAccountController(dependencies);
  const consumptions = createConsumptionController(dependencies);
  const payments = createPaymentController(dependencies);
  const configuration = createConfigurationController(dependencies);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: dependencies.maxReceiptBytes, files: 1, fields: 2, fieldSize: 128 * 1024 },
    fileFilter: (_req, file, callback) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        return callback(new AppError(415, 'TIPO_IMAGEN_INVALIDO', 'Use una imagen JPEG, PNG o WebP.'));
      }
      return callback(null, true);
    },
  });

  router.use(authenticate(dependencies.pool, dependencies.jwt));
  router.use(requireRoles('ADMIN', 'CAJERO'));
  router.get('/configuracion/establecimiento', configuration.getEstablishment);
  router.patch('/configuracion/establecimiento', requireRoles('ADMIN'),
    validateBody(establishmentConfigurationSchema), configuration.patchEstablishment);
  router.get('/configuracion/mesas', configuration.listTables);
  router.post('/configuracion/mesas', requireRoles('ADMIN'),
    validateBody(createTableSchema), configuration.createTable);
  router.patch('/configuracion/mesas/:mesaId', requireRoles('ADMIN'),
    validateParams(tableParamsSchema), validateBody(updateTableSchema), configuration.updateTable);
  router.get('/sesiones/:sessionId/cuenta', validateParams(sessionParamsSchema), accounts.get);
  router.post('/sesiones/:sessionId/consumos', validateParams(sessionParamsSchema),
    validateBody(consumptionSchema), consumptions.post);
  router.post('/sesiones/:sessionId/pagos/transferencia', validateParams(sessionParamsSchema),
    upload.single('comprobante'), payments.transfer);
  router.get('/pagos/:paymentId/comprobante', validateParams(paymentParamsSchema), payments.receipt);
  return router;
}
