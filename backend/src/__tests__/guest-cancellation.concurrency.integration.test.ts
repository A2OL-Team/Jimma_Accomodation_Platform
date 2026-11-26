// Real-MySQL concurrency integration tests: Guest Cancellation vs Payment Verification
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import {
  BookingType,
  HotelPaymentProvider,
  PaymentMethod,
  PaymentStatus,
  ReservationStatus,
  RoomType,
  StaffPermission,
  UserRole,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ReservationService } from '../services/reservation.service';
import { PaymentService } from '../services/payment.service';

const HOTEL_ID = 22;
const ROOM_ID = 321;
const STAFF_ID = 221;
const ACCOUNT_ID = 521;

const createdReservationIds: number[] = [];
const createdPaymentIds: number[] = [];
const createdStaffIds: number[] = [];
const createdAccountIds: number[] = [];
const createdRoomIds: number[] = [];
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
    restore: () => spy.mockRestore(),
  };
}

const delay = (ms: number) => new Promise<'timeout'>((res) => setTimeout(() => res('timeout'), ms));

describe('Real-MySQL Guest Cancellation vs Payment Verification Concurrency Tests', () => {
  beforeAll(async () => {
    const dbRows = await prisma.$queryRawUnsafe<Array<{ db: string }>>('SELECT DATABASE() AS db');
    if (dbRows[0]?.db !== 'jimma_accommodation_test_db') {
      throw new Error(`Unsafe test DB "${dbRows[0]?.db}"`);
    }

    if (!(await prisma.hotel.findUnique({ where: { id: HOTEL_ID } }))) {
      await prisma.hotel.create({
        data: {
          id: HOTEL_ID,
          name: 'Hotel Cancel Race',
          slug: 'hotel-cancel-race',
          city: 'Jimma',
          isActive: true,
          isApproved: true,
        },
      });
      createdHotelIds.push(HOTEL_ID);
    }

    if (!(await prisma.room.findUnique({ where: { id: ROOM_ID } }))) {
      await prisma.room.create({
        data: {
          id: ROOM_ID,
          hotelId: HOTEL_ID,
          roomNumber: '321',
          roomType: RoomType.SINGLE,
          floor: 1,
          maxOccupancy: 2,
          basePricePerNight: 1500,
          allowBedBooking: false,
          isActive: true,
        },
      });
      createdRoomIds.push(ROOM_ID);
    }

    if (!(await prisma.hotelPaymentAccount.findUnique({ where: { id: ACCOUNT_ID } }))) {
      await prisma.hotelPaymentAccount.create({
        data: {
          id: ACCOUNT_ID,
          hotelId: HOTEL_ID,
          provider: HotelPaymentProvider.TELEBIRR,
          accountName: 'Cancel Race Account',
          accountNumber: '0911999521',
          isActive: true,
        },
      });
      createdAccountIds.push(ACCOUNT_ID);
    }

    if (!(await prisma.user.findUnique({ where: { id: STAFF_ID } }))) {
      await prisma.user.create({
        data: {
          id: STAFF_ID,
          role: UserRole.HOTEL_STAFF,
          isActive: true,
          email: `staff${STAFF_ID}@example.com`,
          hotelUser: {
            create: {
              hotelId: HOTEL_ID,
              permissions: [StaffPermission.MANAGE_PAYMENTS],
            },
          },
        },
      });
      createdStaffIds.push(STAFF_ID);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    const resIds = createdReservationIds;
    if (resIds.length > 0) {
      await prisma.reservationAllocation.deleteMany({
        where: { reservationId: { in: resIds }, reservation: { hotelId: HOTEL_ID } },
      });
      await prisma.paymentAttempt.deleteMany({
        where: { payment: { reservationId: { in: resIds }, reservation: { hotelId: HOTEL_ID } } },
      });
      await prisma.paymentDecisionEvent.deleteMany({
        where: { payment: { reservationId: { in: resIds }, reservation: { hotelId: HOTEL_ID } } },
      });
      await prisma.payment.deleteMany({
        where: { reservationId: { in: resIds }, reservation: { hotelId: HOTEL_ID } },
      });
      await prisma.platformFeeRecord.deleteMany({
        where: { reservationId: { in: resIds }, reservation: { hotelId: HOTEL_ID } },
      });
      await prisma.auditLog.deleteMany({
        where: { entityType: 'Reservation', entityId: { in: resIds } },
      });
      if (createdPaymentIds.length > 0) {
        await prisma.auditLog.deleteMany({
          where: { entityType: 'Payment', entityId: { in: createdPaymentIds } },
        });
      }
      await prisma.reservation.deleteMany({
        where: { id: { in: resIds }, hotelId: HOTEL_ID },
      });
    }
    if (createdStaffIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdStaffIds } } });
    }
    if (createdAccountIds.length > 0) {
      await prisma.hotelPaymentAccount.deleteMany({ where: { id: { in: createdAccountIds } } });
    }
    if (createdRoomIds.length > 0) {
      await prisma.room.deleteMany({ where: { id: { in: createdRoomIds } } });
    }
    if (createdHotelIds.length > 0) {
      await prisma.hotel.deleteMany({ where: { id: { in: createdHotelIds } } });
    }
  });

  async function seedPendingVerificationBooking(suffix: string, checkIn: string, checkOut: string) {
    const res = await prisma.reservation.create({
      data: {
        hotelId: HOTEL_ID,
        bookingRef: `JIMM-RACE${suffix}`,
        bookingType: BookingType.ONLINE,
        checkInDate: new Date(checkIn),
        checkOutDate: new Date(checkOut),
        nights: 2,
        adultCount: 1,
        childCount: 0,
        status: ReservationStatus.PENDING_VERIFICATION,
        accommodationSubtotal: 3000,
        platformFeeAmount: 100,
        totalAmount: 3100,
        guests: {
          create: [{ firstName: 'Race', lastName: 'Guest', email: `race${suffix}@example.com`, isPrimary: true }],
        },
        payments: {
          create: [
            {
              paymentAccountId: ACCOUNT_ID,
              amount: 3100,
              method: PaymentMethod.TELEBIRR,
              status: PaymentStatus.PENDING,
              referenceNumber: `REF-RACE-${suffix}`,
            },
          ],
        },
      },
      include: { payments: true },
    });
    createdReservationIds.push(res.id);
    createdPaymentIds.push(res.payments[0].id);
    return { reservation: res, payment: res.payments[0], contact: `race${suffix}@example.com` };
  }

  it('Cancellation wins race: verifyPayment waits on reservation lock and fails (400)', async () => {
    const { reservation, payment, contact } = await seedPendingVerificationBooking('A1', '2027-02-01', '2027-02-03');
    const hold = holdFirstTransaction();

    const cancelPromise = ReservationService.cancelGuestReservation(reservation.bookingRef, {
      contact,
      cancellationReason: 'Cancelled first',
    });
    await hold.locked;

    const verifyPromise = PaymentService.verifyPayment(HOTEL_ID, payment.id, STAFF_ID, {});
    const race = await Promise.race([verifyPromise.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout');

    hold.release();

    const cancelled = await cancelPromise;
    expect(cancelled.status).toBe(ReservationStatus.CANCELLED);

    await expect(verifyPromise).rejects.toMatchObject({ statusCode: 400 });

    const feeCount = await prisma.platformFeeRecord.count({ where: { reservationId: reservation.id } });
    expect(feeCount).toBe(0);
  });

  it('Payment verification wins race: cancelGuestReservation waits on lock, preserves verified payment & fee', async () => {
    const { reservation, payment, contact } = await seedPendingVerificationBooking('B1', '2027-02-05', '2027-02-07');
    const hold = holdFirstTransaction();

    const verifyPromise = PaymentService.verifyPayment(HOTEL_ID, payment.id, STAFF_ID, {});
    await hold.locked;

    const cancelPromise = ReservationService.cancelGuestReservation(reservation.bookingRef, {
      contact,
      cancellationReason: 'Cancelled after verify',
    });
    const race = await Promise.race([cancelPromise.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout');

    hold.release();

    const verified = await verifyPromise;
    expect(verified.payment.status).toBe(PaymentStatus.VERIFIED);

    const cancelled = await cancelPromise;
    expect(cancelled.status).toBe(ReservationStatus.CANCELLED);
    expect(cancelled.refundPolicyNote).toContain('not automatically refunded');

    const paymentAfter = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(paymentAfter.status).toBe(PaymentStatus.VERIFIED);
  });
});
