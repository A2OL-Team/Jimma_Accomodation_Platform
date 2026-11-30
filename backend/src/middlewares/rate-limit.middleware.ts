import { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

export interface RouteRateLimitOptions {
  windowMs: number;
  limit: number;
  message: string;
}

/**
 * Creates a route-specific rate limiter that enforces limits in development/production
 * and passes through in automated tests (NODE_ENV=test).
 */
export function createRateLimiter(options: RouteRateLimitOptions) {
  const limiter = rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: options.message,
      timestamp: new Date().toISOString(),
    },
  });

  return (req: Request, res: Response, next: NextFunction): void => {
    if (env.NODE_ENV === 'test') {
      next();
      return;
    }
    limiter(req, res, next);
  };
}
