import { Request, Response, NextFunction } from 'express';
import { StaffPermission } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import { ApiResponse } from '../utils/api-response';

export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  let token: string | undefined;

  // 1. Try reading token from HTTP-only cookie
  if (req.cookies && req.cookies.accessToken) {
    token = req.cookies.accessToken;
  }
  // 2. Fall back to Authorization header (Bearer token)
  else if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    ApiResponse.error(
      res,
      'Authentication required: missing access token',
      401
    );
    return;
  }

  let payload;
  try {
    payload = TokenUtil.verifyAccessToken(token);
  } catch (error) {
    const message =
      (error as Error).name === 'TokenExpiredError'
        ? 'Authentication failed: access token has expired'
        : 'Authentication failed: invalid access token';
    ApiResponse.error(res, message, 401);
    return;
  }

  // 3. Verify user's current database state (prevent stale or revoked accounts)
  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { hotelUser: true },
    });

    if (!user) {
      ApiResponse.error(
        res,
        'Authentication failed: user account not found',
        401
      );
      return;
    }

    if (user.deletedAt !== null) {
      ApiResponse.error(
        res,
        'Authentication failed: account has been deactivated',
        401
      );
      return;
    }

    if (!user.isActive) {
      ApiResponse.error(
        res,
        'Authentication failed: account is currently disabled',
        401
      );
      return;
    }

    // 4. Extract assigned staff permissions if user has a HotelUser record
    let permissions: StaffPermission[] = [];
    if (user.hotelUser?.permissions && Array.isArray(user.hotelUser.permissions)) {
      permissions = user.hotelUser.permissions as unknown as StaffPermission[];
    }

    // 5. Populate trusted request.user context
    req.user = {
      id: user.id,
      uuid: user.uuid,
      email: user.email,
      role: user.role,
      hotelId: user.hotelUser?.hotelId,
      permissions,
    };

    next();
  } catch (dbError) {
    console.error('Authentication database verification error:', dbError);
    ApiResponse.error(res, 'Internal server error during authentication', 500);
  }
};

/**
 * Optional authentication middleware for public endpoints where an authenticated
 * user context is advantageous if present, but unauthenticated requests are permitted.
 */
export const optionalAuthenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  let token: string | undefined;

  if (req.cookies && req.cookies.accessToken) {
    token = req.cookies.accessToken;
  } else if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return next();
  }

  try {
    const payload = TokenUtil.verifyAccessToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { hotelUser: true },
    });

    if (user && user.isActive && user.deletedAt === null) {
      let permissions: StaffPermission[] = [];
      if (user.hotelUser?.permissions && Array.isArray(user.hotelUser.permissions)) {
        permissions = user.hotelUser.permissions as unknown as StaffPermission[];
      }
      req.user = {
        id: user.id,
        uuid: user.uuid,
        email: user.email,
        role: user.role,
        hotelId: user.hotelUser?.hotelId,
        permissions,
      };
    }
  } catch {
    // If token verification fails, simply continue unauthenticated for public requests
  }

  next();
};
