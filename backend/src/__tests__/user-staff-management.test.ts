import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { UserRole, StaffPermission, Locale } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';

describe('Stage 25 Task 2: User and Staff Management API Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const superAdminTokens = TokenUtil.generateTokens({
    userId: 1,
    uuid: 'admin-1',
    role: UserRole.SUPER_ADMIN,
  });

  const managerHotel10Tokens = TokenUtil.generateTokens({
    userId: 10,
    uuid: 'mgr-10',
    role: UserRole.HOTEL_MANAGER,
  });

  const staffHotel10Tokens = TokenUtil.generateTokens({
    userId: 11,
    uuid: 'staff-11',
    role: UserRole.HOTEL_STAFF,
  });

  const guestTokens = TokenUtil.generateTokens({
    userId: 99,
    uuid: 'guest-99',
    role: UserRole.GUEST,
  });

  const mockUsers: Record<number, any> = {
    1: {
      id: 1,
      uuid: 'admin-1',
      email: 'admin@platform.com',
      role: UserRole.SUPER_ADMIN,
      firstName: 'Super',
      lastName: 'Admin',
      phone: null,
      locale: Locale.en,
      isActive: true,
      deletedAt: null,
      hotelUser: null,
      createdAt: new Date(),
    },
    10: {
      id: 10,
      uuid: 'mgr-10',
      email: 'mgr10@hotel.com',
      role: UserRole.HOTEL_MANAGER,
      firstName: 'Manager',
      lastName: 'Ten',
      phone: '+251911000010',
      locale: Locale.en,
      isActive: true,
      deletedAt: null,
      hotelUser: { hotelId: 10, permissions: null },
      createdAt: new Date(),
    },
    11: {
      id: 11,
      uuid: 'staff-11',
      email: 'staff11@hotel.com',
      role: UserRole.HOTEL_STAFF,
      firstName: 'Staff',
      lastName: 'Eleven',
      phone: '+251911000011',
      locale: Locale.en,
      isActive: true,
      deletedAt: null,
      hotelUser: { hotelId: 10, permissions: [StaffPermission.VIEW_RESERVATIONS] },
      createdAt: new Date(),
    },
    99: {
      id: 99,
      uuid: 'guest-99',
      email: 'guest99@example.com',
      role: UserRole.GUEST,
      firstName: 'Guest',
      lastName: 'User',
      phone: null,
      locale: Locale.en,
      isActive: true,
      deletedAt: null,
      hotelUser: null,
      createdAt: new Date(),
    },
  };

  const setupAuthMock = () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      return Promise.resolve(mockUsers[args.where.id] || null) as any;
    });
  };

  // ==========================================================================
  // A. Self-Service User Profile & Password Management
  // ==========================================================================
  describe('A. User Profile and Password Management', () => {
    it('updates permitted profile fields and excludes sensitive fields', async () => {
      setupAuthMock();
      const updatedUser = {
        ...mockUsers[99],
        firstName: 'Abebe',
        lastName: 'Bikila',
        locale: Locale.am,
        passwordHash: 'hashed-secret',
      };

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          user: { update: vi.fn().mockResolvedValue(updatedUser) },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 1 }) },
        });
      });

      const res = await request(app)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${guestTokens.accessToken}`)
        .send({ firstName: 'Abebe', lastName: 'Bikila', locale: 'am' });

      expect(res.status).toBe(200);
      expect(res.body.data.firstName).toBe('Abebe');
      expect(res.body.data.locale).toBe('am');
      expect(res.body.data.passwordHash).toBeUndefined();
    });

    it('rejects unauthorized role escalation fields on profile update (400)', async () => {
      setupAuthMock();
      const res = await request(app)
        .patch('/api/auth/me')
        .set('Authorization', `Bearer ${guestTokens.accessToken}`)
        .send({ firstName: 'Abebe', role: UserRole.SUPER_ADMIN });

      expect(res.status).toBe(400);
    });

    it('changes password, revokes refresh tokens, and clears cookies', async () => {
      const currentHash = await bcrypt.hash('OldPass123!', 10);
      vi.spyOn(prisma.user, 'findUnique')
        .mockResolvedValueOnce(mockUsers[10]) // authenticate middleware
        .mockResolvedValueOnce({ ...mockUsers[10], passwordHash: currentHash }); // service lookup

      const updateUserMock = vi.fn().mockResolvedValue({});
      const revokeTokensMock = vi.fn().mockResolvedValue({ count: 2 });
      const auditMock = vi.fn().mockResolvedValue({ id: 1 });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          user: { update: updateUserMock },
          refreshToken: { updateMany: revokeTokensMock },
          auditLog: { create: auditMock },
        });
      });

      const res = await request(app)
        .patch('/api/auth/password')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ currentPassword: 'OldPass123!', newPassword: 'NewStrongPass456!' });

      expect(res.status).toBe(200);
      expect(updateUserMock).toHaveBeenCalledTimes(1);
      expect(revokeTokensMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 10, revokedAt: null },
        })
      );
      expect(auditMock).toHaveBeenCalledTimes(1);
    });

    it('rejects incorrect current password with 401', async () => {
      const currentHash = await bcrypt.hash('CorrectPass123!', 10);
      vi.spyOn(prisma.user, 'findUnique')
        .mockResolvedValueOnce(mockUsers[10])
        .mockResolvedValueOnce({ ...mockUsers[10], passwordHash: currentHash });

      const res = await request(app)
        .patch('/api/auth/password')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ currentPassword: 'WrongPassword!', newPassword: 'NewStrongPass456!' });

      expect(res.status).toBe(401);
    });

    it('rejects invalid password inputs (too short or identical to current)', async () => {
      setupAuthMock();

      const shortRes = await request(app)
        .patch('/api/auth/password')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ currentPassword: 'OldPass123!', newPassword: '123' });
      expect(shortRes.status).toBe(400);

      const sameRes = await request(app)
        .patch('/api/auth/password')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ currentPassword: 'SamePass123!', newPassword: 'SamePass123!' });
      expect(sameRes.status).toBe(400);
    });
  });

  // ==========================================================================
  // B. Hotel Staff Management & Tenant Isolation
  // ==========================================================================
  describe('B. Hotel Staff Management', () => {
    it('lists and retrieves hotel staff without returning password hashes', async () => {
      setupAuthMock();
      vi.spyOn(prisma.user, 'findMany').mockResolvedValueOnce([
        { ...mockUsers[11], passwordHash: 'secret-hash' } as any,
      ]);

      const listRes = await request(app)
        .get('/api/hotels/10/users/staff')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(1);
      expect(listRes.body.data[0].passwordHash).toBeUndefined();

      vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(mockUsers[11] as any);
      const oneRes = await request(app)
        .get('/api/hotels/10/users/staff/11')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);

      expect(oneRes.status).toBe(200);
      expect(oneRes.body.data.id).toBe(11);
    });

    it('updates staff profile and assigns permissions with audit logging', async () => {
      setupAuthMock();
      vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(mockUsers[11] as any);
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          user: { update: vi.fn().mockResolvedValue({ ...mockUsers[11], firstName: 'Updated' }) },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 1 }) },
        });
      });

      const updateRes = await request(app)
        .patch('/api/hotels/10/users/staff/11')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ firstName: 'Updated' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.firstName).toBe('Updated');

      vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(mockUsers[11] as any);
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          hotelUser: { update: vi.fn().mockResolvedValue({}) },
          user: {
            findUniqueOrThrow: vi.fn().mockResolvedValue({
              ...mockUsers[11],
              hotelUser: {
                hotelId: 10,
                permissions: [StaffPermission.RECORD_RESERVATION, StaffPermission.MANAGE_CHECKIN],
              },
            }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 2 }) },
        });
      });

      const permRes = await request(app)
        .patch('/api/hotels/10/users/staff/11/permissions')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({
          permissions: [StaffPermission.RECORD_RESERVATION, StaffPermission.MANAGE_CHECKIN],
        });

      expect(permRes.status).toBe(200);
      expect(permRes.body.data.permissions).toEqual([
        StaffPermission.RECORD_RESERVATION,
        StaffPermission.MANAGE_CHECKIN,
      ]);
    });

    it('activates and deactivates staff accounts, revoking refresh tokens on deactivation', async () => {
      setupAuthMock();
      vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(mockUsers[11] as any);
      const revokeMock = vi.fn().mockResolvedValue({ count: 1 });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          user: { update: vi.fn().mockResolvedValue({ ...mockUsers[11], isActive: false }) },
          refreshToken: { updateMany: revokeMock },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 3 }) },
        });
      });

      const deactRes = await request(app)
        .patch('/api/hotels/10/users/staff/11/status')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ isActive: false });

      expect(deactRes.status).toBe(200);
      expect(deactRes.body.data.isActive).toBe(false);
      expect(revokeMock).toHaveBeenCalledTimes(1);
    });

    it('denies cross-hotel staff access and prevents staff self-escalation', async () => {
      setupAuthMock();

      const crossHotelRes = await request(app)
        .get('/api/hotels/20/users/staff')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(crossHotelRes.status).toBe(403);

      const staffSelfPermRes = await request(app)
        .patch('/api/hotels/10/users/staff/11/permissions')
        .set('Authorization', `Bearer ${staffHotel10Tokens.accessToken}`)
        .send({ permissions: [StaffPermission.MANAGE_PAYMENTS] });
      expect(staffSelfPermRes.status).toBe(403);
    });
  });

  // ==========================================================================
  // C. Super Admin Platform Management & Hard-Delete Protection
  // ==========================================================================
  describe('C. Super Admin User Management & Hard-Delete Protection', () => {
    it('allows SUPER_ADMIN to list users, update manager hotel assignment, and toggle active status', async () => {
      setupAuthMock();
      vi.spyOn(prisma.user, 'count').mockResolvedValueOnce(2);
      vi.spyOn(prisma.user, 'findMany').mockResolvedValueOnce([mockUsers[10], mockUsers[11]] as any);

      const listRes = await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.total).toBe(2);

      vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(mockUsers[10] as any);
      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({ id: 20, deletedAt: null } as any);
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          hotelUser: { update: vi.fn().mockResolvedValue({}) },
          user: {
            update: vi.fn().mockResolvedValue({
              ...mockUsers[10],
              hotelUser: { hotelId: 20, permissions: null },
            }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 4 }) },
        });
      });

      const mgrRes = await request(app)
        .patch('/api/admin/users/manager/10')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ hotelId: 20 });
      expect(mgrRes.status).toBe(200);
      expect(mgrRes.body.data.hotelId).toBe(20);

      vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(mockUsers[10] as any);
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          user: { update: vi.fn().mockResolvedValue({ ...mockUsers[10], isActive: false }) },
          refreshToken: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 5 }) },
        });
      });

      const statusRes = await request(app)
        .patch('/api/admin/users/10/status')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ isActive: false });
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.isActive).toBe(false);
    });

    it('rejects HOTEL_MANAGER from admin user management routes (403)', async () => {
      setupAuthMock();
      const res = await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(res.status).toBe(403);
    });

    it('protects referenced users from hard deletion (no DELETE route & Restrict FK in schema)', async () => {
      setupAuthMock();
      const delRes = await request(app)
        .delete('/api/hotels/10/users/staff/11')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(delRes.status).toBe(404);

      const schemaPath = path.resolve(process.cwd(), 'prisma/schema.prisma');
      const schemaText = fs.readFileSync(schemaPath, 'utf8');
      expect(schemaText).toContain('actorUser   User            @relation("PaymentDecisionActor", fields: [actorUserId], references: [id], onDelete: Restrict)');
    });
  });
});
