import { Request, Response, NextFunction } from 'express';
import { UserRole, StaffPermission } from '@prisma/client';
import { ApiResponse } from '../utils/api-response';

/**
 * Middleware to restrict access based on UserRole.
 */
export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      ApiResponse.error(res, 'Authentication required', 401);
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      ApiResponse.error(
        res,
        'Access denied: insufficient role privileges',
        403
      );
      return;
    }

    next();
  };
};

/**
 * Middleware to restrict access based on hotel StaffPermission.
 * 
 * Rules:
 * - SUPER_ADMIN: platform-wide access (bypasses staff permission check).
 * - HOTEL_MANAGER: full access to all operations within their hotel.
 * - HOTEL_STAFF: strictly validated against assigned permissions.
 *   - VIEW_PAYMENTS grants read-only viewing of payments.
 *   - MANAGE_PAYMENTS is strictly required to verify or reject payments.
 * - GUEST: denied.
 */
export const requirePermission = (...requiredPermissions: StaffPermission[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      ApiResponse.error(res, 'Authentication required', 401);
      return;
    }

    // 1. Super Admin and Hotel Managers possess unrestricted operational privileges
    if (
      req.user.role === UserRole.SUPER_ADMIN ||
      req.user.role === UserRole.HOTEL_MANAGER
    ) {
      next();
      return;
    }

    // 2. Reject GUEST users from staff operations
    if (req.user.role !== UserRole.HOTEL_STAFF) {
      ApiResponse.error(
        res,
        'Access denied: only hotel managers or staff can perform this action',
        403
      );
      return;
    }

    // 3. For HOTEL_STAFF, verify all required permissions are present
    const userPermissions = req.user.permissions || [];

    const hasAllRequired = requiredPermissions.every((perm) =>
      userPermissions.includes(perm)
    );

    if (!hasAllRequired) {
      ApiResponse.error(
        res,
        `Access denied: missing required staff permission(s): ${requiredPermissions.join(
          ', '
        )}`,
        403
      );
      return;
    }

    next();
  };
};
