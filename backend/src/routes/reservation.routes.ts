import { Router, Request, Response, NextFunction } from 'express';
import { UserRole, StaffPermission, ReservationStatus } from '@prisma/client';
import { ReservationController } from '../controllers/reservation.controller';
import { authenticate, optionalAuthenticate } from '../middlewares/auth.middleware';
import { requireRole, requirePermission } from '../middlewares/role.middleware';
import { requireHotelTenant } from '../middlewares/tenant.middleware';
import { createRateLimiter } from '../middlewares/rate-limit.middleware';
import { ApiResponse } from '../utils/api-response';

const lookupRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: 'Too many reservation lookup attempts. Please try again after 15 minutes.',
});

const cancelRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  message: 'Too many reservation cancellation attempts. Please try again after 15 minutes.',
});

export const availabilityRouter = Router();

// GET /api/availability - Public availability search
availabilityRouter.get('/', ReservationController.searchAvailability);

export const reservationPublicRouter = Router();

// POST /api/reservations - Public online reservation creation
reservationPublicRouter.post(
  '/',
  optionalAuthenticate,
  ReservationController.createOnlineReservation
);

// GET /api/reservations/lookup - Public reservation lookup
reservationPublicRouter.get('/lookup', lookupRateLimiter, ReservationController.lookupReservation);

// GET /api/reservations/my - Authenticated guest reservation history
reservationPublicRouter.get('/my', authenticate, ReservationController.listMyReservations);

// GET /api/reservations/my/:id - Authenticated guest single reservation
reservationPublicRouter.get('/my/:id', authenticate, ReservationController.getMyReservationById);

// POST /api/reservations/:bookingRef/cancel - Guest cancellation (authenticated owner or verified contact)
reservationPublicRouter.post(
  '/:bookingRef/cancel',
  cancelRateLimiter,
  optionalAuthenticate,
  ReservationController.cancelGuestReservation
);

export const hotelReservationRouter = Router();

// POST /api/hotels/:hotelId/reservations/manual - Staff manual booking
hotelReservationRouter.post(
  '/:hotelId/reservations/manual',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.RECORD_RESERVATION),
  ReservationController.createManualReservation
);

// GET /api/hotels/:hotelId/reservations - Staff reservation list
hotelReservationRouter.get(
  '/:hotelId/reservations',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.VIEW_RESERVATIONS),
  ReservationController.listHotelReservations
);

// GET /api/hotels/:hotelId/reservations/:id - Staff single reservation
hotelReservationRouter.get(
  '/:hotelId/reservations/:id',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.VIEW_RESERVATIONS),
  ReservationController.getHotelReservationById
);

// Middleware to check transition permissions
const checkStatusPermission = (req: Request, res: Response, next: NextFunction): void => {
  if (!req.user) {
    ApiResponse.error(res, 'Authentication required', 401);
    return;
  }

  // Super Admin and Hotel Manager have unrestricted operational rights
  if (req.user.role === UserRole.SUPER_ADMIN || req.user.role === UserRole.HOTEL_MANAGER) {
    next();
    return;
  }

  if (req.user.role !== UserRole.HOTEL_STAFF) {
    ApiResponse.error(res, 'Access denied', 403);
    return;
  }

  const targetStatus = req.body?.status as ReservationStatus;
  const permissions = req.user.permissions || [];

  if (
    targetStatus === ReservationStatus.CHECKED_IN ||
    targetStatus === ReservationStatus.CHECKED_OUT
  ) {
    if (!permissions.includes(StaffPermission.MANAGE_CHECKIN)) {
      ApiResponse.error(
        res,
        'Access denied: MANAGE_CHECKIN permission required for check-in/out transitions',
        403
      );
      return;
    }
  } else {
    if (
      !permissions.includes(StaffPermission.RECORD_RESERVATION) &&
      !permissions.includes(StaffPermission.VIEW_RESERVATIONS)
    ) {
      ApiResponse.error(
        res,
        'Access denied: insufficient permission to update reservation status',
        403
      );
      return;
    }
  }

  next();
};

// PATCH /api/hotels/:hotelId/reservations/:id/status - Staff status transition
hotelReservationRouter.patch(
  '/:hotelId/reservations/:id/status',
  authenticate,
  requireHotelTenant,
  checkStatusPermission,
  ReservationController.updateReservationStatus
);

export const adminReservationRouter = Router();

// GET /api/admin/reservations - Super Admin platform-wide list
adminReservationRouter.get(
  '/',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  ReservationController.listAdminReservations
);

// POST /api/admin/reservations/sweep-expired - Super Admin hold sweeper
adminReservationRouter.post(
  '/sweep-expired',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  ReservationController.sweepExpiredReservations
);
