// Additional reservation engine audit tests
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import {
  UserRole,
  StaffPermission,
  BookingType,
  ReservationStatus,
  AllocationMode,
  RoomType,
  BedType,
} from '@prisma/client';
import * as reservationServiceModule from '../services/reservation.service';

const superAdminTokens = TokenUtil.generateTokens({
  userId: 1,
  uuid: 'admin-uuid',
  role: UserRole.SUPER_ADMIN,
});

const hotelManagerTokens = TokenUtil.generateTokens({
  userId: 10,
  uuid: 'mgr-10-uuid',
  role: UserRole.HOTEL_MANAGER,
});

const staffTokens = TokenUtil.generateTokens({
  userId: 11,
  uuid: 'staff-11-uuid',
  role: UserRole.HOTEL_STAFF,
});

const staffNoPermTokens = TokenUtil.generateTokens({
  userId: 13,
  uuid: 'staff-13-uuid',
  role: UserRole.HOTEL_STAFF,
});

const mockUsers: Record<number, any> = {
  1: {
    id: 1,
    uuid: 'admin-uuid',
    email: 'admin@platform.com',
    role: UserRole.SUPER_ADMIN,
    isActive: true,
    deletedAt: null,
    hotelUser: null,
  },
  10: {
    id: 10,
    uuid: 'mgr-10-uuid',
    email: 'manager10@hotel.com',
    role: UserRole.HOTEL_MANAGER,
    isActive: true,
    deletedAt: null,
    hotelUser: { hotelId: 10, permissions: null },
  },
  11: {
    id: 11,
    uuid: 'staff-11-uuid',
    email: 'staff11@hotel.com',
    role: UserRole.HOTEL_STAFF,
    isActive: true,
    deletedAt: null,
    hotelUser: {
      hotelId: 10,
      permissions: [
        StaffPermission.RECORD_RESERVATION,
        StaffPermission.VIEW_RESERVATIONS,
        StaffPermission.MANAGE_CHECKIN,
        StaffPermission.MANAGE_PAYMENTS,
      ],
    },
  },
  13: {
    id: 13,
    uuid: 'staff-13-uuid',
    email: 'staff13@hotel.com',
    role: UserRole.HOTEL_STAFF,
    isActive: true,
    deletedAt: null,
    hotelUser: {
      hotelId: 10,
      permissions: [],
    },
  },
};

const mockHotel = {
  id: 10,
  name: 'Test Hotel',
  slug: 'test-hotel',
  city: 'Jimma',
  isActive: true,
  isApproved: true,
  deletedAt: null,
  contactPhone: '+251911223344',
  contactEmail: 'test@hotel.com',
};

const mockRoom = {
  id: 200,
  hotelId: 10,
  roomNumber: '200',
  roomType: RoomType.DOUBLE,
  floor: 1,
  maxOccupancy: 2,
  basePricePerNight: new Prisma.Decimal(1200),
  allowBedBooking: true,
  isActive: true,
  amenitiesJson: JSON.stringify(['wifi']),
  beds: [
    {
      id: 300,
      roomId: 200,
      label: 'Bed A',
      bedType: BedType.SINGLE,
      pricePerNight: new Prisma.Decimal(500),
      isActive: true,
    },
    {
      id: 301,
      roomId: 200,
      label: 'Bed B',
      bedType: BedType.SINGLE,
      pricePerNight: new Prisma.Decimal(500),
      isActive: true,
    },
  ],
  maintenanceBlocks: [],
  allocations: [],
};

const setupMocks = (options?: {
  maintenanceBlocks?: any[];
  overlappingAllocations?: any[];
  initialStatus?: ReservationStatus;
  bookingType?: BookingType;
}) => {
  vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
    const u = mockUsers[args.where.id];
    return Promise.resolve(u || null) as any;
  });

  vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValue(mockHotel as any);
  vi.spyOn(prisma.hotel, 'findMany').mockResolvedValue([mockHotel] as any);
  vi.spyOn(prisma.room, 'findMany').mockResolvedValue([mockRoom] as any);

  let currentResStatus = options?.initialStatus || ReservationStatus.PENDING_PAYMENT;

  vi.spyOn(prisma.reservation, 'findFirst').mockImplementation(() => {
    return Promise.resolve({
      id: 501,
      hotelId: 10,
      bookingRef: 'JIMM-TEST1234',
      bookingType: options?.bookingType || BookingType.ONLINE,
      status: currentResStatus,
      platformFeeAmount: new Prisma.Decimal(100),
      totalAmount: new Prisma.Decimal(2500),
      expiresAt: new Date(Date.now() + 1800000),
      guests: [{ firstName: 'A', lastName: 'B', isPrimary: true }],
      allocations: [],
    }) as any;
  });

  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
    const mockTx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      hotel: {
        findUnique: vi.fn().mockResolvedValue(mockHotel),
      },
      room: {
        findMany: vi.fn().mockResolvedValue([mockRoom]),
      },
      maintenanceBlock: {
        findMany: vi.fn().mockResolvedValue(options?.maintenanceBlocks || []),
      },
      reservationAllocation: {
        findMany: vi.fn().mockResolvedValue(options?.overlappingAllocations || []),
      },
      reservation: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation((args: any) => {
          return {
            id: 501,
            ...args.data,
            bookingRef: args.data.bookingRef || 'JIMM-TESTBOOK',
            accommodationSubtotal: args.data.accommodationSubtotal,
            platformFeeAmount: args.data.platformFeeAmount,
            totalAmount: args.data.totalAmount,
            guests: args.data.guests?.create || [],
            allocations: args.data.allocations?.create || [],
            hotel: mockHotel,
          };
        }),
        update: vi.fn().mockImplementation((args: any) => {
          currentResStatus = args.data.status;
          return {
            id: args.where.id,
            hotelId: 10,
            status: args.data.status,
            rejectionReason: args.data.rejectionReason,
            cancellationReason: args.data.cancellationReason,
          };
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      platformFeeRecord: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation((args: any) => ({
          id: 1,
          ...args.data,
        })),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 1 }),
      },
    };
    return callback(mockTx);
  });
};

