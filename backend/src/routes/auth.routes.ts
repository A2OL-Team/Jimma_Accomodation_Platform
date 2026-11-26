import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AuthController } from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { env } from '../config/env';

const router = Router();

// Stricter rate limiter specifically for login attempts
const loginRateLimiter =
  env.NODE_ENV === 'test'
    ? (_req: any, _res: any, next: any) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutes
        limit: 10, // max 10 failed/successful logins per IP
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many login attempts. Please try again after 15 minutes.',
          timestamp: new Date().toISOString(),
        },
      });

// Public authentication endpoints
router.post('/login', loginRateLimiter, AuthController.login);
router.post('/refresh', AuthController.refresh);
router.post('/logout', AuthController.logout);
router.post('/register', AuthController.register);

// Protected authenticated user endpoints
router.get('/me', authenticate, AuthController.getMe);
router.patch('/me', authenticate, AuthController.updateMe);
router.patch('/password', authenticate, AuthController.changePassword);

export default router;
