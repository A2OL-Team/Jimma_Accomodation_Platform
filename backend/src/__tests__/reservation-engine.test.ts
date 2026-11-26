import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import {
  UserRole,
  StaffPermission,
  BookingType,
  ReservationStatus,
  AllocationMode,
  RoomType,
  BedType,
  Prisma,
} from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';

describe('Stage 17: Reservation and Inventory Engine Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  // Token fixtures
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

  const hotel2ManagerTokens = TokenUtil.generateTokens({
    userId: 20,
    uuid: 'mgr-20-uuid',
    role: UserRole.HOTEL_MANAGER,
  });

  const staffRecordReservationTokens = TokenUtil.generateTokens({
    userId: 11,
    uuid: 'staff-11-uuid',
    role: UserRole.HOTEL_STAFF,
  });

  const staffCheckinTokens = TokenUtil.generateTokens({
    userId: 12,
    uuid: 'staff-12-uuid',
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
    20: {
      id: 20,
      uuid: 'mgr-20-uuid',
      email: 'manager20@hotel.com',
      role: UserRole.HOTEL_MANAGER,
      isActive: true,
      deletedAt: null,
      hotelUser: { hotelId: 20, permissions: null },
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
        permissions: [StaffPermission.RECORD_RESERVATION, StaffPermission.VIEW_RESERVATIONS],
      },
    },
    12: {
      id: 12,
      uuid: 'staff-12-uuid',
      email: 'staff12@hotel.com',
      role: UserRole.HOTEL_STAFF,
      isActive: true,
      deletedAt: null,
      hotelUser: {
        hotelId: 10,
        permissions: [StaffPermission.MANAGE_CHECKIN, StaffPermission.VIEW_RESERVATIONS],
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

  const setupAuthMock = () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      const u = mockUsers[args.where.id];
      return Promise.resolve(u || null) as any;
    });
  };

  // Mock hotel & room fixtures
  const mockHotel = {
    id: 10,
    name: 'Jimma Central Grand Hotel',
    slug: 'jimma-central-grand',
    city: 'Jimma',
    starRating: 4,
    isActive: true,
    isApproved: true,
    deletedAt: null,
    contactPhone: '+251911223344',
    contactEmail: 'central@jimmahotel.com',
  };

  const mockRoom101 = {
    id: 101,
    hotelId: 10,
    roomNumber: '101',
    roomType: RoomType.DOUBLE,
    floor: 1,
    maxOccupancy: 2,
    basePricePerNight: new Prisma.Decimal(1200),
    allowBedBooking: false,
    isActive: true,
    amenitiesJson: JSON.stringify(['wifi', 'ac']),
    beds: [],
    maintenanceBlocks: [],
    allocations: [],
  };

  const mockRoom102 = {
    id: 102,
    hotelId: 10,
    roomNumber: '102',
    roomType: RoomType.TWIN,
    floor: 1,
    maxOccupancy: 2,
    basePricePerNight: new Prisma.Decimal(1000),
    allowBedBooking: true,
    isActive: true,
    amenitiesJson: JSON.stringify(['wifi']),
    beds: [
      {
        id: 201,
        roomId: 102,
        label: 'Bed A',
        bedType: BedType.SINGLE,
        pricePerNight: new Prisma.Decimal(500),
        isActive: true,
      },
      {
        id: 202,
        roomId: 102,
        label: 'Bed B',
        bedType: BedType.SINGLE,
        pricePerNight: new Prisma.Decimal(500),
        isActive: true,
      },
    ],
    maintenanceBlocks: [],
    allocations: [],
  };

  // ---------------------------------------------------------------------------
  // 1. AVAILABILITY SEARCH
  // ---------------------------------------------------------------------------
  describe('GET /api/availability', () => {
    it('should return available rooms and beds for valid dates', async () => {
      vi.spyOn(prisma.hotel, 'findMany').mockResolvedValue([
        {
          ...mockHotel,
          rooms: [mockRoom101, mockRoom102],
        },
      ] as any);

      const res = await request(app).get('/api/availability').query({
        checkIn: '2026-12-01',
        checkOut: '2026-12-03',
        hotelId: 10,
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      const hotelResult = res.body.data[0];
      expect(hotelResult.hotelId).toBe(10);
      expect(hotelResult.nights).toBe(2);
      expect(hotelResult.rooms).toHaveLength(2);

      // Room 101 ENTIRE_ROOM price: 1200 * 2 = 2400
      const r101 = hotelResult.rooms.find((r: any) => r.roomId === 101);
      expect(r101.entireRoomAvailable).toBe(true);
      expect(r101.entireRoomStayPrice).toBe(2400);

      // Room 102 beds stayPrice: 500 * 2 = 1000
      const r102 = hotelResult.rooms.find((r: any) => r.roomId === 102);
      expect(r102.allowBedBooking).toBe(true);
      expect(r102.availableBeds).toHaveLength(2);
      expect(r102.availableBeds[0].stayPrice).toBe(1000);
    });

    it('should reject invalid date range where checkOut <= checkIn', async () => {
      const res = await request(app).get('/api/availability').query({
        checkIn: '2026-12-05',
        checkOut: '2026-12-02',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Validation failed|checkOut must be strictly after checkIn/i);
    });

    it('should exclude room under active maintenance block', async () => {
      const roomUnderMaintenance = {
        ...mockRoom101,
        maintenanceBlocks: [
          {
            id: 1,
            roomId: 101,
            startDate: new Date('2026-12-01'),
            endDate: new Date('2026-12-05'),
          },
        ],
      };

      vi.spyOn(prisma.hotel, 'findMany').mockResolvedValue([
        {
          ...mockHotel,
          rooms: [roomUnderMaintenance],
        },
      ] as any);

      const res = await request(app).get('/api/availability').query({
        checkIn: '2026-12-02',
        checkOut: '2026-12-04',
      });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0); // Room excluded due to maintenance
    });
  });

  // ---------------------------------------------------------------------------
  // 2. ONLINE RESERVATION CREATION (100 ETB FEE & 30-MIN HOLD)
  // ---------------------------------------------------------------------------
  describe('POST /api/reservations (Online Booking)', () => {
    it('should create online reservation with 100 ETB fee, 30m hold, and PENDING_PAYMENT status', async () => {
      // Mock transaction execution
      vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
        const mockTx = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          hotel: {
            findUnique: vi.fn().mockResolvedValue(mockHotel),
          },
          room: {
            findMany: vi.fn().mockResolvedValue([mockRoom101]),
          },
          maintenanceBlock: {
            findMany: vi.fn().mockResolvedValue([]),
          },
          reservationAllocation: {
            findMany: vi.fn().mockResolvedValue([]),
          },
          reservation: {
            findUnique: vi.fn().mockResolvedValue(null), // no collision
            create: vi.fn().mockImplementation((args: any) => ({
              id: 501,
              ...args.data,
              bookingRef: 'JIMM-TESTBOOK',
              guests: args.data.guests.create,
              allocations: args.data.allocations.create,
              hotel: mockHotel,
            })),
          },
          auditLog: {
            create: vi.fn().mockResolvedValue({ id: 1 }),
          },
        };
        return callback(mockTx);
      });

      const res = await request(app)
        .post('/api/reservations')
        .send({
          hotelId: 10,
          checkInDate: '2026-12-01',
          checkOutDate: '2026-12-03', // 2 nights
          adultCount: 2,
          childCount: 0,
          specialRequests: 'Quiet room please',
          primaryGuest: {
            firstName: 'Abebe',
            lastName: 'Bikila',
            email: 'abebe@example.com',
            phone: '+251911000111',
          },
          allocations: [
            {
              roomId: 101,
              allocationMode: AllocationMode.ENTIRE_ROOM,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.bookingType).toBe(BookingType.ONLINE);
      expect(data.status).toBe(ReservationStatus.PENDING_PAYMENT);

      // Financial Snapshot verification:
      // 2 nights * 1200 ETB = 2400 ETB subtotal
      // Platform fee = exactly 100 ETB
      // Total = 2500 ETB
      expect(Number(data.accommodationSubtotal)).toBe(2400);
      expect(Number(data.platformFeeAmount)).toBe(100);
      expect(Number(data.totalAmount)).toBe(2500);

      // Verify hold expiration exists (~30 mins)
      expect(data.expiresAt).toBeDefined();
    });

    it('should reject online reservation if room is already booked (conflict)', async () => {
      vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
        const mockTx = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          hotel: {
            findUnique: vi.fn().mockResolvedValue(mockHotel),
          },
          room: {
            findMany: vi.fn().mockResolvedValue([mockRoom101]),
          },
          maintenanceBlock: {
            findMany: vi.fn().mockResolvedValue([]),
          },
          // Return an existing overlapping allocation
          reservationAllocation: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 99,
                roomId: 101,
                allocationMode: AllocationMode.ENTIRE_ROOM,
                reservation: { id: 400, status: ReservationStatus.CONFIRMED },
              },
            ]),
          },
        };
        return callback(mockTx);
      });

      const res = await request(app)
        .post('/api/reservations')
        .send({
          hotelId: 10,
          checkInDate: '2026-12-01',
          checkOutDate: '2026-12-03',
          adultCount: 1,
          primaryGuest: {
            firstName: 'Kebede',
            lastName: 'Chala',
            email: 'kebede@example.com',
          },
          allocations: [
            {
              roomId: 101,
              allocationMode: AllocationMode.ENTIRE_ROOM,
            },
          ],
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already reserved/i);
    });

    it('should reject BED booking on room that disallows bed bookings', async () => {
      vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
        const mockTx = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          hotel: { findUnique: vi.fn().mockResolvedValue(mockHotel) },
          room: { findMany: vi.fn().mockResolvedValue([mockRoom101]) }, // allowBedBooking = false
          maintenanceBlock: { findMany: vi.fn().mockResolvedValue([]) },
          reservationAllocation: { findMany: vi.fn().mockResolvedValue([]) },
        };
        return callback(mockTx);
      });

      const res = await request(app)
        .post('/api/reservations')
        .send({
          hotelId: 10,
          checkInDate: '2026-12-01',
          checkOutDate: '2026-12-03',
          adultCount: 1,
          primaryGuest: {
            firstName: 'Test',
            lastName: 'User',
            email: 'test@example.com',
          },
          allocations: [
            {
              roomId: 101,
              allocationMode: AllocationMode.BED,
              bedId: 999,
            },
          ],
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/does not support individual bed bookings/i);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. MANUAL RESERVATION CREATION (0 ETB FEE, CONFIRMED, RBAC)
  // ---------------------------------------------------------------------------
  describe('POST /api/hotels/:hotelId/reservations/manual (Manual Staff Booking)', () => {
    it('should create manual WALK_IN reservation with 0 ETB platform fee and immediate CONFIRMED status', async () => {
      setupAuthMock();

      vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
        const mockTx = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          hotel: { findUnique: vi.fn().mockResolvedValue(mockHotel) },
          room: { findMany: vi.fn().mockResolvedValue([mockRoom101]) },
          maintenanceBlock: { findMany: vi.fn().mockResolvedValue([]) },
          reservationAllocation: { findMany: vi.fn().mockResolvedValue([]) },
          reservation: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation((args: any) => ({
              id: 601,
              ...args.data,
              bookingRef: 'JIMM-WALKIN01',
              guests: args.data.guests.create,
              allocations: args.data.allocations.create,
              hotel: mockHotel,
            })),
          },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 2 }) },
        };
        return callback(mockTx);
      });

      const res = await request(app)
        .post('/api/hotels/10/reservations/manual')
        .set('Authorization', `Bearer ${staffRecordReservationTokens.accessToken}`)
        .send({
          bookingType: BookingType.WALK_IN,
          checkInDate: '2026-12-05',
          checkOutDate: '2026-12-06', // 1 night
          adultCount: 1,
          primaryGuest: {
            firstName: 'Walk-in',
            lastName: 'Guest',
            phone: '+251922334455',
          },
          allocations: [
            {
              roomId: 101,
              allocationMode: AllocationMode.ENTIRE_ROOM,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.bookingType).toBe(BookingType.WALK_IN);
      expect(data.status).toBe(ReservationStatus.CONFIRMED);
      expect(Number(data.accommodationSubtotal)).toBe(1200);
      expect(Number(data.platformFeeAmount)).toBe(0); // 0 ETB for manual
      expect(Number(data.totalAmount)).toBe(1200);
      expect(data.expiresAt).toBeNull();
      expect(data.createdById).toBe(11);
      expect(data.confirmedById).toBe(11);
    });

    it('should reject manual booking if staff lacks RECORD_RESERVATION permission', async () => {
      setupAuthMock();

      const res = await request(app)
        .post('/api/hotels/10/reservations/manual')
        .set('Authorization', `Bearer ${staffNoPermTokens.accessToken}`)
        .send({
          bookingType: BookingType.WALK_IN,
          checkInDate: '2026-12-05',
          checkOutDate: '2026-12-06',
          adultCount: 1,
          primaryGuest: { firstName: 'No', lastName: 'Perm' },
          allocations: [{ roomId: 101, allocationMode: AllocationMode.ENTIRE_ROOM }],
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/RECORD_RESERVATION/);
    });

    it('should prevent cross-hotel manual booking (IDOR tenant isolation)', async () => {
      setupAuthMock();

      const res = await request(app)
        .post('/api/hotels/10/reservations/manual')
        .set('Authorization', `Bearer ${hotel2ManagerTokens.accessToken}`) // Hotel 20 manager
        .send({
          bookingType: BookingType.WALK_IN,
          checkInDate: '2026-12-05',
          checkOutDate: '2026-12-06',
          adultCount: 1,
          primaryGuest: { firstName: 'Hacker', lastName: 'Attempt' },
          allocations: [{ roomId: 101, allocationMode: AllocationMode.ENTIRE_ROOM }],
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/cannot access another hotel property/i);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. PUBLIC RESERVATION LOOKUP
  // ---------------------------------------------------------------------------
  describe('GET /api/reservations/lookup', () => {
    it('should return reservation when bookingRef and matching primary guest email match', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue({
        id: 701,
        bookingRef: 'JIMM-LOOKUP01',
        status: ReservationStatus.CONFIRMED,
        hotel: mockHotel,
        guests: [
          {
            id: 1,
            firstName: 'Sara',
            lastName: 'Alemu',
            email: 'sara@example.com',
            phone: '+251911556677',
            isPrimary: true,
          },
        ],
        allocations: [],
        payments: [],
      } as any);

      const res = await request(app).get('/api/reservations/lookup').query({
        bookingRef: 'JIMM-LOOKUP01',
        contact: 'sara@example.com',
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bookingRef).toBe('JIMM-LOOKUP01');
    });

    it('should return 404 when contact does not match reservation', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue({
        id: 701,
        bookingRef: 'JIMM-LOOKUP01',
        guests: [
          {
            id: 1,
            email: 'sara@example.com',
            phone: '+251911556677',
            isPrimary: true,
          },
        ],
      } as any);

      const res = await request(app).get('/api/reservations/lookup').query({
        bookingRef: 'JIMM-LOOKUP01',
        contact: 'stranger@example.com',
      });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. STATUS TRANSITIONS & LIFECYCLE
  // ---------------------------------------------------------------------------
  describe('PATCH /api/hotels/:hotelId/reservations/:id/status', () => {
    it('should transition CONFIRMED to CHECKED_IN with MANAGE_CHECKIN permission', async () => {
      setupAuthMock();

      vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue({
        id: 801,
        hotelId: 10,
        status: ReservationStatus.CONFIRMED,
      } as any);

      vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
        const mockTx = {
          reservation: {
            update: vi.fn().mockResolvedValue({
              id: 801,
              status: ReservationStatus.CHECKED_IN,
              checkedInById: 12,
              checkedInAt: new Date(),
            }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 5 }) },
        };
        return callback(mockTx);
      });

      const res = await request(app)
        .patch('/api/hotels/10/reservations/801/status')
        .set('Authorization', `Bearer ${staffCheckinTokens.accessToken}`) // has MANAGE_CHECKIN
        .send({
          status: ReservationStatus.CHECKED_IN,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe(ReservationStatus.CHECKED_IN);
    });

    it('should reject check-in transition if staff lacks MANAGE_CHECKIN permission', async () => {
      setupAuthMock();

      const res = await request(app)
        .patch('/api/hotels/10/reservations/801/status')
        .set('Authorization', `Bearer ${staffRecordReservationTokens.accessToken}`) // only RECORD/VIEW
        .send({
          status: ReservationStatus.CHECKED_IN,
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/MANAGE_CHECKIN/);
    });

    it('should reject illegal status transition (e.g. from CHECKED_OUT to CONFIRMED)', async () => {
      setupAuthMock();

      vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue({
        id: 802,
        hotelId: 10,
        status: ReservationStatus.CHECKED_OUT,
      } as any);

      const res = await request(app)
        .patch('/api/hotels/10/reservations/802/status')
        .set('Authorization', `Bearer ${hotelManagerTokens.accessToken}`)
        .send({
          status: ReservationStatus.CONFIRMED,
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Invalid reservation transition/i);
    });
  });

  // ---------------------------------------------------------------------------
  // 6. EXPIRED HOLD SWEEPER
  // ---------------------------------------------------------------------------
  describe('POST /api/admin/reservations/sweep-expired', () => {
    it('should sweep expired holds and log audit event', async () => {
      setupAuthMock();

      const pastDate = new Date(Date.now() - 3600 * 1000); // 1 hour ago
      vi.spyOn(prisma.reservation, 'findMany').mockResolvedValue([
        {
          id: 901,
          bookingRef: 'JIMM-EXP01',
          expiresAt: pastDate,
        },
      ] as any);

      vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
        const mockTx = {
          reservation: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
          auditLog: {
            create: vi.fn().mockResolvedValue({ id: 10 }),
          },
        };
        return callback(mockTx);
      });

      const res = await request(app)
        .post('/api/admin/reservations/sweep-expired')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.sweptCount).toBe(1);
      expect(res.body.data.expiredReservationIds).toEqual([901]);
    });

    it('should reject non-superadmin from triggering sweep-expired', async () => {
      setupAuthMock();

      const res = await request(app)
        .post('/api/admin/reservations/sweep-expired')
        .set('Authorization', `Bearer ${hotelManagerTokens.accessToken}`);

      expect(res.status).toBe(403);
    });
  });
});
