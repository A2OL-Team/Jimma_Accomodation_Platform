import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { UserRole, StaffPermission, FeeSettlementStatus } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';

describe('Stage 25 Task 4: Platform Commission & Settlement APIs', () => {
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
      hotelUser: { hotelId: 10, permissions: [StaffPermission.VIEW_PAYMENTS] },
    },
  };

  const setupAuthMock = () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      return Promise.resolve(mockUsers[args.where.id] || null) as any;
    });
  };

  // ==========================================================================
  // 1. Hotel Commission Views & Tenant Isolation
  // ==========================================================================
  describe('1. Hotel Commission APIs & Tenant Isolation', () => {
    it('returns hotel commission records and summary balances for own hotel', async () => {
      setupAuthMock();
      vi.spyOn(prisma.platformFeeRecord, 'groupBy').mockResolvedValueOnce([
        { status: FeeSettlementStatus.PENDING, _sum: { feeAmount: 200 }, _count: { _all: 2 } },
        { status: FeeSettlementStatus.PAID, _sum: { feeAmount: 100 }, _count: { _all: 1 } },
      ] as any);
      vi.spyOn(prisma.platformFeeRecord, 'count').mockResolvedValueOnce(3);
      vi.spyOn(prisma.platformFeeRecord, 'findMany').mockResolvedValueOnce([
        { id: 1, hotelId: 10, feeAmount: 100, status: FeeSettlementStatus.PENDING },
      ] as any);

      const res = await request(app)
        .get('/api/hotels/10/commissions?status=PENDING&fromDate=2026-11-01&toDate=2026-11-30')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.summary.pendingBalance).toBe(200);
      expect(res.body.data.summary.paidTotal).toBe(100);
      expect(res.body.data.summary.totalCommission).toBe(300);
      expect(res.body.data.records).toHaveLength(1);
    });

    it('denies cross-hotel commission access (403) and denies HOTEL_STAFF (403)', async () => {
      setupAuthMock();
      const crossHotel = await request(app)
        .get('/api/hotels/20/commissions')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(crossHotel.status).toBe(403);

      const staffDenied = await request(app)
        .get('/api/hotels/10/commissions')
        .set('Authorization', `Bearer ${staffHotel10Tokens.accessToken}`);
      expect(staffDenied.status).toBe(403);
    });

    it('returns single commission record for own hotel and 404 for another hotel record', async () => {
      setupAuthMock();
      vi.spyOn(prisma.platformFeeRecord, 'findFirst').mockResolvedValueOnce({
        id: 5,
        hotelId: 10,
        feeAmount: 100,
        status: FeeSettlementStatus.PENDING,
      } as any);

      const okRes = await request(app)
        .get('/api/hotels/10/commissions/5')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.id).toBe(5);

      vi.spyOn(prisma.platformFeeRecord, 'findFirst').mockResolvedValueOnce(null);
      const notFound = await request(app)
        .get('/api/hotels/10/commissions/999')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);
      expect(notFound.status).toBe(404);
    });
  });

  // ==========================================================================
  // 2. Super Admin Commission Views
  // ==========================================================================
  describe('2. Super Admin Commission Management', () => {
    it('lists platform-wide commissions, balances per hotel, and settlement history', async () => {
      setupAuthMock();
      vi.spyOn(prisma.platformFeeRecord, 'groupBy').mockResolvedValueOnce([
        { status: FeeSettlementStatus.PENDING, _sum: { feeAmount: 300 }, _count: { _all: 3 } },
      ] as any);
      vi.spyOn(prisma.platformFeeRecord, 'count').mockResolvedValueOnce(3);
      vi.spyOn(prisma.platformFeeRecord, 'findMany').mockResolvedValueOnce([] as any);

      const listRes = await request(app)
        .get('/api/admin/commissions')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.platformSummary.totalPending).toBeUndefined();
      expect(listRes.body.data.platformSummary.pendingBalance).toBe(300);

      vi.spyOn(prisma.platformFeeRecord, 'groupBy').mockResolvedValueOnce([
        { hotelId: 10, status: FeeSettlementStatus.PENDING, _sum: { feeAmount: 200 }, _count: { _all: 2 } },
      ] as any);
      vi.spyOn(prisma.hotel, 'findMany').mockResolvedValueOnce([
        { id: 10, name: 'Hotel Ten', city: 'Jimma' },
      ] as any);

      const balRes = await request(app)
        .get('/api/admin/commissions/balances')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);
      expect(balRes.status).toBe(200);
      expect(balRes.body.data[0].pendingBalance).toBe(200);

      vi.spyOn(prisma.platformFeeRecord, 'count').mockResolvedValueOnce(1);
      vi.spyOn(prisma.platformFeeRecord, 'findMany').mockResolvedValueOnce([
        { id: 1, status: FeeSettlementStatus.PAID, settlementRef: 'STL-001' },
      ] as any);
      const histRes = await request(app)
        .get('/api/admin/commissions/settlements')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);
      expect(histRes.status).toBe(200);
      expect(histRes.body.data.settlements).toHaveLength(1);
    });
  });

  // ==========================================================================
  // 3. Settlement & Waiver Integrity
  // ==========================================================================
  describe('3. Settlement, Overpayment, Duplicate & Waiver Rules', () => {
    it('performs full settlement and prevents overpayment and duplicate settlementRef', async () => {
      setupAuthMock();
      const auditMock = vi.fn().mockResolvedValue({ id: 1 });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          hotel: { findUnique: vi.fn().mockResolvedValue({ id: 10, deletedAt: null }) },
          platformFeeRecord: {
            findFirst: vi.fn().mockResolvedValue(null),
            findMany: vi.fn().mockResolvedValue([
              { id: 1, hotelId: 10, feeAmount: 100, status: FeeSettlementStatus.PENDING },
              { id: 2, hotelId: 10, feeAmount: 100, status: FeeSettlementStatus.PENDING },
            ]),
            updateMany: vi.fn().mockResolvedValue({ count: 2 }),
          },
          auditLog: { create: auditMock },
        });
      });

      const okRes = await request(app)
        .post('/api/admin/commissions/hotels/10/settle')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ amount: 200, settlementRef: 'BANK-REF-100' });

      expect(okRes.status).toBe(200);
      expect(okRes.body.data.settledCount).toBe(2);
      expect(okRes.body.data.remainingPendingBalance).toBe(0);
      expect(auditMock).toHaveBeenCalledTimes(1);

      // Overpayment check
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          hotel: { findUnique: vi.fn().mockResolvedValue({ id: 10, deletedAt: null }) },
          platformFeeRecord: {
            findFirst: vi.fn().mockResolvedValue(null),
            findMany: vi.fn().mockResolvedValue([
              { id: 1, hotelId: 10, feeAmount: 100, status: FeeSettlementStatus.PENDING },
            ]),
          },
        });
      });

      const overRes = await request(app)
        .post('/api/admin/commissions/hotels/10/settle')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ amount: 500, settlementRef: 'BANK-REF-101' });
      expect(overRes.status).toBe(400);

      // Duplicate settlementRef check
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          hotel: { findUnique: vi.fn().mockResolvedValue({ id: 10, deletedAt: null }) },
          platformFeeRecord: {
            findFirst: vi.fn().mockResolvedValue({ id: 1 }),
          },
        });
      });

      const dupRes = await request(app)
        .post('/api/admin/commissions/hotels/10/settle')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ amount: 100, settlementRef: 'BANK-REF-100' });
      expect(dupRes.status).toBe(409);
    });

    it('rejects unauthorized settlement and waiver attempts (403) and logs waiver audit', async () => {
      setupAuthMock();

      const mgrSettle = await request(app)
        .post('/api/admin/commissions/hotels/10/settle')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ amount: 100, settlementRef: 'MGR-TRY' });
      expect(mgrSettle.status).toBe(403);

      const mgrWaive = await request(app)
        .patch('/api/admin/commissions/1/waive')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({ reason: 'Unauthorized waive' });
      expect(mgrWaive.status).toBe(403);

      const auditMock = vi.fn().mockResolvedValue({ id: 2 });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          platformFeeRecord: {
            findUnique: vi.fn().mockResolvedValue({
              id: 1,
              feeAmount: 100,
              status: FeeSettlementStatus.PENDING,
            }),
            update: vi.fn().mockResolvedValue({
              id: 1,
              status: FeeSettlementStatus.WAIVED,
              notes: 'Promotional launch waiver',
            }),
          },
          auditLog: { create: auditMock },
        });
      });

      const waiveRes = await request(app)
        .patch('/api/admin/commissions/1/waive')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({ reason: 'Promotional launch waiver' });

      expect(waiveRes.status).toBe(200);
      expect(waiveRes.body.data.status).toBe(FeeSettlementStatus.WAIVED);
      expect(auditMock).toHaveBeenCalledTimes(1);
    });
  });
});
