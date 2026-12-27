import 'dotenv/config';
import express, { raw } from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';

import authRoutes from './routes/auth.js';
import serviceRoutes from './routes/services.js';
import availabilityRoutes from './routes/availability.js';
import bookingRoutes from './routes/bookings.js';
import manageRoutes from './routes/manage.js';
import billingRoutes, { handleWebhook } from './routes/billing.js';

function getAllowedOrigins() {
  const configured = process.env.CORS_ORIGINS || process.env.CLIENT_URL;
  if (configured) {
    return configured
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean);
  }
  return ['http://localhost:5173', 'http://127.0.0.1:5173'];
}

function getTrustProxySetting() {
  const value = process.env.TRUST_PROXY;
  if (!value || value === 'false' || value === '0') return false;
  if (/^\d+$/.test(value)) return parseInt(value, 10);
  if (value.includes(',')) return value.split(',').map((v) => v.trim()).filter(Boolean);
  return value;
}

export function createApp() {
  const app = express();
  const allowedOrigins = getAllowedOrigins();
  const trustProxy = getTrustProxySetting();
  if (trustProxy !== false) {
    app.set('trust proxy', trustProxy);
  }

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / non-browser requests with no Origin header
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.post('/api/billing/webhook', raw({ type: 'application/json' }), handleWebhook);

  app.use(express.json());

  const authLimiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000), 10),
    limit: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '20', 10),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again later.' },
  });

  const publicBookingLimiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000), 10),
    limit: parseInt(process.env.PUBLIC_BOOKING_RATE_LIMIT_MAX || '30', 10),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many booking requests. Please try again later.' },
  });

  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/signup', authLimiter);
  app.use('/api/auth', authRoutes);

  app.use('/api/services', serviceRoutes);
  app.use('/api/availability', availabilityRoutes);

  app.use('/api/bookings/public', publicBookingLimiter);
  app.use('/api/bookings/manage', publicBookingLimiter);
  app.use('/api/bookings/manage/:token', manageRoutes);
  app.use('/api/bookings', bookingRoutes);

  app.use('/api/billing', billingRoutes);

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  // Global error handler: never leak internal error messages/stack traces
  app.use((err, req, res, _next) => {
    console.error('Unhandled server error:', err);
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

export default createApp;
