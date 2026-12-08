import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from './config.js';
import { authenticate, csrfGuard, requirePasswordChanged } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import settingsRoutes from './routes/settings.js';
import auditRoutes from './routes/audit.js';
import uploadsRoutes from './routes/uploads.js';
import suppliersRoutes from './routes/suppliers.js';
import statsRoutes from './routes/stats.js';
import { HttpError } from './util/http.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy); // I wanted it to use it for Render/Railway so rate limits see real IPs

  app.use(helmet()); // CSP, HSTS, X-Content-Type-Options, frame-ancestors, referrer policy, ...
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || config.clientOrigins.includes(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-Requested-With'],
    }),
  );
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  
  const api = express.Router();
  api.use(
    rateLimit({
      windowMs: 15 * 60_000,
      limit: config.limits.apiPer15Min,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests' },
    }),
  );
  api.get('/health', (_req, res) => {
    const up = mongoose.connection.readyState === 1;
    res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'db_unavailable' });
  });
  api.use(csrfGuard);
  api.use('/auth', authRoutes);

  // Everything below requires a valid session and a non-temporary password.
  api.use(authenticate, requirePasswordChanged);
  api.use('/users', usersRoutes);
  api.use('/settings', settingsRoutes);
  api.use('/audit', auditRoutes);
  api.use('/uploads', uploadsRoutes);
  api.use('/stats', statsRoutes);
  api.use('/', suppliersRoutes);
  api.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
  app.use('/api', api);

  // Optional: serve the built React app from the same origin (single-container deployment).
  if (config.clientDist && fs.existsSync(path.join(config.clientDist, 'index.html'))) {
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.resolve(config.clientDist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
    }
    if (err?.name === 'MulterError') {
      return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : 'Invalid upload' });
    }
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
    console.error(err); // details stay in the server log, never in the response
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
