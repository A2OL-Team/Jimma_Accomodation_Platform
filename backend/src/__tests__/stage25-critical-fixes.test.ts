import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import {
  UserRole,
  StaffPermission,
  ReservationStatus,
  PaymentStatus,
  RoomType,
  BedType,
} from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';

describe('Stage 25 Task 3: Critical Backend API Fixes', () => {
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

  const staffViewPaymentsTokens = TokenUtil.generateTokens({
    userId: 12,
    uuid: 'staff-12',
    role: UserRole.HOTEL_STAFF,
  });

  const mockUsers: Record<number, any> = {
    1: {
      id: 1,
      uuid: 'admin-1',
      email: 'admin@platform.com',
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      deletedAt: null,
      hotelUser: null,
    },
    10: {
      id: 10,
      uuid: 'mgr-10',
      email: 'mgr10@hotel.com',
      role: UserRole.HOTEL_MANAGER,
      isActive: true,
      deletedAt: null,
      hotelUser: { hotelId: 10, permissions: null },
    },
    12: {
      id: 12,
      uuid: 'staff-12',
      email: 'staff12@hotel.com',
      role: UserRole.HOTEL_STAFF,
      isActive: true,
      deletedAt: null,
      hotelUser: { hotelId: 10, permissions: [StaffPermission.VIEW_PAYMENTS] },
    },
  };

  const setupAuthMock = () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      return Promise.resolve(mockUsers[args.where.id] || null) as any;
    });
  };

  // ==========================================================================
  // 1. Legacy Payment Endpoint Stubs
  // ==========================================================================
  describe('1. Legacy Payment Routes', () => {
    it('removes legacy POST /api/hotels/:hotelId/payments/verify stub (404)', async () => {
      setupAuthMock();
      const res = await request(app)
        .post('/api/hotels/10/payments/verify')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({});
      expect(res.status).toBe(404);
    });

    it('wires GET /api/hotels/:hotelId/payments to real PaymentService listing', async () => {
      setupAuthMock();
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(1);
      vi.spyOn(prisma.payment, 'findMany').mockResolvedValueOnce([
        {
          id: 99,
          uuid: 'pay-99',
          amount: 1600,
          currency: 'ETB',
          method: 'TELEBIRR',
          status: PaymentStatus.PENDING,
          referenceNumber: 'TX12345',
          paidAt: new Date(),
          createdAt: new Date(),
          receiptImageKey: null,
          reservation: { id: 500, bookingRef: 'JIMM-TEST1234' },
          paymentAccount: { id: 1, provider: 'TELEBIRR' },
        } as any,
      ]);

      const res = await request(app)
        .get('/api/hotels/10/payments')
        .set('Authorization', `Bearer ${staffViewPaymentsTokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.total).toBe(1);
      expect(res.body.data.payments).toHaveLength(1);
      expect(res.body.data.payments[0].referenceNumber).toBe('TX12345');
    });
  });

  // ==========================================================================
  // 2. Public Hotel Authentication & Visibility
  // ==========================================================================
  describe('2. Hotel Visibility & Public Payment Account Protection', () => {
    it('anonymous visitor lists only approved & active hotels', async () => {
      const findManySpy = vi.spyOn(prisma.hotel, 'findMany').mockResolvedValueOnce([
        { id: 10, name: 'Public Hotel', isApproved: true, isActive: true, deletedAt: null } as any,
      ]);

      const res = await request(app).get('/api/hotels');
      expect(res.status).toBe(200);
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { isApproved: true, isActive: true, deletedAt: null },
        })
      );
    });

    it('SUPER_ADMIN sees unapproved/inactive hotels in GET /api/hotels', async () => {
      setupAuthMock();
      const findManySpy = vi.spyOn(prisma.hotel, 'findMany').mockResolvedValueOnce([
        { id: 20, name: 'Pending Hotel', isApproved: false, isActive: false, deletedAt: null } as any,
      ]);

      const res = await request(app)
        .get('/api/hotels')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { deletedAt: null },
        })
      );
    });

    it('anonymous GET /api/hotels/:hotelId omits paymentAccounts and hides unapproved hotels', async () => {
      const findUniqueSpy = vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({
        id: 10,
        name: 'Approved Hotel',
        isApproved: true,
        isActive: true,
        deletedAt: null,
        translations: [],
        images: [],
      } as any);

      const okRes = await request(app).get('/api/hotels/10');
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.paymentAccounts).toBeUndefined();
      expect(findUniqueSpy.mock.calls[0][0]?.include).not.toHaveProperty('paymentAccounts');

      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({
        id: 20,
        name: 'Unapproved Hotel',
        isApproved: false,
        isActive: true,
        deletedAt: null,
        translations: [],
        images: [],
      } as any);

      const hiddenRes = await request(app).get('/api/hotels/20');
      expect(hiddenRes.status).toBe(404);
    });

    it('HOTEL_MANAGER can view own unapproved hotel with paymentAccounts, but not another hotel', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({
        id: 10,
        name: 'Own Unapproved Hotel',
        isApproved: false,
        isActive: true,
        deletedAt: null,
        translations: [],
        images: [],
        paymentAccounts: [{ id: 1, provider: 'TELEBIRR', accountNumber: '0911000000' }],
      } as any);

      const ownRes = await request(app)
        .get('/api/hotels/10')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);

      expect(ownRes.status).toBe(200);
      expect(ownRes.body.data.paymentAccounts).toHaveLength(1);

      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({
        id: 20,
        name: 'Other Unapproved Hotel',
        isApproved: false,
        isActive: true,
        deletedAt: null,
        translations: [],
        images: [],
      } as any);

      const otherRes = await request(app)
        .get('/api/hotels/20')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);

      expect(otherRes.status).toBe(404);
    });
  });

  // ==========================================================================
  // 3. Strict Boolean & ID Validation
  // ==========================================================================
  describe('3. Strict Boolean & ID Validation', () => {
    it('rejects string booleans "false" and "true" on approval, hotel status, and room status', async () => {
      setupAuthMock();

      const r1 = await request(app)
        .patch('/api/hotels/10/approval')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ isApproved: 'false' });
      expect(r1.status).toBe(400);

      const r2 = await request(app)
        .patch('/api/hotels/10/status')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ isActive: 'true' });
      expect(r2.status).toBe(400);

      const r3 = await request(app)
        .patch('/api/hotels/10/rooms/101/status')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ isActive: 'false' });
      expect(r3.status).toBe(400);
    });

    it('returns 400 for invalid IDs and 404 for nonexistent IDs', async () => {
      setupAuthMock();

      const badHotelId = await request(app)
        .patch('/api/hotels/abc/approval')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ isApproved: true });
      expect(badHotelId.status).toBe(400);

      const zeroRoomId = await request(app)
        .patch('/api/hotels/10/rooms/0/status')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ isActive: true });
      expect(zeroRoomId.status).toBe(400);

      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce(null);
      const missingHotel = await request(app)
        .patch('/api/hotels/9999/approval')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ isApproved: true });
      expect(missingHotel.status).toBe(404);

      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce(null);
      const missingRoom = await request(app)
        .patch('/api/hotels/10/rooms/9999/status')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ isActive: true });
      expect(missingRoom.status).toBe(404);
    });
  });

  // ==========================================================================
  // 4. Room Deactivation Protection (Transactional + FOR UPDATE)
  // ==========================================================================
  describe('4. Room Deactivation Protection', () => {
    const protectedStatuses = [
      ReservationStatus.CONFIRMED,
      ReservationStatus.PENDING_VERIFICATION,
      ReservationStatus.CHECKED_IN,
      ReservationStatus.PENDING_PAYMENT,
    ];

    for (const status of protectedStatuses) {
      it(`blocks room deactivation (409) when ${status} reservation exists and acquires FOR UPDATE lock`, async () => {
        setupAuthMock();
        const queryRawMock = vi.fn().mockResolvedValue([]);
        const findFirstAllocMock = vi.fn().mockResolvedValue({ id: 77, reservationId: 501 });

        vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
          return cb({
            $queryRaw: queryRawMock,
            room: {
              findFirst: vi.fn().mockResolvedValue({
                id: 101,
                hotelId: 10,
                isActive: true,
                deletedAt: null,
              }),
              update: vi.fn(),
            },
            reservationAllocation: { findFirst: findFirstAllocMock },
          });
        });

        const res = await request(app)
          .patch('/api/hotels/10/rooms/101/status')
          .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
          .send({ isActive: false });

        expect(res.status).toBe(409);
        expect(queryRawMock).toHaveBeenCalledTimes(1);
        expect(findFirstAllocMock).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              roomId: 101,
              checkOutDate: { gt: expect.any(Date) },
              reservation: expect.objectContaining({
                OR: expect.arrayContaining([
                  expect.objectContaining({
                    status: {
                      in: [
                        ReservationStatus.CONFIRMED,
                        ReservationStatus.PENDING_VERIFICATION,
                        ReservationStatus.CHECKED_IN,
                      ],
                    },
                  }),
                  expect.objectContaining({
                    status: ReservationStatus.PENDING_PAYMENT,
                    expiresAt: { gt: expect.any(Date) },
                  }),
                ]),
              }),
            }),
          })
        );
      });
    }

    it('allows room deactivation when no protected reservations exist and allows reactivation', async () => {
      setupAuthMock();
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          room: {
            findFirst: vi.fn().mockResolvedValue({ id: 101, hotelId: 10, isActive: true, deletedAt: null }),
            update: vi.fn().mockResolvedValue({ id: 101, hotelId: 10, isActive: false }),
          },
          reservationAllocation: { findFirst: vi.fn().mockResolvedValue(null) },
        });
      });

      const deactRes = await request(app)
        .patch('/api/hotels/10/rooms/101/status')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ isActive: false });
      expect(deactRes.status).toBe(200);
      expect(deactRes.body.data.isActive).toBe(false);

      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 101,
        hotelId: 10,
        isActive: false,
        deletedAt: null,
      } as any);
      vi.spyOn(prisma.room, 'update').mockResolvedValueOnce({
        id: 101,
        hotelId: 10,
        isActive: true,
      } as any);

      const reactRes = await request(app)
        .patch('/api/hotels/10/rooms/101/status')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ isActive: true });
      expect(reactRes.status).toBe(200);
      expect(reactRes.body.data.isActive).toBe(true);
    });
  });

  // ==========================================================================
  // 5. Bed Deactivation Protection (Bed + Entire-Room Conflicts)
  // ==========================================================================
  describe('5. Bed Deactivation Protection', () => {
    it('blocks bed deactivation (409) when BED or ENTIRE_ROOM conflict exists and locks room FOR UPDATE', async () => {
      setupAuthMock();
      const queryRawMock = vi.fn().mockResolvedValue([]);
      const findFirstAllocMock = vi.fn().mockResolvedValue({ id: 88, reservationId: 601 });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: queryRawMock,
          room: {
            findFirst: vi.fn().mockResolvedValue({ id: 101, hotelId: 10, deletedAt: null }),
          },
          bed: {
            findFirst: vi.fn().mockResolvedValue({ id: 201, roomId: 101, label: 'Bed A', isActive: true }),
            update: vi.fn(),
          },
          reservationAllocation: { findFirst: findFirstAllocMock },
        });
      });

      const res = await request(app)
        .put('/api/hotels/10/rooms/101/beds/201')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ isActive: false });

      expect(res.status).toBe(409);
      expect(queryRawMock).toHaveBeenCalledTimes(1);
      expect(findFirstAllocMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            roomId: 101,
            OR: [
              { allocationMode: 'BED', bedId: 201 },
              { allocationMode: 'ENTIRE_ROOM' },
            ],
          }),
        })
      );
    });

    it('allows bed reactivation and unrelated bed updates without blocking', async () => {
      setupAuthMock();
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 101,
        hotelId: 10,
        roomType: RoomType.SINGLE,
        deletedAt: null,
      } as any);
      vi.spyOn(prisma.bed, 'findFirst').mockResolvedValueOnce({
        id: 201,
        roomId: 101,
        label: 'Bed A',
        bedType: BedType.SINGLE,
        isActive: false,
      } as any);
      vi.spyOn(prisma.bed, 'update').mockResolvedValueOnce({
        id: 201,
        roomId: 101,
        label: 'Bed A',
        pricePerNight: 950,
        isActive: true,
      } as any);

      const res = await request(app)
        .put('/api/hotels/10/rooms/101/beds/201')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ isActive: true, pricePerNight: 950 });

      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(true);
    });
  });

  // ==========================================================================
  // 6. Cross-Hotel Tenant Isolation & SUPER_ADMIN Cross-Hotel Access
  // ==========================================================================
  describe('6. Tenant Isolation Verification', () => {
    it('prevents Hotel Manager A (10) from accessing or modifying Hotel B (20) resources', async () => {
      setupAuthMock();
      const authHeader = `Bearer ${managerHotel10Tokens.accessToken}`;

      const roomRes = await request(app).get('/api/hotels/20/rooms').set('Authorization', authHeader);
      expect(roomRes.status).toBe(403);

      const resvRes = await request(app).get('/api/hotels/20/reservations').set('Authorization', authHeader);
      expect(resvRes.status).toBe(403);

      const payRes = await request(app).get('/api/hotels/20/payments').set('Authorization', authHeader);
      expect(payRes.status).toBe(403);

      const staffRes = await request(app)
        .post('/api/hotels/20/users/staff')
        .set('Authorization', authHeader)
        .send({ email: 'x@hotel.com', password: 'Password123!' });
      expect(staffRes.status).toBe(403);

      const invRes = await request(app)
        .patch('/api/hotels/20/rooms/201/status')
        .set('Authorization', authHeader)
        .send({ isActive: false });
      expect(invRes.status).toBe(403);
    });

    it('allows SUPER_ADMIN to perform authorized cross-hotel administration', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({
        id: 20,
        isApproved: false,
        deletedAt: null,
      } as any);
      vi.spyOn(prisma.hotel, 'update').mockResolvedValueOnce({
        id: 20,
        isApproved: true,
      } as any);

      const res = await request(app)
        .patch('/api/hotels/20/approval')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ isApproved: true });

      expect(res.status).toBe(200);
      expect(res.body.data.isApproved).toBe(true);
    });
  });
});
