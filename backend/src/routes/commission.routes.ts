import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { CommissionController } from '../controllers/commission.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/role.middleware';
import { requireHotelTenant } from '../middlewares/tenant.middleware';

export const hotelCommissionRouter = Router();

// GET /api/hotels/:hotelId/commissions
hotelCommissionRouter.get(
  '/:hotelId/commissions',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  CommissionController.listHotelCommissions
);

// GET /api/hotels/:hotelId/commissions/:feeId
hotelCommissionRouter.get(
  '/:hotelId/commissions/:feeId',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  CommissionController.getHotelCommissionById
);

export const adminCommissionRouter = Router();

// GET /api/admin/commissions
adminCommissionRouter.get(
  '/',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  CommissionController.listAdminCommissions
);

// GET /api/admin/commissions/balances
adminCommissionRouter.get(
  '/balances',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  CommissionController.getAdminHotelBalances
);

// GET /api/admin/commissions/settlements
adminCommissionRouter.get(
  '/settlements',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  CommissionController.listSettlementHistory
);

// POST /api/admin/commissions/hotels/:hotelId/settle
adminCommissionRouter.post(
  '/hotels/:hotelId/settle',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  CommissionController.settleHotelCommissions
);

// PATCH /api/admin/commissions/:feeId/waive
adminCommissionRouter.patch(
  '/:feeId/waive',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  CommissionController.waiveCommission
);
