import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { createRateLimiter } from '../middlewares/rate-limit.middleware';

const router = Router();

// Dedicated rate limiters for public authentication endpoints
const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10, // max 10 login attempts per IP
  message: 'Too many login attempts. Please try again after 15 minutes.',
});

const registerRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 10, // max 10 registrations per IP per hour
  message: 'Too many registration attempts. Please try again after 1 hour.',
});

const refreshRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 30, // max 30 token refresh requests per IP
  message: 'Too many token refresh attempts. Please try again after 15 minutes.',
});

// Public authentication endpoints
router.post('/login', loginRateLimiter, AuthController.login);
router.post('/google', loginRateLimiter, AuthController.googleAuth);
router.post('/refresh', refreshRateLimiter, AuthController.refresh);
router.post('/logout', AuthController.logout);
router.post('/register', registerRateLimiter, AuthController.register);

// Protected authenticated user endpoints
router.get('/me', authenticate, AuthController.getMe);
router.patch('/me', authenticate, AuthController.updateMe);
router.patch('/password', authenticate, AuthController.changePassword);

export default router;
