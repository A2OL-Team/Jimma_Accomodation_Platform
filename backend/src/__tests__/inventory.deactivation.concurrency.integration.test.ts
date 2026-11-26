// Real-MySQL concurrency integration tests: Inventory deactivation vs Reservation creation
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import {
  AllocationMode,
  BookingType,
  UserRole,
  RoomType,
  BedType,
  StaffPermission,
  ReservationStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ReservationService } from '../services/reservation.service';
import { InventoryService } from '../services/inventory.service';

const HOTEL_ID = 21;
const STAFF_ID = 211;

const baseDate = new Date();
const futureDate = (offsetDays: number): string => {
  const d = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + offsetDays
  );
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const createdReservationIds: number[] = [];
const createdStaffIds: number[] = [];
const createdHotelIds: number[] = [];
const createdRoomIds: number[] = [];
const createdBedIds: number[] = [];

/**
 * Wraps the first prisma.$transaction call so the real MySQL transaction acquires its
 * InnoDB FOR UPDATE lock and stays open until `release()` is called, allowing a
 * second concurrent operation to genuinely block on MySQL row locking.
 */
function holdFirstTransaction() {
  const originalTx = prisma.$transaction.bind(prisma);
  let intercepted = false;
  let resolveLocked!: () => void;
  let resolveRelease!: () => void;

  const lockedPromise = new Promise<void>((res) => {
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
    locked: lockedPromise,
    release: () => resolveRelease(),
    restore: () => spy.mockRestore(),
  };
}

const delay = (ms: number) => new Promise<'timeout'>((res) => setTimeout(() => res('timeout'), ms));

describe('Real-MySQL Inventory Deactivation Concurrency Integration Tests', () => {
  beforeAll(async () => {
    // 1. Verify active database is jimma_accommodation_test_db
    const dbRows = await prisma.$queryRawUnsafe<Array<{ db: string }>>('SELECT DATABASE() AS db');
    const dbName = dbRows[0]?.db;
    if (dbName !== 'jimma_accommodation_test_db') {
      throw new Error(`Unsafe test database "${dbName}"; expected "jimma_accommodation_test_db"`);
    }

    // 2. Seed isolated hotel, rooms (311-316), beds (411-414), and staff (211)
    const existingHotel = await prisma.hotel.findUnique({ where: { id: HOTEL_ID } });
    if (!existingHotel) {
      await prisma.hotel.create({
        data: {
          id: HOTEL_ID,
          name: 'Hotel Deactivation Concurrency',
          slug: 'hotel-deactivation-concurrency',
          city: 'Jimma',
          isActive: true,
          isApproved: true,
        },
      });
      createdHotelIds.push(HOTEL_ID);
    } else if (!existingHotel.isActive || !existingHotel.isApproved || existingHotel.deletedAt !== null) {
      throw new Error(`Pre-existing hotel ${HOTEL_ID} is incompatible for concurrency tests`);
    }

    const roomIds = [311, 312, 313, 314, 315, 316];
    for (const rId of roomIds) {
      const existingRoom = await prisma.room.findUnique({ where: { id: rId } });
      if (!existingRoom) {
        await prisma.room.create({
          data: {
            id: rId,
            hotelId: HOTEL_ID,
            roomNumber: String(rId),
            roomType: RoomType.SINGLE,
            floor: 1,
            maxOccupancy: 2,
            basePricePerNight: 1500,
            allowBedBooking: true,
            isActive: true,
            amenitiesJson: null,
          },
        });
        createdRoomIds.push(rId);
      } else {
        throw new Error(`Room ${rId} already exists; refusing to mutate pre-existing room fixture`);
      }
    }

    const bedSpecs = [
      { id: 411, roomId: 313, label: 'Bed 411' },
      { id: 412, roomId: 314, label: 'Bed 412' },
      { id: 413, roomId: 315, label: 'Bed 413' },
      { id: 414, roomId: 316, label: 'Bed 414' },
    ];
    for (const spec of bedSpecs) {
      const existingBed = await prisma.bed.findUnique({ where: { id: spec.id } });
      if (!existingBed) {
        await prisma.bed.create({
          data: {
            id: spec.id,
            roomId: spec.roomId,
            label: spec.label,
            bedType: BedType.SINGLE,
            pricePerNight: 800,
            isActive: true,
          },
        });
        createdBedIds.push(spec.id);
      } else {
        throw new Error(`Bed ${spec.id} already exists; refusing to mutate pre-existing bed fixture`);
      }
    }

    const existingStaff = await prisma.user.findUnique({ where: { id: STAFF_ID } });
    if (!existingStaff) {
      await prisma.user.create({
        data: {
          id: STAFF_ID,
          role: UserRole.HOTEL_STAFF,
          isActive: true,
          email: `staff${STAFF_ID}@example.com`,
          hotelUser: {
            create: {
              hotelId: HOTEL_ID,
              permissions: [StaffPermission.RECORD_RESERVATION, StaffPermission.UPDATE_AVAILABILITY],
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
    let reservationCleanupOk = false;
    let staffCleanupOk = false;
    let firstError: unknown = null;

    try {
      if (createdReservationIds.length > 0) {
        const ids = createdReservationIds;
        await prisma.reservationAllocation.deleteMany({
          where: { reservationId: { in: ids }, reservation: { hotelId: HOTEL_ID } },
        });
        await prisma.paymentAttempt.deleteMany({
          where: { payment: { reservationId: { in: ids }, reservation: { hotelId: HOTEL_ID } } },
        });
        await prisma.paymentDecisionEvent.deleteMany({
          where: { payment: { reservationId: { in: ids }, reservation: { hotelId: HOTEL_ID } } },
        });
        await prisma.payment.deleteMany({
          where: { reservationId: { in: ids }, reservation: { hotelId: HOTEL_ID } },
        });
        await prisma.platformFeeRecord.deleteMany({
          where: { reservationId: { in: ids }, reservation: { hotelId: HOTEL_ID } },
        });
        await prisma.notification.deleteMany({
          where: { reservationId: { in: ids }, reservation: { hotelId: HOTEL_ID } },
        });
        await prisma.auditLog.deleteMany({
          where: { entityType: 'Reservation', entityId: { in: ids } },
        });
        await prisma.reservation.deleteMany({
          where: { id: { in: ids }, hotelId: HOTEL_ID },
        });
      }
      reservationCleanupOk = true;
    } catch (err) {
      console.error('Reservation cleanup error:', err);
      firstError = err;
    }

    try {
      if (createdStaffIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdStaffIds } } });
      }
      staffCleanupOk = true;
    } catch (err) {
      console.error('Staff cleanup error:', err);
      if (!firstError) firstError = err;
    }

    if (reservationCleanupOk && staffCleanupOk) {
      try {
        if (createdBedIds.length > 0) {
          await prisma.bed.deleteMany({ where: { id: { in: createdBedIds } } });
        }
        if (createdRoomIds.length > 0) {
          await prisma.room.deleteMany({ where: { id: { in: createdRoomIds } } });
        }
        if (createdHotelIds.length > 0) {
          await prisma.hotel.deleteMany({ where: { id: { in: createdHotelIds } } });
        }
      } catch (err) {
        console.error('Fixture cleanup error:', err);
        if (!firstError) firstError = err;
      }
    }

    if (firstError) {
      throw firstError;
    }
  });

  // ==========================================================================
  // 1. Room Deactivation vs Reservation Creation
  // ==========================================================================
  it('Room deactivation Scenario A: reservation acquires room lock first, deactivation blocks and fails (409)', async () => {
    const roomId = 311;
    const hold = holdFirstTransaction();

    const reservationPromise = ReservationService.createManualReservation(HOTEL_ID, STAFF_ID, {
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(1),
      checkOutDate: futureDate(3),
      adultCount: 1,
      childCount: 0,
      primaryGuest: { firstName: 'Test', lastName: 'Guest', isPrimary: true },
      additionalGuests: [],
      allocations: [{ roomId, allocationMode: AllocationMode.ENTIRE_ROOM }],
    });

    await hold.locked;

    const deactivationPromise = InventoryService.setRoomActive(HOTEL_ID, roomId, false);
    const race = await Promise.race([deactivationPromise.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout'); // Proves deactivation genuinely waited on MySQL FOR UPDATE lock

    hold.release();

    const reservation = await reservationPromise;
    createdReservationIds.push(reservation.id);
    expect(reservation.status).toBe(ReservationStatus.CONFIRMED);

    await expect(deactivationPromise).rejects.toMatchObject({
      statusCode: 409,
    });

    const roomAfter = await prisma.room.findUniqueOrThrow({ where: { id: roomId } });
    expect(roomAfter.isActive).toBe(true);
  });

  it('Room deactivation Scenario B: deactivation acquires room lock first, reservation waits and fails (400)', async () => {
    const roomId = 312;
    const hold = holdFirstTransaction();

    const deactivationPromise = InventoryService.setRoomActive(HOTEL_ID, roomId, false);
    await hold.locked;

    const reservationPromise = ReservationService.createManualReservation(HOTEL_ID, STAFF_ID, {
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(1),
      checkOutDate: futureDate(3),
      adultCount: 1,
      childCount: 0,
      primaryGuest: { firstName: 'Test', lastName: 'Guest', isPrimary: true },
      additionalGuests: [],
      allocations: [{ roomId, allocationMode: AllocationMode.ENTIRE_ROOM }],
    });

    const race = await Promise.race([reservationPromise.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout'); // Proves reservation waited on MySQL FOR UPDATE lock

    hold.release();

    const deactivatedRoom = await deactivationPromise;
    expect(deactivatedRoom.isActive).toBe(false);

    await expect(reservationPromise).rejects.toMatchObject({
      statusCode: 400,
    });

    const allocCount = await prisma.reservationAllocation.count({ where: { roomId } });
    expect(allocCount).toBe(0);
  });

  // ==========================================================================
  // 2. Bed Deactivation vs BED Reservation Creation
  // ==========================================================================
  it('Bed vs BED reservation (reservation wins): bed deactivation waits and fails (409)', async () => {
    const roomId = 313;
    const bedId = 411;
    const hold = holdFirstTransaction();

    const reservationPromise = ReservationService.createManualReservation(HOTEL_ID, STAFF_ID, {
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(5),
      checkOutDate: futureDate(7),
      adultCount: 1,
      childCount: 0,
      primaryGuest: { firstName: 'Bed', lastName: 'Winner', isPrimary: true },
      additionalGuests: [],
      allocations: [{ roomId, allocationMode: AllocationMode.BED, bedId }],
    });

    await hold.locked;

    const bedDeactPromise = InventoryService.updateBed(HOTEL_ID, roomId, bedId, { isActive: false });
    const race = await Promise.race([bedDeactPromise.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout');

    hold.release();

    const reservation = await reservationPromise;
    createdReservationIds.push(reservation.id);
    expect(reservation.status).toBe(ReservationStatus.CONFIRMED);

    await expect(bedDeactPromise).rejects.toMatchObject({
      statusCode: 409,
    });

    const bedAfter = await prisma.bed.findUniqueOrThrow({ where: { id: bedId } });
    expect(bedAfter.isActive).toBe(true);
  });

  it('Bed vs BED reservation (bed deactivation wins): reservation waits and fails (400)', async () => {
    const roomId = 314;
    const bedId = 412;
    const hold = holdFirstTransaction();

    const bedDeactPromise = InventoryService.updateBed(HOTEL_ID, roomId, bedId, { isActive: false });
    await hold.locked;

    const reservationPromise = ReservationService.createManualReservation(HOTEL_ID, STAFF_ID, {
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(5),
      checkOutDate: futureDate(7),
      adultCount: 1,
      childCount: 0,
      primaryGuest: { firstName: 'Bed', lastName: 'Loser', isPrimary: true },
      additionalGuests: [],
      allocations: [{ roomId, allocationMode: AllocationMode.BED, bedId }],
    });

    const race = await Promise.race([reservationPromise.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout');

    hold.release();

    const updatedBed = await bedDeactPromise;
    expect(updatedBed.isActive).toBe(false);

    await expect(reservationPromise).rejects.toMatchObject({
      statusCode: 400,
    });

    const allocCount = await prisma.reservationAllocation.count({ where: { roomId, bedId } });
    expect(allocCount).toBe(0);
  });

  // ==========================================================================
  // 3. Bed Deactivation vs ENTIRE_ROOM Reservation Creation
  // ==========================================================================
  it('Bed vs ENTIRE_ROOM (entire-room wins): bed deactivation waits and fails (409)', async () => {
    const roomId = 315;
    const bedId = 413;
    const hold = holdFirstTransaction();

    const reservationPromise = ReservationService.createManualReservation(HOTEL_ID, STAFF_ID, {
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(9),
      checkOutDate: futureDate(11),
      adultCount: 1,
      childCount: 0,
      primaryGuest: { firstName: 'Room', lastName: 'Winner', isPrimary: true },
      additionalGuests: [],
      allocations: [{ roomId, allocationMode: AllocationMode.ENTIRE_ROOM }],
    });

    await hold.locked;

    const bedDeactPromise = InventoryService.updateBed(HOTEL_ID, roomId, bedId, { isActive: false });
    const race = await Promise.race([bedDeactPromise.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout');

    hold.release();

    const reservation = await reservationPromise;
    createdReservationIds.push(reservation.id);
    expect(reservation.status).toBe(ReservationStatus.CONFIRMED);

    await expect(bedDeactPromise).rejects.toMatchObject({
      statusCode: 409,
    });

    const bedAfter = await prisma.bed.findUniqueOrThrow({ where: { id: bedId } });
    expect(bedAfter.isActive).toBe(true);
  });

  it('Bed vs ENTIRE_ROOM (bed deactivation wins): BOTH serialize on room lock and ENTIRE_ROOM succeeds per business rules', async () => {
    const roomId = 316;
    const bedId = 414;
    const hold = holdFirstTransaction();

    const bedDeactPromise = InventoryService.updateBed(HOTEL_ID, roomId, bedId, { isActive: false });
    await hold.locked;

    const reservationPromise = ReservationService.createManualReservation(HOTEL_ID, STAFF_ID, {
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(9),
      checkOutDate: futureDate(11),
      adultCount: 1,
      childCount: 0,
      primaryGuest: { firstName: 'Room', lastName: 'AfterBedDeact', isPrimary: true },
      additionalGuests: [],
      allocations: [{ roomId, allocationMode: AllocationMode.ENTIRE_ROOM }],
    });

    const race = await Promise.race([reservationPromise.catch(() => 'done'), delay(80)]);
    expect(race).toBe('timeout'); // Proves ENTIRE_ROOM reservation genuinely waited on same room lock

    hold.release();

    const updatedBed = await bedDeactPromise;
    expect(updatedBed.isActive).toBe(false);

    const reservation = await reservationPromise;
    createdReservationIds.push(reservation.id);
    expect(reservation.status).toBe(ReservationStatus.CONFIRMED);

    const allocCount = await prisma.reservationAllocation.count({
      where: { roomId, allocationMode: AllocationMode.ENTIRE_ROOM },
    });
    expect(allocCount).toBe(1);
  });
});
