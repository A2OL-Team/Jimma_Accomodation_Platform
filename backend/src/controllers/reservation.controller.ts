import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../utils/api-response';
import { parsePositiveIntId } from '../utils/params.util';
import { ReservationService } from '../services/reservation.service';
import {
  availabilityQuerySchema,
  createOnlineReservationSchema,
  createManualReservationSchema,
  updateReservationStatusSchema,
  lookupReservationSchema,
  listReservationsQuerySchema,
  listGuestReservationsQuerySchema,
  cancelGuestReservationSchema,
} from '../validations/reservation.validation';

export class ReservationController {
  /**
   * GET /api/availability
   * Public availability search
   */
  static async searchAvailability(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = availabilityQuerySchema.parse(req.query);
      const results = await ReservationService.searchAvailability(validated);
      return ApiResponse.success(res, results, 'Available inventory retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/reservations
   * Public online reservation creation
   */
  static async createOnlineReservation(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = createOnlineReservationSchema.parse(req.body);
      const guestUserId = req.user?.id;
      const reservation = await ReservationService.createOnlineReservation(
        validated,
        guestUserId,
        req.ip,
        req.get('user-agent')
      );
      return ApiResponse.success(res, reservation, 'Reservation created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/reservations/lookup
   * Public secure reservation lookup by bookingRef and contact
   */
  static async lookupReservation(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = lookupReservationSchema.parse(req.query);
      const reservation = await ReservationService.lookupReservation(
        validated.bookingRef,
        validated.contact
      );
      return ApiResponse.success(res, reservation, 'Reservation retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/reservations/my
   * Authenticated guest's reservation history
   */
  static async listMyReservations(req: Request, res: Response, next: NextFunction) {
    try {
      const query = listGuestReservationsQuerySchema.parse(req.query);
      const result = await ReservationService.listGuestReservations(req.user!.id, query);
      return ApiResponse.success(res, result, 'Guest reservations retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/reservations/my/:id
   * Authenticated guest's single reservation details
   */
  static async getMyReservationById(req: Request, res: Response, next: NextFunction) {
    try {
      const reservationId = parsePositiveIntId(req.params.id, 'reservationId');
      const reservation = await ReservationService.getGuestReservationById(
        req.user!.id,
        reservationId
      );
      return ApiResponse.success(res, reservation, 'Reservation retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/reservations/:bookingRef/cancel
   * Guest reservation cancellation (authenticated owner or contact-verified)
   */
  static async cancelGuestReservation(req: Request, res: Response, next: NextFunction) {
    try {
      const rawRef = Array.isArray(req.params.bookingRef)
        ? req.params.bookingRef[0]
        : req.params.bookingRef;
      const validated = cancelGuestReservationSchema.parse(req.body);
      const result = await ReservationService.cancelGuestReservation(
        rawRef,
        validated,
        req.user?.id,
        req.ip,
        req.get('user-agent')
      );
      return ApiResponse.success(res, result, 'Reservation cancelled successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/hotels/:hotelId/reservations/manual
   * Staff manual booking (WALK_IN or PHONE)
   */
  static async createManualReservation(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const staffUserId = req.user!.id;
      const validated = createManualReservationSchema.parse(req.body);

      const reservation = await ReservationService.createManualReservation(
        hotelId,
        staffUserId,
        validated,
        req.ip,
        req.get('user-agent')
      );
      return ApiResponse.success(res, reservation, 'Manual reservation created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/hotels/:hotelId/reservations
   * Staff reservation list (tenant-scoped)
   */
  static async listHotelReservations(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const validated = listReservationsQuerySchema.parse(req.query);
      const result = await ReservationService.listHotelReservations(hotelId, validated);
      return ApiResponse.success(res, result, 'Hotel reservations retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/hotels/:hotelId/reservations/:id
   * Staff single reservation lookup (tenant-scoped)
   */
  static async getHotelReservationById(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const reservationId = parsePositiveIntId(req.params.id, 'reservationId');
      const reservation = await ReservationService.getHotelReservationById(hotelId, reservationId);
      return ApiResponse.success(res, reservation, 'Reservation retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /api/hotels/:hotelId/reservations/:id/status
   * Staff status transition
   */
  static async updateReservationStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const reservationId = parsePositiveIntId(req.params.id, 'reservationId');
      const staffUserId = req.user!.id;
      const validated = updateReservationStatusSchema.parse(req.body);

      const updated = await ReservationService.updateReservationStatus(
        hotelId,
        reservationId,
        staffUserId,
        validated,
        req.ip,
        req.get('user-agent')
      );
      return ApiResponse.success(res, updated, 'Reservation status updated successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/admin/reservations
   * Super Admin platform-wide listing
   */
  static async listAdminReservations(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = listReservationsQuerySchema.parse(req.query);
      const hotelId = req.query.hotelId ? parseInt(req.query.hotelId as string, 10) : undefined;
      const result = await ReservationService.listAdminReservations({ ...validated, hotelId });
      return ApiResponse.success(res, result, 'Platform reservations retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/admin/reservations/sweep-expired
   * Super Admin manual hold expiry sweep
   */
  static async sweepExpiredReservations(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await ReservationService.sweepExpiredReservations(req.ip, req.get('user-agent'));
      return ApiResponse.success(res, result, 'Expired reservations swept successfully');
    } catch (error) {
      next(error);
    }
  }
}
