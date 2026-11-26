// Integration concurrency tests – real MySQL transactions
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import {
  AllocationMode,
  BookingType,
  UserRole,
  RoomType,
  BedType,
  StaffPermission,
  ReservationStatus,
} from '@prisma/client';

// Single base date captured once for all pre-flight and scenario date calculations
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

// Tracking arrays – exactly one declaration each
const createdReservationIds: number[] = [];
const createdStaffIds: number[] = [];
const createdHotelIds: number[] = [];
const createdRoomIds: number[] = [];
const createdBedIds: number[] = [];

// Record reservation IDs immediately after HTTP 201 responses, before assertions
function trackCreatedReservations(
  responses: Array<{ status: number; body?: { data?: { id?: unknown } } }>
): void {
  for (const resp of responses) {
    if (resp.status === 201) {
      const id = resp.body?.data?.id;
      if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
        throw new Error(
          `Expected positive integer reservation ID in HTTP 201 response data.id, got: ${JSON.stringify(resp.body)}`
        );
      }
      createdReservationIds.push(id);
    }
  }
}

// Create or verify a staff user without overwriting pre-existing users
async function ensureStaffUser(id: number, hotelId: number): Promise<void> {
  const existing = await prisma.user.findUnique({
    where: { id },
    include: { hotelUser: true },
  });

  if (!existing) {
    await prisma.user.create({
      data: {
        id,
        role: UserRole.HOTEL_STAFF,
        isActive: true,
        email: `staff${id}@example.com`,
        hotelUser: {
          create: {
            hotelId,
            permissions: [StaffPermission.RECORD_RESERVATION],
          },
        },
      },
    });
    createdStaffIds.push(id);
    return;
  }

  const permissions = Array.isArray(existing.hotelUser?.permissions)
    ? existing.hotelUser.permissions
    : [];
  if (
    existing.role !== UserRole.HOTEL_STAFF ||
    !existing.isActive ||
    existing.deletedAt !== null ||
    existing.hotelUser?.hotelId !== hotelId ||
    !permissions.includes(StaffPermission.RECORD_RESERVATION)
  ) {
    throw new Error(
      `Pre-existing staff user ${id} has incompatible configuration for hotel ${hotelId} concurrency test`
    );
  }
}