describe('Reservation Engine Additional Audit Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('BED cannot be booked when ENTIRE_ROOM reservation exists', async () => {
    setupMocks({
      overlappingAllocations: [
        {
          id: 1,
          roomId: 200,
          bedId: null,
          allocationMode: AllocationMode.ENTIRE_ROOM,
          checkInDate: new Date('2026-12-01'),
          checkOutDate: new Date('2026-12-05'),
        },
      ],
    });

    const bedRes = await request(app)
      .post('/api/reservations')
      .send({
        hotelId: 10,
        bookingType: BookingType.ONLINE,
        checkInDate: '2026-12-02',
        checkOutDate: '2026-12-04',
        adultCount: 1,
        childCount: 0,
        primaryGuest: { firstName: 'C', lastName: 'D', email: 'c@example.com' },
        allocations: [{ roomId: 200, allocationMode: AllocationMode.BED, bedId: 300 }],
      });

    expect(bedRes.status).toBe(409);
    expect(bedRes.body.message).toContain('reserved as an entire unit');
  });

  it('Back‑to‑back reservations are allowed (check-out equals next check-in)', async () => {
    setupMocks({
      overlappingAllocations: [], // exclusive interval checkIn < checkOut && checkOut > checkIn yields empty for adjacent dates
    });

    const res2 = await request(app)
      .post('/api/reservations')
      .send({
        hotelId: 10,
        bookingType: BookingType.ONLINE,
        checkInDate: '2026-12-05',
        checkOutDate: '2026-12-10',
        adultCount: 2,
        childCount: 0,
        primaryGuest: { firstName: 'G', lastName: 'H', email: 'g@example.com' },
        allocations: [{ roomId: 200, allocationMode: AllocationMode.BED, bedId: 300 }],
      });

    expect(res2.status).toBe(201);
    expect(res2.body.success).toBe(true);
  });

  it('Maintenance block prevents conflicting reservation', async () => {
    setupMocks({
      maintenanceBlocks: [
        {
          id: 1,
          roomId: 200,
          startDate: new Date('2026-12-01'),
          endDate: new Date('2026-12-10'),
        },
      ],
    });

    const res = await request(app)
      .post('/api/reservations')
      .send({
        hotelId: 10,
        bookingType: BookingType.ONLINE,
        checkInDate: '2026-12-03',
        checkOutDate: '2026-12-07',
        adultCount: 1,
        childCount: 0,
        primaryGuest: { firstName: 'I', lastName: 'J', email: 'i@example.com' },
        allocations: [{ roomId: 200, allocationMode: AllocationMode.BED, bedId: 300 }],
      });

    expect(res.status).toBe(409);
    expect(res.body.message).toContain('under scheduled maintenance');
  });

  it('Platform fee amount snapshot obeys booking type rules (ONLINE=100, WALK_IN=0)', async () => {
    setupMocks();

    const online = await request(app)
      .post('/api/reservations')
      .send({
        hotelId: 10,
        bookingType: BookingType.ONLINE,
        checkInDate: '2026-12-01',
        checkOutDate: '2026-12-03',
        adultCount: 2,
        childCount: 0,
        primaryGuest: { firstName: 'K', lastName: 'L', email: 'k@example.com' },
        allocations: [{ roomId: 200, allocationMode: AllocationMode.BED, bedId: 300 }],
      });

    expect(online.status).toBe(201);
    expect(Number(online.body.data.platformFeeAmount)).toBe(100);

    const manual = await request(app)
      .post('/api/hotels/10/reservations/manual')
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({
        bookingType: BookingType.WALK_IN,
        checkInDate: '2026-12-05',
        checkOutDate: '2026-12-07',
        adultCount: 2,
        childCount: 0,
        primaryGuest: { firstName: 'M', lastName: 'N', email: 'm@example.com' },
        allocations: [{ roomId: 200, allocationMode: AllocationMode.BED, bedId: 301 }],
      });

    expect(manual.status).toBe(201);
    expect(Number(manual.body.data.platformFeeAmount)).toBe(0);
  });

  it('Payment verification and confirmation transition work for manual bookings', async () => {
    setupMocks({ initialStatus: ReservationStatus.PENDING_PAYMENT, bookingType: BookingType.WALK_IN });

    // 1. Transition PENDING_PAYMENT -> PENDING_VERIFICATION
    const toVerif = await request(app)
      .patch('/api/hotels/10/reservations/501/status')
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ status: ReservationStatus.PENDING_VERIFICATION });

    expect(toVerif.status).toBe(200);
    expect(toVerif.body.data.status).toBe(ReservationStatus.PENDING_VERIFICATION);

    // 2. Transition PENDING_VERIFICATION -> CONFIRMED
    const toConfirm = await request(app)
      .patch('/api/hotels/10/reservations/501/status')
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ status: ReservationStatus.CONFIRMED });

    expect(toConfirm.status).toBe(200);
    expect(toConfirm.body.data.status).toBe(ReservationStatus.CONFIRMED);
  });

  it('Sweep expired is idempotent and safe', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      const u = mockUsers[args.where.id];
      return Promise.resolve(u || null) as any;
    });

    const now = new Date();
    vi.spyOn(prisma.reservation, 'findMany').mockResolvedValueOnce([
      {
        id: 999,
        bookingRef: 'JIMM-XXXX',
        expiresAt: new Date(now.getTime() - 1000),
        status: ReservationStatus.PENDING_PAYMENT,
      },
    ] as any).mockResolvedValueOnce([] as any);

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      return cb({
        reservation: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        auditLog: {
          create: vi.fn().mockResolvedValue({ id: 1 }),
        },
      });
    });

    const first = await request(app)
      .post('/api/admin/reservations/sweep-expired')
      .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);

    expect(first.status).toBe(200);
    expect(first.body.data.sweptCount).toBe(1);

    const second = await request(app)
      .post('/api/admin/reservations/sweep-expired')
      .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);

    expect(second.status).toBe(200);
    expect(second.body.data.sweptCount).toBe(0);
  });

  it('Unauthorized user cannot invoke sweeper', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      const u = mockUsers[args.where.id];
      return Promise.resolve(u || null) as any;
    });

    const resp = await request(app)
      .post('/api/admin/reservations/sweep-expired')
      .set('Authorization', `Bearer ${staffTokens.accessToken}`);

    expect(resp.status).toBe(403);
  });

  it('Cross‑hotel IDOR is prevented for manual reservation', async () => {
    setupMocks();

    const res = await request(app)
      .post('/api/hotels/20/reservations/manual')
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({
        bookingType: BookingType.WALK_IN,
        checkInDate: '2026-12-01',
        checkOutDate: '2026-12-02',
        adultCount: 1,
        childCount: 0,
        primaryGuest: { firstName: 'Q', lastName: 'R' },
        allocations: [{ roomId: 200, allocationMode: AllocationMode.BED, bedId: 301 }],
      });

    expect(res.status).toBe(403);
    expect(res.body.message).toContain('cannot access another hotel');
  });

  it('Invalid status transition is rejected', async () => {
    setupMocks({ initialStatus: ReservationStatus.PENDING_PAYMENT });

    // Transition directly from PENDING_PAYMENT to CHECKED_IN is invalid
    const invalid = await request(app)
      .patch('/api/hotels/10/reservations/501/status')
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ status: ReservationStatus.CHECKED_IN });

    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toContain('Invalid reservation transition');
  });

  it('Booking reference collision is handled gracefully', async () => {
    setupMocks();

    const findUniqueMock = vi
      .fn()
      .mockResolvedValueOnce({ id: 99 } as any)
      .mockResolvedValueOnce(null as any);

    // Inside transaction, tx.reservation.findUnique returns existing record for first call, then null
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
      const mockTx = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        hotel: { findUnique: vi.fn().mockResolvedValue(mockHotel) },
        room: { findMany: vi.fn().mockResolvedValue([mockRoom]) },
        maintenanceBlock: { findMany: vi.fn().mockResolvedValue([]) },
        reservationAllocation: { findMany: vi.fn().mockResolvedValue([]) },
        reservation: {
          findUnique: findUniqueMock,
          create: vi.fn().mockImplementation((args: any) => ({
            id: 501,
            ...args.data,
            bookingRef: args.data.bookingRef,
            hotel: mockHotel,
            guests: args.data.guests.create,
            allocations: args.data.allocations.create,
          })),
        },
        auditLog: { create: vi.fn().mockResolvedValue({ id: 1 }) },
      };
      return callback(mockTx);
    });

    const res = await request(app)
      .post('/api/reservations')
      .send({
        hotelId: 10,
        bookingType: BookingType.ONLINE,
        checkInDate: '2026-12-01',
        checkOutDate: '2026-12-02',
        adultCount: 1,
        childCount: 0,
        primaryGuest: { firstName: 'U', lastName: 'V', email: 'u@example.com' },
        allocations: [{ roomId: 200, allocationMode: AllocationMode.BED, bedId: 300 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.bookingRef).toMatch(/^JIMM-[A-Z0-9]{8}$/);
    expect(findUniqueMock).toHaveBeenCalled();
  });
});
