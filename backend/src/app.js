import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/errors.js';
import { createApiRouter } from './routes/index.js';

export function createApp(dependencies) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: dependencies.origin, credentials: false }));
  app.use(express.json({ limit: '128kb' }));
  if (dependencies.rateLimit !== false) {
    app.use('/api', rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-8', legacyHeaders: false }));
  }
  app.get('/salud', async (_req, res) => {
    await dependencies.pool.query('SELECT 1');
    res.json({ estado: 'ok' });
  });
  app.use('/api', createApiRouter(dependencies));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
