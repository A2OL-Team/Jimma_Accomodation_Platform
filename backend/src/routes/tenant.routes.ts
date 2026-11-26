import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { AdminController } from '../controllers/tenant-user.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/role.middleware';

export const adminRouter = Router();

// Admin: Provision hotel managers (SUPER_ADMIN only)
adminRouter.post(
  '/users/manager',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.createHotelManager
);

// Admin: Platform-wide user & manager management (SUPER_ADMIN only)
adminRouter.get(
  '/users',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.listUsers
);

adminRouter.get(
  '/users/:userId',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.getUserById
);

adminRouter.patch(
  '/users/manager/:userId',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.updateHotelManager
);

adminRouter.patch(
  '/users/:userId/status',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.setUserActive
);