// Delete only staff users created during this test run
async function cleanupStaffUsers(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

// Seed and verify required hotel, room, and bed fixtures without overwriting existing records
async function seedAndVerifyFixtures(): Promise<void> {
  const existingHotel = await prisma.hotel.findUnique({ where: { id: 20 } });
  if (!existingHotel) {
    await prisma.hotel.create({
      data: {
        id: 20,
        name: 'Hotel Concurrency',
        slug: 'hotel-concurrency',
        city: 'Jimma',
        isActive: true,
        isApproved: true,
      },
    });
    createdHotelIds.push(20);
  } else if (!existingHotel.isActive || !existingHotel.isApproved || existingHotel.deletedAt !== null) {
    throw new Error(
      `Pre-existing hotel 20 is incompatible (isActive=${existingHotel.isActive}, isApproved=${existingHotel.isApproved}, deletedAt=${existingHotel.deletedAt})`
    );
  }

  const requiredRooms = [
    { id: 301, roomNumber: '301', allowBedBooking: true },
    { id: 302, roomNumber: '302', allowBedBooking: true },
  ];

  for (const roomSpec of requiredRooms) {
    const existingRoom = await prisma.room.findUnique({ where: { id: roomSpec.id } });
    if (!existingRoom) {
      await prisma.room.create({
        data: {
          id: roomSpec.id,
          hotelId: 20,
          roomNumber: roomSpec.roomNumber,
          roomType: RoomType.SINGLE,
          floor: 1,
          maxOccupancy: 2,
          basePricePerNight: 1500,
          allowBedBooking: roomSpec.allowBedBooking,
          isActive: true,
          amenitiesJson: null,
        },
      });
      createdRoomIds.push(roomSpec.id);
    } else if (
      existingRoom.hotelId !== 20 ||
      !existingRoom.isActive ||
      existingRoom.deletedAt !== null ||
      (roomSpec.allowBedBooking && !existingRoom.allowBedBooking)
    ) {
      throw new Error(
        `Pre-existing room ${roomSpec.id} is incompatible (hotelId=${existingRoom.hotelId}, isActive=${existingRoom.isActive}, allowBedBooking=${existingRoom.allowBedBooking}, deletedAt=${existingRoom.deletedAt})`
      );
    }
  }

  const requiredBeds = [
    { id: 401, label: 'Bed A' },
    { id: 402, label: 'Bed B' },
  ];

  for (const bedSpec of requiredBeds) {
    const existingBed = await prisma.bed.findUnique({ where: { id: bedSpec.id } });
    if (!existingBed) {
      await prisma.bed.create({
        data: {
          id: bedSpec.id,
          roomId: 301,
          label: bedSpec.label,
          bedType: BedType.SINGLE,
          pricePerNight: 800,
          isActive: true,
        },
      });
      createdBedIds.push(bedSpec.id);
    } else if (existingBed.roomId !== 301 || !existingBed.isActive) {
      throw new Error(
        `Pre-existing bed ${bedSpec.id} is incompatible (roomId=${existingBed.roomId}, isActive=${existingBed.isActive})`
      );
    }
  }
}

describe('Reservation Concurrency Integration Tests', () => {
  const staffIds = [201, 202];
  let staffAToken: { accessToken: string; refreshToken: string };
  let staffBToken: { accessToken: string; refreshToken: string };

  beforeAll(async () => {
    await seedAndVerifyFixtures();

    // Capture one pre-flight timestamp matching executeReservationTransaction's active-hold check
    const preflightNow = new Date();

    const checkOverlap = async (params: {
      allocationMode: AllocationMode;
      roomId: number;
      bedId?: number;
      checkInDate: string;
      checkOutDate: string;
    }) => {
      const { allocationMode, roomId, bedId, checkInDate, checkOutDate } = params;

      if (allocationMode === AllocationMode.BED && (typeof bedId !== 'number' || !Number.isInteger(bedId) || bedId <= 0)) {
        throw new Error(`Valid bedId is required for BED pre-flight check in room ${roomId}`);
      }

      const overlapping = await prisma.reservationAllocation.findMany({
        where: {
          roomId,
          checkInDate: { lt: new Date(checkOutDate) },
          checkOutDate: { gt: new Date(checkInDate) },
          reservation: {
            hotelId: 20,
            OR: [
              {
                status: {
                  in: [
                    ReservationStatus.CONFIRMED,
                    ReservationStatus.PENDING_VERIFICATION,
                    ReservationStatus.CHECKED_IN,
                  ],
                },
              },
              {
                status: ReservationStatus.PENDING_PAYMENT,
                expiresAt: { gt: preflightNow },
              },
            ],
          },
          ...(allocationMode === AllocationMode.BED
            ? {
                OR: [
                  { allocationMode: AllocationMode.BED, bedId },
                  { allocationMode: AllocationMode.ENTIRE_ROOM },
                ],
              }
            : {}),
        },
      });

      if (overlapping.length > 0) {
        throw new Error(
          `Pre-flight conflict detected for ${allocationMode} in room ${roomId} (${checkInDate}–${checkOutDate})`
        );
      }
    };

    // Scenario A pre-flight
    await checkOverlap({
      allocationMode: AllocationMode.BED,
      roomId: 301,
      bedId: 401,
      checkInDate: futureDate(1),
      checkOutDate: futureDate(3),
    });
    // Scenario B pre-flight
    await checkOverlap({
      allocationMode: AllocationMode.BED,
      roomId: 301,
      bedId: 401,
      checkInDate: futureDate(5),
      checkOutDate: futureDate(7),
    });
    await checkOverlap({
      allocationMode: AllocationMode.BED,
      roomId: 301,
      bedId: 402,
      checkInDate: futureDate(5),
      checkOutDate: futureDate(7),
    });
    // Scenario C pre-flight
    await checkOverlap({
      allocationMode: AllocationMode.BED,
      roomId: 301,
      bedId: 401,
      checkInDate: futureDate(9),
      checkOutDate: futureDate(11),
    });
    await checkOverlap({
      allocationMode: AllocationMode.ENTIRE_ROOM,
      roomId: 302,
      checkInDate: futureDate(9),
      checkOutDate: futureDate(11),
    });
    // Scenario D pre-flight
    await checkOverlap({
      allocationMode: AllocationMode.BED,
      roomId: 301,
      bedId: 401,
      checkInDate: futureDate(13),
      checkOutDate: futureDate(15),
    });
    await checkOverlap({
      allocationMode: AllocationMode.ENTIRE_ROOM,
      roomId: 301,
      checkInDate: futureDate(13),
      checkOutDate: futureDate(15),
    });

    for (const id of staffIds) {
      await ensureStaffUser(id, 20);
    }
    staffAToken = TokenUtil.generateTokens({ userId: 201, uuid: 'staff-a-uuid', role: UserRole.HOTEL_STAFF });
    staffBToken = TokenUtil.generateTokens({ userId: 202, uuid: 'staff-b-uuid', role: UserRole.HOTEL_STAFF });
  });

  afterAll(async () => {
    let reservationCleanupOk = false;
    let staffCleanupOk = false;
    let firstError: unknown = null;

    // Stage 1: Reservation dependency cleanup and reservation deletion
    try {
      if (createdReservationIds.length > 0) {
        const ids = createdReservationIds;
        await prisma.reservationAllocation.deleteMany({
          where: { reservationId: { in: ids }, reservation: { hotelId: 20 } },
        });
        await prisma.paymentAttempt.deleteMany({
          where: { payment: { reservationId: { in: ids }, reservation: { hotelId: 20 } } },
        });
        await prisma.paymentDecisionEvent.deleteMany({
          where: { payment: { reservationId: { in: ids }, reservation: { hotelId: 20 } } },
        });
        await prisma.payment.deleteMany({
          where: { reservationId: { in: ids }, reservation: { hotelId: 20 } },
        });
        await prisma.platformFeeRecord.deleteMany({
          where: { reservationId: { in: ids }, reservation: { hotelId: 20 } },
        });
        await prisma.notification.deleteMany({
          where: { reservationId: { in: ids }, reservation: { hotelId: 20 } },
        });
        await prisma.reservation.deleteMany({
          where: { id: { in: ids }, hotelId: 20 },
        });
      }
      reservationCleanupOk = true;
    } catch (err) {
      console.error('Reservation cleanup error:', err);
      firstError = err;
    }

    // Stage 2: Staff cleanup (always attempted even if reservation cleanup failed)
    try {
      await cleanupStaffUsers(createdStaffIds);
      staffCleanupOk = true;
    } catch (err) {
      console.error('Staff cleanup error:', err);
      if (!firstError) firstError = err;
    }

    // Stage 3: Newly created fixtures (only if both reservation and staff cleanup succeeded)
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

  const mockGuest = { firstName: 'John', lastName: 'Doe' };

  // Scenario A – same bed conflict (one success, one conflict)
  it('Scenario A – same bed conflict, one success one conflict', async () => {
    const payload = {
      hotelId: 20,
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(1),
      checkOutDate: futureDate(3),
      adultCount: 1,
      childCount: 0,
      primaryGuest: mockGuest,
      allocations: [{ roomId: 301, allocationMode: AllocationMode.BED, bedId: 401 }],
    };

    const [a, b] = await Promise.all([
      request(app)
        .post('/api/hotels/20/reservations/manual')
        .set('Cookie', `accessToken=${staffAToken.accessToken}; refreshToken=${staffAToken.refreshToken}`)
        .send(payload),
      request(app)
        .post('/api/hotels/20/reservations/manual')
        .set('Cookie', `accessToken=${staffBToken.accessToken}; refreshToken=${staffBToken.refreshToken}`)
        .send(payload),
    ]);

    trackCreatedReservations([a, b]);

    const success = [a, b].find((r) => r.status === 201);
    const conflict = [a, b].find((r) => r.status === 409);
    expect(success).toBeDefined();
    expect(conflict).toBeDefined();
    expect(success?.body?.data?.bookingRef).toBeTruthy();
  });

  // Scenario B – different beds in same room (both succeed)
  it('Scenario B – different beds in same room, both succeed', async () => {
    const payloadA = {
      hotelId: 20,
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(5),
      checkOutDate: futureDate(7),
      adultCount: 1,
      childCount: 0,
      primaryGuest: mockGuest,
      allocations: [{ roomId: 301, allocationMode: AllocationMode.BED, bedId: 401 }],
    };
    const payloadB = {
      ...payloadA,
      allocations: [{ roomId: 301, allocationMode: AllocationMode.BED, bedId: 402 }],
    };

    const [a, b] = await Promise.all([
      request(app)
        .post('/api/hotels/20/reservations/manual')
        .set('Cookie', `accessToken=${staffAToken.accessToken}; refreshToken=${staffAToken.refreshToken}`)
        .send(payloadA),
      request(app)
        .post('/api/hotels/20/reservations/manual')
        .set('Cookie', `accessToken=${staffBToken.accessToken}; refreshToken=${staffBToken.refreshToken}`)
        .send(payloadB),
    ]);

    trackCreatedReservations([a, b]);

    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.body?.data?.bookingRef).toBeTruthy();
    expect(b.body?.data?.bookingRef).toBeTruthy();
  });

  // Scenario C – bed in room 301 and entire room in room 302 (both succeed)
  it('Scenario C – bed in room 301 and whole room in room 302, both succeed', async () => {
    const bedPayload = {
      hotelId: 20,
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(9),
      checkOutDate: futureDate(11),
      adultCount: 1,
      childCount: 0,
      primaryGuest: mockGuest,
      allocations: [{ roomId: 301, allocationMode: AllocationMode.BED, bedId: 401 }],
    };
    const roomPayload = {
      ...bedPayload,
      allocations: [{ roomId: 302, allocationMode: AllocationMode.ENTIRE_ROOM }],
    };

    const [bedRes, roomRes] = await Promise.all([
      request(app)
        .post('/api/hotels/20/reservations/manual')
        .set('Cookie', `accessToken=${staffAToken.accessToken}; refreshToken=${staffAToken.refreshToken}`)
        .send(bedPayload),
      request(app)
        .post('/api/hotels/20/reservations/manual')
        .set('Cookie', `accessToken=${staffBToken.accessToken}; refreshToken=${staffBToken.refreshToken}`)
        .send(roomPayload),
    ]);

    trackCreatedReservations([bedRes, roomRes]);

    expect(bedRes.status).toBe(201);
    expect(roomRes.status).toBe(201);
    expect(bedRes.body?.data?.bookingRef).toBeTruthy();
    expect(roomRes.body?.data?.bookingRef).toBeTruthy();
  });

  // Scenario D – entire-room vs bed same room (one success, one conflict)
  it('Scenario D – entire-room vs bed same room, one success one conflict', async () => {
    const payloadBed = {
      hotelId: 20,
      bookingType: BookingType.WALK_IN,
      checkInDate: futureDate(13),
      checkOutDate: futureDate(15),
      adultCount: 1,
      childCount: 0,
      primaryGuest: mockGuest,
      allocations: [{ roomId: 301, allocationMode: AllocationMode.BED, bedId: 401 }],
    };
    const payloadRoom = {
      ...payloadBed,
      allocations: [{ roomId: 301, allocationMode: AllocationMode.ENTIRE_ROOM }],
    };

    const [a, b] = await Promise.all([
      request(app)
        .post('/api/hotels/20/reservations/manual')
        .set('Cookie', `accessToken=${staffAToken.accessToken}; refreshToken=${staffAToken.refreshToken}`)
        .send(payloadBed),
      request(app)
        .post('/api/hotels/20/reservations/manual')
        .set('Cookie', `accessToken=${staffBToken.accessToken}; refreshToken=${staffBToken.refreshToken}`)
        .send(payloadRoom),
    ]);

    trackCreatedReservations([a, b]);

    const success = [a, b].find((r) => r.status === 201);
    const conflict = [a, b].find((r) => r.status === 409);
    expect(success).toBeDefined();
    expect(conflict).toBeDefined();
    expect(success?.body?.data?.bookingRef).toBeTruthy();
  });
});
