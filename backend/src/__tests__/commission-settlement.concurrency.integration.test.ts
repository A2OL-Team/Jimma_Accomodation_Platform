// Real-MySQL concurrency integration tests: Commission Settlement Serialization
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { BookingType, FeeSettlementStatus, ReservationStatus, UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { CommissionService } from '../services/commission.service';

const HOTEL_ID = 23;
const ADMIN_ID = 231;

const createdReservationIds: number[] = [];
const createdFeeIds: number[] = [];
const createdUserIds: number[] = [];
const createdHotelIds: number[] = [];

function holdFirstTransaction() {
  const originalTx = prisma.$transaction.bind(prisma);
  let intercepted = false;
  let resolveLocked!: () => void;
  let resolveRelease!: () => void;

  const locked = new Promise<void>((res) => {
    resolveLocked = res;
  });
  const releasePromise = new Promise<void>((res) => {
    resolveRelease = res;
  });

  const spy = vi
    .spyOn(prisma, '$transaction')
    .mockImplementation((async (fnOrArray: any, options?: any) => {
      if (!intercepted && typeof fnOrArray === 'function') {
        intercepted = true;
        return originalTx(async (tx: any) => {
          const result = await fnOrArray(tx);
          resolveLocked();
          await releasePromise;
          return result;
        }, options);
      }
      return originalTx(fnOrArray, options);
    }) as any);

  return {
    locked,
    release: () => resolveRelease(),
  };
}

const delay = (ms: number) => new Promise<'timeout'>((res) => setTimeout(() => res('timeout'), ms));

describe('Real-MySQL Commission Settlement Concurrency Integration Tests', () => {
  beforeAll(async () => {
    const dbRows = await prisma.$queryRawUnsafe<Array<{ db: string }>>('SELECT DATABASE() AS db');
    if (dbRows[0]?.db !== 'jimma_accommodation_test_db') {
      throw new Error(`Unsafe test DB "${dbRows[0]?.db}"`);
    }

    if (!(await prisma.hotel.findUnique({ where: { id: HOTEL_ID } }))) {
      await prisma.hotel.create({
        data: {
          id: HOTEL_ID,
          name: 'Hotel Settlement Concurrency',
          slug: 'hotel-settlement-concurrency',
          city: 'Jimma',
          isActive: true,
          isApproved: true,
        },
      });
      createdHotelIds.push(HOTEL_ID);
    }

    if (!(await prisma.user.findUnique({ where: { id: ADMIN_ID } }))) {
      await prisma.user.create({
        data: {
          id: ADMIN_ID,
          role: UserRole.SUPER_ADMIN,
          isActive: true,
          email: `admin${ADMIN_ID}@example.com`,
        },
      });
      createdUserIds.push(ADMIN_ID);
    }

    for (const suffix of ['C1', 'C2', 'C3', 'C4']) {
      const res = await prisma.reservation.create({
        data: {
          hotelId: HOTEL_ID,
          bookingRef: `JIMM-FEE${suffix}`,
          bookingType: BookingType.ONLINE,
          checkInDate: new Date('2027-03-01'),
          checkOutDate: new Date('2027-03-02'),
          nights: 1,
          adultCount: 1,
          childCount: 0,
          status: ReservationStatus.CONFIRMED,
          accommodationSubtotal: 1500,
          platformFeeAmount: 100,
          totalAmount: 1600,
          platformFeeRecord: {
            create: {
              hotelId: HOTEL_ID,
              feeAmount: 100,
              currency: 'ETB',
              status: FeeSettlementStatus.PENDING,
            },
          },
        },
        include: { platformFeeRecord: true },
      });
      createdReservationIds.push(res.id);
      if (res.platformFeeRecord) createdFeeIds.push(res.platformFeeRecord.id);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (createdFeeIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { entityType: 'PlatformFeeRecord', entityId: { in: createdFeeIds } },
      });
      await prisma.platformFeeRecord.deleteMany({
        where: { id: { in: createdFeeIds }, hotelId: HOTEL_ID },
      });
    }
    if (createdReservationIds.length > 0) {
      await prisma.reservation.deleteMany({
        where: { id: { in: createdReservationIds }, hotelId: HOTEL_ID },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdHotelIds.length > 0) {
      await prisma.hotel.deleteMany({ where: { id: { in: createdHotelIds } } });
    }
  });

  it('Partial settlement settles exact subset of PENDING records and leaves remaining PENDING', async () => {
    const partialIds = createdFeeIds.slice(0, 2);
    const result = await CommissionService.settleHotelCommissions(HOTEL_ID, ADMIN_ID, {
      amount: 200,
      settlementRef: 'PARTIAL-STL-001',
      feeRecordIds: partialIds,
      notes: 'Partial settlement batch 1',
    });

    expect(result.settledCount).toBe(2);
    expect(result.settledAmount).toBe(200);
    expect(result.remainingPendingBalance).toBe(200);

    const remainingCount = await prisma.platformFeeRecord.count({
      where: { hotelId: HOTEL_ID, status: FeeSettlementStatus.PENDING },
    });
    expect(remainingCount).toBe(2);
  });

  it('Concurrent settlement attempts serialize via MySQL FOR UPDATE; second attempt fails (409)', async () => {
    const hold = holdFirstTransaction();

    const firstSettle = CommissionService.settleHotelCommissions(HOTEL_ID, ADMIN_ID, {
      amount: 200,
      settlementRef: 'FINAL-STL-002',
    });
    await hold.locked;

    const secondSettle = CommissionService.settleHotelCommissions(HOTEL_ID, ADMIN_ID, {
      amount: 200,
      settlementRef: 'FINAL-STL-003',
    });

    const race = await Promise.race([secondSettle.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout'); // Proves second settlement waited on MySQL FOR UPDATE lock

    hold.release();

    const settled = await firstSettle;
    expect(settled.settledCount).toBe(2);
    expect(settled.remainingPendingBalance).toBe(0);

    await expect(secondSettle).rejects.toMatchObject({ statusCode: 409 });

    const pendingAfter = await prisma.platformFeeRecord.count({
      where: { hotelId: HOTEL_ID, status: FeeSettlementStatus.PENDING },
    });
    expect(pendingAfter).toBe(0);
  });
});
