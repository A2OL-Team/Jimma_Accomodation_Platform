import { Request, Response, NextFunction } from 'express';
import { UserRole } from '@prisma/client';
import { ApiResponse } from '../utils/api-response';

/**
 * Middleware to enforce hotel tenant data isolation.
 * 
 * Invariants:
 * 1. SUPER_ADMIN has platform-wide access.
 * 2. GUEST users are rejected from hotel tenant operations.
 * 3. HOTEL_MANAGER and HOTEL_STAFF must be linked to a valid hotel via HotelUser.
 * 4. Never trusts hotelId from request body or query parameter. The authenticated
 *    hotelId from req.user.hotelId is the sole source of truth.
 * 5. If route has a :hotelId parameter, it enforces that req.user.hotelId matches it (IDOR protection).
 */
export const requireHotelTenant = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user) {
    ApiResponse.error(res, 'Authentication required', 401);
    return;
  }

  // 1. SUPER_ADMIN platform-wide bypass
  if (req.user.role === UserRole.SUPER_ADMIN) {
    if (req.params.hotelId) {
      const rawParam = Array.isArray(req.params.hotelId)
        ? req.params.hotelId[0]
        : req.params.hotelId;
      if (!/^\d+$/.test(rawParam) || Number(rawParam) <= 0) {
        ApiResponse.error(res, 'Invalid hotelId: must be a positive integer', 400);
        return;
      }
      req.hotelId = Number(rawParam);
    }
    next();
    return;
  }

  // 2. Reject GUEST users
  if (req.user.role === UserRole.GUEST) {
    ApiResponse.error(
      res,
      'Access denied: guest accounts cannot access hotel tenant operations',
      403
    );
    return;
  }

  // 3. HOTEL_MANAGER and HOTEL_STAFF must have an assigned hotelId
  if (!req.user.hotelId) {
    ApiResponse.error(
      res,
      'Access denied: user is not assigned to any hotel property',
      403
    );
    return;
  }

  // 4. Insecure Direct Object Reference (IDOR) check against route param :hotelId
  if (req.params.hotelId) {
    const rawParam = Array.isArray(req.params.hotelId)
      ? req.params.hotelId[0]
      : req.params.hotelId;
    const routeHotelId = parseInt(rawParam, 10);
    if (isNaN(routeHotelId) || routeHotelId !== req.user.hotelId) {
      ApiResponse.error(
        res,
        'Access denied: cannot access another hotel property data',
        403
      );
      return;
    }
  }

  // 5. Securely bind trusted hotelId to request context
  req.hotelId = req.user.hotelId;
  next();
};
