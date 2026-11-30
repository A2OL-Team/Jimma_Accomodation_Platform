import express, { Express } from 'express';
import path from 'path';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import apiRoutes from './routes';
import { notFoundHandler } from './middlewares/not-found.middleware';
import { errorHandler } from './middlewares/error.middleware';

export const createApp = (): Express => {
  const app = express();

  // Configure reverse-proxy trust explicitly (0 = disabled for direct/local dev; 1 = single trusted proxy hop)
  app.set('trust proxy', env.TRUST_PROXY);

  // 1. Security Headers
  app.use(helmet());

  // 2. CORS Configuration
  const allowedOrigins = [env.FRONTEND_URL];
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin) || env.NODE_ENV === 'development') {
          return callback(null, true);
        }
        return callback(new Error('Blocked by CORS policy'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    })
  );

  // 3. Body & Cookie Parsing (capture rawBody for webhook HMAC-SHA256 verification)
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(cookieParser());

  // Protect private payment receipts from unrestricted static exposure
  app.use('/uploads/receipts', (_req, res) => {
    res.status(403).json({
      success: false,
      message: 'Access denied: receipt files are private and require authorization',
    });
  });

  // Static files for public uploaded images (hotel and room photos)
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

  // 4. Rate Limiting (disabled in test)
  if (env.NODE_ENV !== 'test') {
    // Dedicated generous rate limit for inbound provider webhooks so legitimate bursts & retries are not blocked
    const webhookLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 1000,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: {
        success: false,
        message: 'Too many webhook requests, please retry later.',
        timestamp: new Date().toISOString(),
      },
    });
    app.use('/api/notifications/webhooks', webhookLimiter);

    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 200,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: (req) => req.originalUrl.startsWith('/api/notifications/webhooks/'),
      message: {
        success: false,
        message: 'Too many requests from this IP, please try again later.',
        timestamp: new Date().toISOString(),
      },
    });
    app.use('/api', limiter);
  }

  // 5. API Routes Registration
  app.use('/api', apiRoutes);

  // 6. 404 Not Found Handler
  app.use(notFoundHandler);

  // 7. Centralized Error Handler
  app.use(errorHandler);

  return app;
};

export const app = createApp();
export default app;
