import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { UserRole, StaffPermission, User, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { TokenUtil } from '../utils/token.util';
import {
  LoginInput,
  RegisterGuestInput,
  CreateManagerInput,
  CreateStaffInput,
} from '../validations/auth.validation';

export interface SafeUserProfile {
  id: number;
  uuid: string;
  email: string | null;
  role: UserRole;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  locale: string;
  notificationLocale: string;
  smsNotificationsEnabled: boolean;
  smsConsentAt: Date | null;
  hotelId?: number;
  permissions?: StaffPermission[];
  createdAt: Date;
}

export class AuthService {
  private static sanitizeUser(
    user: User & { hotelUser?: { hotelId: number; permissions: unknown } | null }
  ): SafeUserProfile {
    let permissions: StaffPermission[] = [];
    if (user.hotelUser?.permissions && Array.isArray(user.hotelUser.permissions)) {
      permissions = user.hotelUser.permissions as unknown as StaffPermission[];
    }

    return {
      id: user.id,
      uuid: user.uuid,
      email: user.email,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      locale: user.locale,
      notificationLocale: user.notificationLocale,
      smsNotificationsEnabled: user.smsNotificationsEnabled,
      smsConsentAt: user.smsConsentAt,
      hotelId: user.hotelUser?.hotelId,
      permissions,
      createdAt: user.createdAt,
    };
  }

  static async getSafeProfile(userId: number): Promise<SafeUserProfile | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { hotelUser: true },
    });
    if (!user || user.deletedAt !== null) return null;
    return this.sanitizeUser(user);
  }

  /**
   * Authenticates user credentials and issues access & refresh tokens.
   */
  static async login(input: LoginInput) {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      include: { hotelUser: true },
    });

    // Generic error to prevent user enumeration
    const invalidCredentialsError = new Error('Invalid email or password');
    (invalidCredentialsError as { statusCode?: number }).statusCode = 401;

    if (!user || !user.passwordHash) {
      throw invalidCredentialsError;
    }

    if (user.deletedAt !== null) {
      const deactError = new Error('Account has been deactivated');
      (deactError as { statusCode?: number }).statusCode = 401;
      throw deactError;
    }

    if (!user.isActive) {
      const disabledError = new Error('Account is currently disabled');
      (disabledError as { statusCode?: number }).statusCode = 401;
      throw disabledError;
    }

    const isMatch = await bcrypt.compare(input.password, user.passwordHash);
    if (!isMatch) {
      throw invalidCredentialsError;
    }

    const tokens = TokenUtil.generateTokens({
      userId: user.id,
      uuid: user.uuid,
      role: user.role,
    });

    const tokenHash = TokenUtil.hashToken(tokens.refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.refreshToken.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt,
      },
    });

    return {
      user: this.sanitizeUser(user),
      tokens,
    };
  }

  private static createHttpError(message: string, statusCode: number): Error {
    const err = new Error(message);
    (err as { statusCode?: number }).statusCode = statusCode;
    return err;
  }

  /**
   * Authenticates or registers a GUEST user using a verified Google ID token.
   * Privileged roles (SUPER_ADMIN, HOTEL_MANAGER, HOTEL_STAFF) are strictly blocked.
   */
  static async googleAuth(idToken: string) {
    const clientId = env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      throw this.createHttpError('Google Sign-In is not configured', 503);
    }

    const oauthClient = new OAuth2Client(clientId);
    let payload;
    try {
      const ticket = await oauthClient.verifyIdToken({
        idToken,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw this.createHttpError('Invalid or expired Google ID token', 401);
    }

    if (!payload || !payload.sub || !payload.email) {
      throw this.createHttpError('Invalid or expired Google ID token', 401);
    }

    const validIssuers = new Set(['accounts.google.com', 'https://accounts.google.com']);
    if (!payload.iss || !validIssuers.has(payload.iss)) {
      throw this.createHttpError('Invalid Google token issuer', 401);
    }

    if (payload.aud && payload.aud !== clientId) {
      throw this.createHttpError('Invalid Google token audience', 401);
    }

    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
      throw this.createHttpError('Google ID token has expired', 401);
    }

    if (payload.email_verified !== true) {
      throw this.createHttpError('Google account email is not verified', 401);
    }

    const googleId = payload.sub;
    const email = payload.email.trim().toLowerCase();
    const givenName = payload.given_name?.trim() || null;
    const familyName = payload.family_name?.trim() || null;

    type UserWithHotel = Prisma.UserGetPayload<{ include: { hotelUser: true } }>;

    const validateAndLinkExistingUser = async (
      existing: UserWithHotel
    ): Promise<UserWithHotel> => {
      if (existing.deletedAt !== null) {
        throw this.createHttpError('Account has been deactivated', 401);
      }

      if (!existing.isActive) {
        throw this.createHttpError('Account is currently disabled', 401);
      }

      if (existing.role !== UserRole.GUEST) {
        throw this.createHttpError(
          'Google Sign-In is only available for guest accounts',
          403
        );
      }

      if (!existing.googleId) {
        throw this.createHttpError(
          'An account with this email already exists. Please sign in with your password and link your Google account explicitly.',
          409
        );
      }

      if (existing.googleId !== googleId) {
        throw this.createHttpError(
          'This email is already linked to another Google account',
          409
        );
      }

      const needsUpdate =
        !existing.emailVerifiedAt ||
        (!existing.firstName && givenName) ||
        (!existing.lastName && familyName);

      if (!needsUpdate) {
        return existing;
      }

      return prisma.user.update({
        where: { id: existing.id },
        data: {
          emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
          firstName: existing.firstName ?? givenName,
          lastName: existing.lastName ?? familyName,
        },
        include: { hotelUser: true },
      });
    };

    const foundUser =
      (await prisma.user.findUnique({
        where: { googleId },
        include: { hotelUser: true },
      })) ??
      (await prisma.user.findUnique({
        where: { email },
        include: { hotelUser: true },
      }));

    let user: UserWithHotel;

    if (foundUser) {
      user = await validateAndLinkExistingUser(foundUser);
    } else {
      try {
        user = await prisma.user.create({
          data: {
            email,
            googleId,
            passwordHash: null,
            firstName: givenName,
            lastName: familyName,
            role: UserRole.GUEST,
            isActive: true,
            emailVerifiedAt: new Date(),
          },
          include: { hotelUser: true },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          const racedUser =
            (await prisma.user.findUnique({
              where: { googleId },
              include: { hotelUser: true },
            })) ??
            (await prisma.user.findUnique({
              where: { email },
              include: { hotelUser: true },
            }));

          if (!racedUser) {
            throw err;
          }
          user = await validateAndLinkExistingUser(racedUser);
        } else {
          throw err;
        }
      }
    }

    const tokens = TokenUtil.generateTokens({
      userId: user.id,
      uuid: user.uuid,
      role: user.role,
    });

    const tokenHash = TokenUtil.hashToken(tokens.refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.refreshToken.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt,
      },
    });

    return {
      user: this.sanitizeUser(user),
      tokens,
    };
  }

  /**
   * Database-backed refresh token verification with atomic rotation.
   * Invalidates old token and issues replacement in a single atomic transaction.
   */
  static async refresh(refreshToken: string) {
    if (!refreshToken || typeof refreshToken !== 'string') {
      const err = new Error('Refresh token is required');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    const tokenHash = TokenUtil.hashToken(refreshToken);
    const now = new Date();

    const rotation = await prisma.$transaction(async (tx) => {
      const tokenRecord = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: { include: { hotelUser: true } } },
      });

      if (!tokenRecord) {
        const err = new Error('Invalid or expired refresh token');
        (err as { statusCode?: number }).statusCode = 401;
        throw err;
      }

      if (tokenRecord.revokedAt !== null) {
        const err = new Error('Refresh token has been revoked');
        (err as { statusCode?: number }).statusCode = 401;
        throw err;
      }

      if (tokenRecord.expiresAt <= now) {
        const err = new Error('Refresh token has expired');
        (err as { statusCode?: number }).statusCode = 401;
        throw err;
      }

      if (
        !tokenRecord.user ||
        tokenRecord.user.deletedAt !== null ||
        !tokenRecord.user.isActive
      ) {
        const err = new Error('User session is no longer active');
        (err as { statusCode?: number }).statusCode = 401;
        throw err;
      }

      // Conditionally revoke the existing token using updateMany (must affect exactly 1 row)
      const updated = await tx.refreshToken.updateMany({
        where: {
          id: tokenRecord.id,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          revokedAt: now,
          lastUsedAt: now,
        },
      });

      if (updated.count !== 1) {
        const err = new Error('Invalid or expired refresh token');
        (err as { statusCode?: number }).statusCode = 401;
        throw err;
      }

      const newRawRefreshToken = TokenUtil.generateOpaqueRefreshToken();
      const newTokenHash = TokenUtil.hashToken(newRawRefreshToken);
      const newExpiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

      await tx.refreshToken.create({
        data: {
          tokenHash: newTokenHash,
          userId: tokenRecord.userId,
          expiresAt: newExpiresAt,
        },
      });

      return {
        user: tokenRecord.user,
        newRefreshToken: newRawRefreshToken,
      };
    });

    const accessToken = TokenUtil.generateAccessToken({
      userId: rotation.user.id,
      uuid: rotation.user.uuid,
      role: rotation.user.role,
    });

    return {
      user: this.sanitizeUser(rotation.user),
      tokens: {
        accessToken,
        refreshToken: rotation.newRefreshToken,
      },
    };
  }

  /**
   * Revokes the active refresh token on logout.
   */
  static async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken || typeof refreshToken !== 'string') {
      return;
    }

    const tokenHash = TokenUtil.hashToken(refreshToken);
    await prisma.refreshToken.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  /**
   * Public GUEST account self-registration.
   * GUEST users are never granted hotel tenant links or staff roles.
   */
  static async registerGuest(input: RegisterGuestInput) {
    const existing = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (existing) {
      const err = new Error('An account with this email address already exists');
      (err as { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    const user = await prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        role: UserRole.GUEST,
        isActive: true,
      },
    });

    const tokens = TokenUtil.generateTokens({
      userId: user.id,
      uuid: user.uuid,
      role: user.role,
    });

    const tokenHash = TokenUtil.hashToken(tokens.refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.refreshToken.create({
      data: {
        tokenHash,
        userId: user.id,
        expiresAt,
      },
    });

    return {
      user: this.sanitizeUser(user),
      tokens,
    };
  }

  /**
   * Provisions a HOTEL_MANAGER account and binds to an approved Hotel.
   * Only callable by SUPER_ADMIN.
   */
  static async createHotelManager(input: CreateManagerInput) {
    const hotel = await prisma.hotel.findUnique({
      where: { id: input.hotelId },
    });

    if (!hotel || hotel.deletedAt !== null) {
      const err = new Error('Target hotel not found or inactive');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    const existing = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (existing) {
      const err = new Error('An account with this email address already exists');
      (err as { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          role: UserRole.HOTEL_MANAGER,
          isActive: true,
        },
      });

      await tx.hotelUser.create({
        data: {
          userId: newUser.id,
          hotelId: input.hotelId,
          permissions: Prisma.DbNull, // Full manager permissions
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: newUser.id },
        include: { hotelUser: true },
      });
    });

    return this.sanitizeUser(user);
  }

  /**
   * Provisions a HOTEL_STAFF account with specific StaffPermission permissions.
   * Only callable by the HOTEL_MANAGER of the target hotel.
   */
  static async createHotelStaff(hotelId: number, input: CreateStaffInput) {
    const existing = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (existing) {
      const err = new Error('An account with this email address already exists');
      (err as { statusCode?: number }).statusCode = 409;
      throw err;
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          role: UserRole.HOTEL_STAFF,
          isActive: true,
        },
      });

      await tx.hotelUser.create({
        data: {
          userId: newUser.id,
          hotelId,
          permissions: input.permissions,
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: newUser.id },
        include: { hotelUser: true },
      });
    });

    return this.sanitizeUser(user);
  }
}
