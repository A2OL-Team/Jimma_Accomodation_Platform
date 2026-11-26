import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { ReportingController } from '../controllers/reporting.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/role.middleware';
import { requireHotelTenant } from '../middlewares/tenant.middleware';

export const adminReportingRouter = Router();

adminReportingRouter.get(
  '/dashboard',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  ReportingController.getAdminDashboard
);

adminReportingRouter.get(
  '/reports/reservations',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  ReportingController.getAdminReservationReport
);

adminReportingRouter.get(
  '/reports/payments',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  ReportingController.getAdminPaymentReport
);

adminReportingRouter.get(
  '/audit-logs',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  ReportingController.listAdminAuditLogs
);

adminReportingRouter.get(
  '/audit-logs/:id',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  ReportingController.getAdminAuditLogById
);

export const hotelReportingRouter = Router();

hotelReportingRouter.get(
  '/:hotelId/dashboard',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  ReportingController.getHotelDashboard
);

hotelReportingRouter.get(
  '/:hotelId/reports/reservations',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  ReportingController.getHotelReservationReport
);

hotelReportingRouter.get(
  '/:hotelId/reports/payments',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  ReportingController.getHotelPaymentReport
);

hotelReportingRouter.get(
  '/:hotelId/audit-logs',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  ReportingController.listHotelAuditLogs
);

hotelReportingRouter.get(
  '/:hotelId/audit-logs/:id',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  ReportingController.getHotelAuditLogById
);
