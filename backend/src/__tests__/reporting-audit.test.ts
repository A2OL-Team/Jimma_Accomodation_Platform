import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import {
  AllocationMode,
  BookingType,
  FeeSettlementStatus,
  PaymentMethod,
  PaymentStatus,
  ReservationStatus,
  UserRole,
} from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';

describe('Stage 25 Task 5: Administration, Reporting & Audit Log APIs', () => {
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
    11: {
      id: 11,
      uuid: 'staff-11',
      email: 'staff11@hotel.com',
      role: UserRole.HOTEL_STAFF,
      isActive: true,
      deletedAt: null,
      hotelUser: { hotelId: 10, permissions: [] },
    },
  };

  const setupAuthMock = () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      return Promise.resolve(mockUsers[args.where.id] || null) as any;
    });
  };

  // ==========================================================================
  // 1. Super Admin Dashboard Statistics
  // ==========================================================================
  describe('1. Super Admin Dashboard Statistics', () => {
    it('returns aggregated platform statistics for SUPER_ADMIN and denies non-admins', async () => {
      setupAuthMock();

      const denied = await request(app)
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(denied.status).toBe(403);

      vi.spyOn(prisma.hotel, 'count')
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(4)
        .mockResolvedValueOnce(1);
      vi.spyOn(prisma.user, 'count').mockResolvedValueOnce(42);
      vi.spyOn(prisma.reservation, 'groupBy')
        .mockResolvedValueOnce([
          { status: ReservationStatus.CONFIRMED, _count: { _all: 10 } },
          { status: ReservationStatus.CANCELLED, _count: { _all: 2 } },
          { status: ReservationStatus.EXPIRED, _count: { _all: 1 } },
        ] as any)
        .mockResolvedValueOnce([
          { bookingType: BookingType.ONLINE, _count: { _all: 8 } },
          { bookingType: BookingType.WALK_IN, _count: { _all: 5 } },
        ] as any);
      vi.spyOn(prisma.payment, 'groupBy').mockResolvedValueOnce([
        { status: PaymentStatus.VERIFIED, _count: { _all: 7 }, _sum: { amount: 11200 } },
        { status: PaymentStatus.PENDING, _count: { _all: 1 }, _sum: { amount: 1600 } },
      ] as any);
      vi.spyOn(prisma.platformFeeRecord, 'groupBy').mockResolvedValueOnce([
        { status: FeeSettlementStatus.PENDING, _sum: { feeAmount: 300 } },
        { status: FeeSettlementStatus.PAID, _sum: { feeAmount: 400 } },
      ] as any);

      const res = await request(app)
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.hotels.total).toBe(5);
      expect(res.body.data.hotels.pendingApproval).toBe(2);
      expect(res.body.data.reservations.total).toBe(13);
      expect(res.body.data.reservations.online).toBe(8);
      expect(res.body.data.reservations.walkInAndPhone).toBe(5);
      expect(res.body.data.guests.total).toBe(42);
      expect(res.body.data.payments.verified).toBe(7);
      expect(res.body.data.commissions.outstanding).toBe(300);
      expect(res.body.data.commissions.paid).toBe(400);
      expect(res.body.data.commissions.total).toBe(700);
    });
  });

  // ==========================================================================
  // 2. Hotel Manager Dashboard, Occupancy & Tenant Isolation
  // ==========================================================================
  describe('2. Hotel Manager Dashboard & Tenant Isolation', () => {
    it('calculates occupancy across ENTIRE_ROOM, BED, maintenance, and inactive rooms', async () => {
      setupAuthMock();
      vi.spyOn(prisma.room, 'findMany').mockResolvedValueOnce([
        {
          id: 1,
          isActive: true,
          allowBedBooking: false,
          beds: [],
          maintenanceBlocks: [],
          allocations: [{ allocationMode: AllocationMode.ENTIRE_ROOM, bedId: null }],
        },
        {
          id: 2,
          isActive: true,
          allowBedBooking: true,
          beds: [{ id: 21 }, { id: 22 }],
          maintenanceBlocks: [],
          allocations: [{ allocationMode: AllocationMode.BED, bedId: 21 }],
        },
        {
          id: 3,
          isActive: true,
          allowBedBooking: false,
          beds: [],
          maintenanceBlocks: [{ id: 9 }],
          allocations: [],
        },
        {
          id: 4,
          isActive: false,
          allowBedBooking: false,
          beds: [],
          maintenanceBlocks: [],
          allocations: [],
        },
      ] as any);
      vi.spyOn(prisma.reservation, 'groupBy')
        .mockResolvedValueOnce([{ status: ReservationStatus.CONFIRMED, _count: { _all: 2 } }] as any)
        .mockResolvedValueOnce([{ bookingType: BookingType.ONLINE, _count: { _all: 2 } }] as any);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(1);
      vi.spyOn(prisma.platformFeeRecord, 'groupBy').mockResolvedValueOnce([
        { status: FeeSettlementStatus.PENDING, _sum: { feeAmount: 200 } },
      ] as any);
      vi.spyOn(prisma.reservation, 'findMany').mockResolvedValueOnce([] as any);

      const res = await request(app)
        .get('/api/hotels/10/dashboard?startDate=2026-12-01&endDate=2026-12-03')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.inventory.activeRooms).toBe(3);
      expect(res.body.data.inventory.inactiveRooms).toBe(1);
      expect(res.body.data.inventory.maintenanceRooms).toBe(1);
      expect(res.body.data.inventory.reservedRooms).toBe(2);
      expect(res.body.data.inventory.availableRooms).toBe(0);
      expect(res.body.data.inventory.totalBeds).toBe(2);
      expect(res.body.data.inventory.reservedBeds).toBe(1);
      expect(res.body.data.inventory.availableBeds).toBe(1);
      expect(res.body.data.inventory.occupancyRate).toBe(66.67);
      expect(res.body.data.inventory.bedOccupancyRate).toBe(50);
    });

    it('denies cross-hotel dashboard access and rejects invalid date range (400)', async () => {
      setupAuthMock();
      const crossHotel = await request(app)
        .get('/api/hotels/20/dashboard')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(crossHotel.status).toBe(403);

      const staffDenied = await request(app)
        .get('/api/hotels/10/dashboard')
        .set('Authorization', `Bearer ${staffHotel10Tokens.accessToken}`);
      expect(staffDenied.status).toBe(403);

      const badRange = await request(app)
        .get('/api/hotels/10/dashboard?startDate=2026-12-05&endDate=2026-12-01')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(badRange.status).toBe(400);
    });
  });

  // ==========================================================================
  // 3. Reservation & Payment Reports
  // ==========================================================================
  describe('3. Reservation & Payment Reports', () => {
    it('returns empty report summaries cleanly and validates pagination', async () => {
      setupAuthMock();
      vi.spyOn(prisma.reservation, 'aggregate').mockResolvedValueOnce({
        _sum: { accommodationSubtotal: null, platformFeeAmount: null, totalAmount: null },
        _count: { _all: 0 },
      } as any);
      vi.spyOn(prisma.reservation, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.reservation, 'findMany').mockResolvedValueOnce([]);

      const emptyRes = await request(app)
        .get('/api/hotels/10/reports/reservations?fromDate=2026-01-01&toDate=2026-01-31')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(emptyRes.status).toBe(200);
      expect(emptyRes.body.data.summary.totalReservations).toBe(0);
      expect(emptyRes.body.data.reservations).toEqual([]);

      const badPage = await request(app)
        .get('/api/hotels/10/reports/payments?page=0&limit=500')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(badPage.status).toBe(400);

      vi.spyOn(prisma.payment, 'aggregate').mockResolvedValueOnce({
        _sum: { amount: 3200 },
        _count: { _all: 2 },
      } as any);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(2);
      vi.spyOn(prisma.payment, 'findMany').mockResolvedValueOnce([
        { id: 1, amount: 1600, method: PaymentMethod.TELEBIRR, status: PaymentStatus.VERIFIED },
      ] as any);

      const payRes = await request(app)
        .get('/api/admin/reports/payments?hotelId=10&status=VERIFIED')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);
      expect(payRes.status).toBe(200);
      expect(payRes.body.data.summary.totalAmount).toBe(3200);
    });
  });

  // ==========================================================================
  // 4. Audit Logs & Sensitive Data Redaction
  // ==========================================================================
  describe('4. Audit Logs & Sensitive Data Redaction', () => {
    it('redacts sensitive keys in audit logs and enforces tenant isolation', async () => {
      setupAuthMock();
      vi.spyOn(prisma.auditLog, 'count').mockResolvedValueOnce(1);
      vi.spyOn(prisma.auditLog, 'findMany').mockResolvedValueOnce([
        {
          id: 50,
          userId: 10,
          action: 'payment.submitted',
          entityType: 'Payment',
          entityId: 5,
          oldValues: { passwordHash: 'raw-hash' },
          newValues: { receiptImageKey: 'receipts/secret.png', referenceNumber: 'TX100' },
          createdAt: new Date(),
        } as any,
      ]);

      const adminRes = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);

      expect(adminRes.status).toBe(200);
      expect(adminRes.body.data.logs[0].oldValues.passwordHash).toBe('[REDACTED]');
      expect(adminRes.body.data.logs[0].newValues.receiptImageKey).toBe('[REDACTED]');
      expect(adminRes.body.data.logs[0].newValues.referenceNumber).toBe('TX100');

      const crossHotel = await request(app)
        .get('/api/hotels/20/audit-logs')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(crossHotel.status).toBe(403);
    });
  });
});
