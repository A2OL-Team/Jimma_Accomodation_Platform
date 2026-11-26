// Real-MySQL integration tests: Hotel occupancy/availability & reporting aggregations
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  AllocationMode,
  BedType,
  BookingType,
  FeeSettlementStatus,
  ReservationStatus,
  RoomType,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ReportingService } from '../services/reporting.service';

const HOTEL_ID = 24;
const createdReservationIds: number[] = [];
const createdRoomIds: number[] = [];
const createdBedIds: number[] = [];
const createdBlockIds: number[] = [];
const createdHotelIds: number[] = [];

describe('Real-MySQL Reporting & Occupancy Aggregation Integration Tests', () => {
  beforeAll(async () => {
    const dbRows = await prisma.$queryRawUnsafe<Array<{ db: string }>>('SELECT DATABASE() AS db');
    if (dbRows[0]?.db !== 'jimma_accommodation_test_db') {
      throw new Error(`Unsafe test DB "${dbRows[0]?.db}"`);
    }

    if (!(await prisma.hotel.findUnique({ where: { id: HOTEL_ID } }))) {
      await prisma.hotel.create({
        data: {
          id: HOTEL_ID,
          name: 'Hotel Reporting Integration',
          slug: 'hotel-reporting-integration',
          city: 'Jimma',
          isActive: true,
          isApproved: true,
        },
      });
      createdHotelIds.push(HOTEL_ID);
    }

    // Room 341: active, ENTIRE_ROOM booked
    // Room 342: active, allowBedBooking, 2 beds (441 booked, 442 free)
    // Room 343: active, under maintenance
    // Room 344: inactive
    const roomSpecs = [
      { id: 341, roomNumber: '341', allowBedBooking: false, isActive: true },
      { id: 342, roomNumber: '342', allowBedBooking: true, isActive: true },
      { id: 343, roomNumber: '343', allowBedBooking: false, isActive: true },
      { id: 344, roomNumber: '344', allowBedBooking: false, isActive: false },
    ];
    for (const r of roomSpecs) {
      await prisma.room.create({
        data: {
          id: r.id,
          hotelId: HOTEL_ID,
          roomNumber: r.roomNumber,
          roomType: RoomType.SINGLE,
          floor: 1,
          maxOccupancy: 2,
          basePricePerNight: 1500,
          allowBedBooking: r.allowBedBooking,
          isActive: r.isActive,
        },
      });
      createdRoomIds.push(r.id);
    }

    for (const bId of [441, 442]) {
      await prisma.bed.create({
        data: {
          id: bId,
          roomId: 342,
          label: `Bed ${bId}`,
          bedType: BedType.SINGLE,
          pricePerNight: 800,
          isActive: true,
        },
      });
      createdBedIds.push(bId);
    }

    const block = await prisma.maintenanceBlock.create({
      data: {
        hotelId: HOTEL_ID,
        roomId: 343,
        startDate: new Date('2027-04-01'),
        endDate: new Date('2027-04-05'),
        reason: 'Painting',
      },
    });
    createdBlockIds.push(block.id);

    // 1. CONFIRMED ENTIRE_ROOM on 341 (2027-04-02 to 2027-04-04)
    const r1 = await prisma.reservation.create({
      data: {
        hotelId: HOTEL_ID,
        bookingRef: 'JIMM-RPT001',
        bookingType: BookingType.ONLINE,
        checkInDate: new Date('2027-04-02'),
        checkOutDate: new Date('2027-04-04'),
        nights: 2,
        adultCount: 1,
        childCount: 0,
        status: ReservationStatus.CONFIRMED,
        accommodationSubtotal: 3000,
        platformFeeAmount: 100,
        totalAmount: 3100,
        allocations: {
          create: [
            {
              allocationMode: AllocationMode.ENTIRE_ROOM,
              roomId: 341,
              checkInDate: new Date('2027-04-02'),
              checkOutDate: new Date('2027-04-04'),
              nights: 2,
              unitPrice: 1500,
              lineTotal: 3000,
            },
          ],
        },
        platformFeeRecord: {
          create: {
            hotelId: HOTEL_ID,
            feeAmount: 100,
            currency: 'ETB',
            status: FeeSettlementStatus.PENDING,
          },
        },
      },
    });
    createdReservationIds.push(r1.id);

    // 2. CHECKED_IN BED 441 on 342 (2027-04-02 to 2027-04-04)
    const r2 = await prisma.reservation.create({
      data: {
        hotelId: HOTEL_ID,
        bookingRef: 'JIMM-RPT002',
        bookingType: BookingType.WALK_IN,
        checkInDate: new Date('2027-04-02'),
        checkOutDate: new Date('2027-04-04'),
        nights: 2,
        adultCount: 1,
        childCount: 0,
        status: ReservationStatus.CHECKED_IN,
        accommodationSubtotal: 1600,
        platformFeeAmount: 0,
        totalAmount: 1600,
        allocations: {
          create: [
            {
              allocationMode: AllocationMode.BED,
              roomId: 342,
              bedId: 441,
              checkInDate: new Date('2027-04-02'),
              checkOutDate: new Date('2027-04-04'),
              nights: 2,
              unitPrice: 800,
              lineTotal: 1600,
            },
          ],
        },
      },
    });
    createdReservationIds.push(r2.id);

    // 3. Expired PENDING_PAYMENT on Bed 442 (must NOT count as reserved!)
    const r3 = await prisma.reservation.create({
      data: {
        hotelId: HOTEL_ID,
        bookingRef: 'JIMM-RPT003',
        bookingType: BookingType.ONLINE,
        checkInDate: new Date('2027-04-02'),
        checkOutDate: new Date('2027-04-04'),
        nights: 2,
        adultCount: 1,
        childCount: 0,
        status: ReservationStatus.PENDING_PAYMENT,
        expiresAt: new Date(Date.now() - 60_000),
        accommodationSubtotal: 1600,
        platformFeeAmount: 100,
        totalAmount: 1700,
        allocations: {
          create: [
            {
              allocationMode: AllocationMode.BED,
              roomId: 342,
              bedId: 442,
              checkInDate: new Date('2027-04-02'),
              checkOutDate: new Date('2027-04-04'),
              nights: 2,
              unitPrice: 800,
              lineTotal: 1600,
            },
          ],
        },
      },
    });
    createdReservationIds.push(r3.id);
  });

  afterAll(async () => {
    if (createdReservationIds.length > 0) {
      await prisma.reservationAllocation.deleteMany({
        where: { reservationId: { in: createdReservationIds } },
      });
      await prisma.platformFeeRecord.deleteMany({
        where: { reservationId: { in: createdReservationIds } },
      });
      await prisma.reservation.deleteMany({
        where: { id: { in: createdReservationIds }, hotelId: HOTEL_ID },
      });
    }
    if (createdBlockIds.length > 0) {
      await prisma.maintenanceBlock.deleteMany({ where: { id: { in: createdBlockIds } } });
    }
    if (createdBedIds.length > 0) {
      await prisma.bed.deleteMany({ where: { id: { in: createdBedIds } } });
    }
    if (createdRoomIds.length > 0) {
      await prisma.room.deleteMany({ where: { id: { in: createdRoomIds } } });
    }
    if (createdHotelIds.length > 0) {
      await prisma.hotel.deleteMany({ where: { id: { in: createdHotelIds } } });
    }
  });

  it('computes accurate room/bed occupancy excluding expired holds, maintenance, and inactive rooms', async () => {
    const stats = await ReportingService.getHotelDashboardStats(HOTEL_ID, {
      startDate: '2027-04-02',
      endDate: '2027-04-03',
    });

    expect(stats.inventory.totalRooms).toBe(4);
    expect(stats.inventory.activeRooms).toBe(3);
    expect(stats.inventory.inactiveRooms).toBe(1);
    expect(stats.inventory.maintenanceRooms).toBe(1);
    expect(stats.inventory.reservedRooms).toBe(2);
    expect(stats.inventory.availableRooms).toBe(0);
    expect(stats.inventory.totalBeds).toBe(2);
    expect(stats.inventory.reservedBeds).toBe(1);
    expect(stats.inventory.availableBeds).toBe(1);
    expect(stats.commissions.pendingBalance).toBe(100);
  });

  it('aggregates reservation report totals accurately from real MySQL', async () => {
    const report = await ReportingService.getReservationReport(
      { page: 1, limit: 20, status: ReservationStatus.CONFIRMED },
      HOTEL_ID
    );

    expect(report.summary.totalReservations).toBe(1);
    expect(report.summary.totalAccommodationSubtotal).toBe(3000);
    expect(report.summary.totalPlatformFee).toBe(100);
    expect(report.summary.totalAmount).toBe(3100);
  });
});
