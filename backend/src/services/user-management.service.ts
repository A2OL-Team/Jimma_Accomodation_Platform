import bcrypt from 'bcryptjs';
import { Prisma, StaffPermission, User, UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { AuditService } from './audit.service';
import {
  ChangePasswordInput,
  ListAdminUsersQueryInput,
  UpdateManagerInput,
  UpdateProfileInput,
  UpdateStaffInput,
} from '../validations/auth.validation';

export interface ManagedUserProfile {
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
  isActive: boolean;
  hotelId?: number;
  permissions: StaffPermission[];
  createdAt: Date;
}

type UserWithHotel = User & {
  hotelUser?: { hotelId: number; permissions: unknown } | null;
};

export class UserManagementService {
  private static toSafeUser(user: UserWithHotel): ManagedUserProfile {
    const permissions = Array.isArray(user.hotelUser?.permissions)
      ? (user.hotelUser.permissions as unknown as StaffPermission[])
      : [];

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
      isActive: user.isActive,
      hotelId: user.hotelUser?.hotelId,
      permissions,
      createdAt: user.createdAt,
    };
  }

  // --------------------------------------------------------------------------
  // Self-Service User Management
  // --------------------------------------------------------------------------

  static async updateMyProfile(
    userId: number,
    input: UpdateProfileInput,
    ipAddress?: string,
    userAgent?: string
  ): Promise<ManagedUserProfile> {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      include: { hotelUser: true },
    });

    if (!existing || existing.deletedAt !== null) {
      throw new AppError('User account not found', 404);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          locale: input.locale,
        },
        include: { hotelUser: true },
      });

      await AuditService.record(
        {
          userId,
          action: 'user.profile_updated',
          entityType: 'User',
          entityId: userId,
          oldValues: {
            firstName: existing.firstName,
            lastName: existing.lastName,
            phone: existing.phone,
            locale: existing.locale,
          },
          newValues: {
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
            locale: user.locale,
          },
          ipAddress,
          userAgent,
        },
        tx
      );

      return user;
    });

    return this.toSafeUser(updated);
  }

  static async changePassword(
    userId: number,
    input: ChangePasswordInput,
    ipAddress?: string,
    userAgent?: string
  ): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.deletedAt !== null || !user.isActive) {
      throw new AppError('User account not found or inactive', 404);
    }

    if (!user.passwordHash) {
      throw new AppError('Password change is not supported for this account', 400);
    }

    const isMatch = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!isMatch) {
      throw new AppError('Current password is incorrect', 401);
    }

    const newPasswordHash = await bcrypt.hash(input.newPassword, 10);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: newPasswordHash },
      });

      // Revoke all active refresh tokens for this user
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await AuditService.record(
        {
          userId,
          action: 'user.password_changed',
          entityType: 'User',
          entityId: userId,
          newValues: { refreshTokensRevoked: true },
          ipAddress,
          userAgent,
        },
        tx
      );
    });
  }

  // --------------------------------------------------------------------------
  // Hotel Staff Management (Tenant-Scoped)
  // --------------------------------------------------------------------------

  static async listHotelStaff(hotelId: number): Promise<ManagedUserProfile[]> {
    const staff = await prisma.user.findMany({
      where: {
        role: UserRole.HOTEL_STAFF,
        deletedAt: null,
        hotelUser: { hotelId },
      },
      include: { hotelUser: true },
      orderBy: { createdAt: 'desc' },
    });

    return staff.map((u) => this.toSafeUser(u));
  }

  static async getHotelStaffById(
    hotelId: number,
    staffUserId: number
  ): Promise<ManagedUserProfile> {
    const staff = await prisma.user.findFirst({
      where: {
        id: staffUserId,
        role: UserRole.HOTEL_STAFF,
        deletedAt: null,
        hotelUser: { hotelId },
      },
      include: { hotelUser: true },
    });

    if (!staff) {
      throw new AppError('Staff user not found for this hotel property', 404);
    }

    return this.toSafeUser(staff);
  }

  static async updateHotelStaff(
    hotelId: number,
    staffUserId: number,
    actingUserId: number,
    input: UpdateStaffInput,
    ipAddress?: string,
    userAgent?: string
  ): Promise<ManagedUserProfile> {
    const existing = await prisma.user.findFirst({
      where: {
        id: staffUserId,
        role: UserRole.HOTEL_STAFF,
        deletedAt: null,
        hotelUser: { hotelId },
      },
      include: { hotelUser: true },
    });

    if (!existing) {
      throw new AppError('Staff user not found for this hotel property', 404);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: staffUserId },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          locale: input.locale,
        },
        include: { hotelUser: true },
      });

      await AuditService.record(
        {
          userId: actingUserId,
          action: 'staff.updated',
          entityType: 'User',
          entityId: staffUserId,
          oldValues: {
            firstName: existing.firstName,
            lastName: existing.lastName,
            phone: existing.phone,
            locale: existing.locale,
          },
          newValues: {
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
            locale: user.locale,
          },
          ipAddress,
          userAgent,
        },
        tx
      );

      return user;
    });

    return this.toSafeUser(updated);
  }

  static async setHotelStaffActive(
    hotelId: number,
    staffUserId: number,
    actingUserId: number,
    isActive: boolean,
    ipAddress?: string,
    userAgent?: string
  ): Promise<ManagedUserProfile> {
    if (staffUserId === actingUserId) {
      throw new AppError('Cannot modify your own account active status', 400);
    }

    const existing = await prisma.user.findFirst({
      where: {
        id: staffUserId,
        role: UserRole.HOTEL_STAFF,
        deletedAt: null,
        hotelUser: { hotelId },
      },
      include: { hotelUser: true },
    });

    if (!existing) {
      throw new AppError('Staff user not found for this hotel property', 404);
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: staffUserId },
        data: { isActive },
        include: { hotelUser: true },
      });

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { userId: staffUserId, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      await AuditService.record(
        {
          userId: actingUserId,
          action: isActive ? 'staff.activated' : 'staff.deactivated',
          entityType: 'User',
          entityId: staffUserId,
          oldValues: { isActive: existing.isActive },
          newValues: { isActive },
          ipAddress,
          userAgent,
        },
        tx
      );

      return user;
    });

    return this.toSafeUser(updated);
  }

  static async updateHotelStaffPermissions(
    hotelId: number,
    staffUserId: number,
    actingUserId: number,
    permissions: StaffPermission[],
    ipAddress?: string,
    userAgent?: string
  ): Promise<ManagedUserProfile> {
    if (staffUserId === actingUserId) {
      throw new AppError('Access denied: cannot modify your own permissions', 403);
    }

    const existing = await prisma.user.findFirst({
      where: {
        id: staffUserId,
        role: UserRole.HOTEL_STAFF,
        deletedAt: null,
        hotelUser: { hotelId },
      },
      include: { hotelUser: true },
    });

    if (!existing || !existing.hotelUser) {
      throw new AppError('Staff user not found for this hotel property', 404);
    }

    const uniquePermissions = Array.from(new Set(permissions));

    const updated = await prisma.$transaction(async (tx) => {
      await tx.hotelUser.update({
        where: { userId: staffUserId },
        data: { permissions: uniquePermissions },
      });

      const user = await tx.user.findUniqueOrThrow({
        where: { id: staffUserId },
        include: { hotelUser: true },
      });

      await AuditService.record(
        {
          userId: actingUserId,
          action: 'staff.permissions_updated',
          entityType: 'User',
          entityId: staffUserId,
          oldValues: { permissions: existing.hotelUser?.permissions ?? [] },
          newValues: { permissions: uniquePermissions },
          ipAddress,
          userAgent,
        },
        tx
      );

      return user;
    });

    return this.toSafeUser(updated);
  }

  // --------------------------------------------------------------------------
  // Super Admin User & Manager Management
  // --------------------------------------------------------------------------

  static async listAdminUsers(query: ListAdminUsersQueryInput) {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
    };

    if (query.role) {
      where.role = query.role;
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive === 'true';
    }
    if (query.hotelId) {
      where.hotelUser = { hotelId: query.hotelId };
    }

    const total = await prisma.user.count({ where });
    const users = await prisma.user.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: { hotelUser: true },
    });

    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      users: users.map((u) => this.toSafeUser(u)),
    };
  }

  static async getAdminUserById(userId: number): Promise<ManagedUserProfile> {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { hotelUser: true },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    return this.toSafeUser(user);
  }

  static async updateHotelManager(
    managerUserId: number,
    actingAdminId: number,
    input: UpdateManagerInput,
    ipAddress?: string,
    userAgent?: string
  ): Promise<ManagedUserProfile> {
    const existing = await prisma.user.findFirst({
      where: { id: managerUserId, deletedAt: null },
      include: { hotelUser: true },
    });

    if (!existing) {
      throw new AppError('Hotel manager account not found', 404);
    }

    if (existing.role !== UserRole.HOTEL_MANAGER) {
      throw new AppError('Target user is not a HOTEL_MANAGER', 400);
    }

    if (input.hotelId !== undefined) {
      const targetHotel = await prisma.hotel.findUnique({
        where: { id: input.hotelId },
      });
      if (!targetHotel || targetHotel.deletedAt !== null) {
        throw new AppError('Target hotel not found or deactivated', 404);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (input.hotelId !== undefined) {
        if (existing.hotelUser) {
          await tx.hotelUser.update({
            where: { userId: managerUserId },
            data: { hotelId: input.hotelId },
          });
        } else {
          await tx.hotelUser.create({
            data: {
              userId: managerUserId,
              hotelId: input.hotelId,
              permissions: Prisma.DbNull,
            },
          });
        }
      }

      const user = await tx.user.update({
        where: { id: managerUserId },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          locale: input.locale,
        },
        include: { hotelUser: true },
      });

      await AuditService.record(
        {
          userId: actingAdminId,
          action: 'admin.manager_updated',
          entityType: 'User',
          entityId: managerUserId,
          oldValues: {
            firstName: existing.firstName,
            lastName: existing.lastName,
            phone: existing.phone,
            locale: existing.locale,
            hotelId: existing.hotelUser?.hotelId ?? null,
          },
          newValues: {
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
            locale: user.locale,
            hotelId: user.hotelUser?.hotelId ?? null,
          },
          ipAddress,
          userAgent,
        },
        tx
      );

      return user;
    });

    return this.toSafeUser(updated);
  }

  static async setAdminUserActive(
    targetUserId: number,
    actingAdminId: number,
    isActive: boolean,
    ipAddress?: string,
    userAgent?: string
  ): Promise<ManagedUserProfile> {
    if (targetUserId === actingAdminId) {
      throw new AppError('Cannot deactivate your own account', 400);
    }

    const existing = await prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
      include: { hotelUser: true },
    });

    if (!existing) {
      throw new AppError('User not found', 404);
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: targetUserId },
        data: { isActive },
        include: { hotelUser: true },
      });

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      await AuditService.record(
        {
          userId: actingAdminId,
          action: isActive ? 'admin.user_activated' : 'admin.user_deactivated',
          entityType: 'User',
          entityId: targetUserId,
          oldValues: { isActive: existing.isActive },
          newValues: { isActive },
          ipAddress,
          userAgent,
        },
        tx
      );

      return user;
    });

    return this.toSafeUser(updated);
  }
}
