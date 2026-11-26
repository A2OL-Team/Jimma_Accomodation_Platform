import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { UserRole, StaffPermission, RoomType, BedType, HotelPaymentProvider, Locale } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { storageProvider } from '../lib/storage';
import { TokenUtil } from '../utils/token.util';

describe('Stage 16: Hotel Management and Inventory Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  // Helpers to generate tokens
  const superAdminTokens = TokenUtil.generateTokens({
    userId: 1,
    uuid: 'admin-uuid',
    role: UserRole.SUPER_ADMIN,
  });

  const managerHotel10Tokens = TokenUtil.generateTokens({
    userId: 10,
    uuid: 'mgr-10-uuid',
    role: UserRole.HOTEL_MANAGER,
  });

  const managerHotel20Tokens = TokenUtil.generateTokens({
    userId: 20,
    uuid: 'mgr-20-uuid',
    role: UserRole.HOTEL_MANAGER,
  });

  const staffHotel10InventoryTokens = TokenUtil.generateTokens({
    userId: 11,
    uuid: 'staff-11-uuid',
    role: UserRole.HOTEL_STAFF,
  });

  const staffHotel10ViewPaymentsTokens = TokenUtil.generateTokens({
    userId: 12,
    uuid: 'staff-12-uuid',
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
        permissions: [StaffPermission.UPDATE_AVAILABILITY],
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
        permissions: [StaffPermission.VIEW_PAYMENTS],
      },
    },
  };

  const setupAuthMock = () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      const userId = args.where.id;
      return Promise.resolve(mockUsers[userId] || null) as any;
    });
  };

  // --------------------------------------------------------------------------
  // 1. Hotel Creation Authorization
  // --------------------------------------------------------------------------
  describe('Hotel Creation Authorization', () => {
    it('should allow SUPER_ADMIN to register a new hotel', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce(null); // slug available
      vi.spyOn(prisma.hotel, 'create').mockResolvedValueOnce({
        id: 1,
        uuid: 'hotel-uuid-1',
        name: 'Jimma Central Hotel',
        slug: 'jimma-central',
        city: 'Jimma',
        isApproved: false,
        isActive: true,
      } as any);

      const res = await request(app)
        .post('/api/hotels')
        .set('Authorization', `Bearer ${superAdminTokens.accessToken}`)
        .send({
          name: 'Jimma Central Hotel',
          slug: 'jimma-central',
          city: 'Jimma',
          contactPhone: '+251471112233',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.slug).toBe('jimma-central');
    });

    it('should reject hotel creation by HOTEL_MANAGER with 403', async () => {
      setupAuthMock();

      const res = await request(app)
        .post('/api/hotels')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({
          name: 'Unauthorized Hotel',
          slug: 'unauth-hotel',
          city: 'Jimma',
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toContain('insufficient role privileges');
    });
  });

  // --------------------------------------------------------------------------
  // 2. Hotel Tenant Isolation on Profile Updates
  // --------------------------------------------------------------------------
  describe('Hotel Tenant Isolation', () => {
    it('should allow manager to update their own hotel profile', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({
        id: 10,
        name: 'Hotel Ten',
        slug: 'hotel-ten',
        deletedAt: null,
      } as any);
      vi.spyOn(prisma.hotel, 'update').mockResolvedValueOnce({
        id: 10,
        name: 'Hotel Ten Updated',
        slug: 'hotel-ten',
      } as any);

      const res = await request(app)
        .put('/api/hotels/10')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({
          name: 'Hotel Ten Updated',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should reject Manager of Hotel 10 trying to update Hotel 20 with 403 (IDOR)', async () => {
      setupAuthMock();

      const res = await request(app)
        .put('/api/hotels/20')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({
          name: 'Hacked Hotel Name',
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toContain('cannot access another hotel property');
    });
  });

  // --------------------------------------------------------------------------
  // 3. Room Creation & Ownership Validation
  // --------------------------------------------------------------------------
  describe('Room Creation & Ownership', () => {
    it('should allow authorized staff with UPDATE_AVAILABILITY to create a room', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({
        id: 10,
        deletedAt: null,
      } as any);
      vi.spyOn(prisma.room, 'create').mockResolvedValueOnce({
        id: 101,
        hotelId: 10,
        roomNumber: '101',
        roomType: RoomType.DOUBLE,
        maxOccupancy: 2,
        basePricePerNight: 1200,
        allowBedBooking: false,
        isActive: true,
      } as any);

      const res = await request(app)
        .post('/api/hotels/10/rooms')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          roomNumber: '101',
          roomType: 'DOUBLE',
          maxOccupancy: 2,
          basePricePerNight: 1200,
          allowBedBooking: false,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('should reject room creation with invalid negative price', async () => {
      setupAuthMock();

      const res = await request(app)
        .post('/api/hotels/10/rooms')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          roomNumber: '102',
          roomType: 'SINGLE',
          maxOccupancy: 1,
          basePricePerNight: -50, // Invalid negative price
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(JSON.stringify(res.body.errors)).toContain('positive');
    });

    it('should prevent Manager of Hotel 20 from updating Room in Hotel 10', async () => {
      setupAuthMock();

      const res = await request(app)
        .put('/api/hotels/10/rooms/101')
        .set('Authorization', `Bearer ${managerHotel20Tokens.accessToken}`)
        .send({
          roomNumber: '101-Modified',
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toContain('cannot access another hotel property');
    });
  });

  // --------------------------------------------------------------------------
  // 4. Bed Management & Validation
  // --------------------------------------------------------------------------
  describe('Bed Management', () => {
    it('should reject bed creation if room does not allow bed booking', async () => {
      setupAuthMock();
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 101,
        hotelId: 10,
        allowBedBooking: false, // Bed booking disabled!
      } as any);

      const res = await request(app)
        .post('/api/hotels/10/rooms/101/beds')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          label: 'Bed A',
          bedType: BedType.SINGLE,
          pricePerNight: 400,
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Bed booking is disabled for this room');
    });

    it('should create bed when allowBedBooking is true', async () => {
      setupAuthMock();
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 102,
        hotelId: 10,
        allowBedBooking: true,
      } as any);
      vi.spyOn(prisma.bed, 'findFirst').mockResolvedValueOnce(null); // label not taken
      vi.spyOn(prisma.bed, 'create').mockResolvedValueOnce({
        id: 201,
        roomId: 102,
        label: 'Bed A',
        bedType: BedType.SINGLE,
        pricePerNight: 400,
        isActive: true,
      } as any);

      const res = await request(app)
        .post('/api/hotels/10/rooms/102/beds')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          label: 'Bed A',
          bedType: 'SINGLE',
          pricePerNight: 400,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.label).toBe('Bed A');
    });

    it('should reject duplicate bed label within the same room with 409 Conflict', async () => {
      setupAuthMock();
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 102,
        hotelId: 10,
        allowBedBooking: true,
      } as any);
      vi.spyOn(prisma.bed, 'findFirst').mockResolvedValueOnce({
        id: 201,
        roomId: 102,
        label: 'Bed A',
      } as any); // Duplicate label!

      const res = await request(app)
        .post('/api/hotels/10/rooms/102/beds')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          label: 'Bed A',
          bedType: 'SINGLE',
          pricePerNight: 400,
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toContain('already exists in this room');
    });
  });

  // --------------------------------------------------------------------------
  // 5. Maintenance Block Validation & Overlap Prevention
  // --------------------------------------------------------------------------
  describe('Maintenance Blocks', () => {
    it('should reject maintenance block where startDate >= endDate', async () => {
      setupAuthMock();

      const res = await request(app)
        .post('/api/hotels/10/maintenance')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          roomId: 101,
          startDate: '2026-12-10',
          endDate: '2026-12-05', // endDate before startDate!
          reason: 'Painting',
        });

      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).toContain('Start date must be strictly before end date');
    });

    it('should reject overlapping maintenance blocks for the same room with 409', async () => {
      setupAuthMock();
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 101,
        hotelId: 10,
      } as any);
      vi.spyOn(prisma.maintenanceBlock, 'findFirst').mockResolvedValueOnce({
        id: 1,
        roomId: 101,
        startDate: new Date('2026-12-01'),
        endDate: new Date('2026-12-10'),
      } as any); // Overlap found!

      const res = await request(app)
        .post('/api/hotels/10/maintenance')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          roomId: 101,
          startDate: '2026-12-05',
          endDate: '2026-12-15',
          reason: 'Plumbing',
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toContain('overlaps with the requested date range');
    });

    it('should create maintenance block when dates are valid and non-overlapping', async () => {
      setupAuthMock();
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 101,
        hotelId: 10,
      } as any);
      vi.spyOn(prisma.maintenanceBlock, 'findFirst').mockResolvedValueOnce(null); // No overlap
      vi.spyOn(prisma.maintenanceBlock, 'create').mockResolvedValueOnce({
        id: 2,
        hotelId: 10,
        roomId: 101,
        startDate: new Date('2026-12-20'),
        endDate: new Date('2026-12-25'),
        reason: 'Window replacement',
      } as any);

      const res = await request(app)
        .post('/api/hotels/10/maintenance')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          roomId: 101,
          startDate: '2026-12-20',
          endDate: '2026-12-25',
          reason: 'Window replacement',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // 6. Hotel Payment Accounts & Validation
  // --------------------------------------------------------------------------
  describe('Hotel Payment Accounts', () => {
    it('should reject BANK_TRANSFER payment account if bankName is missing', async () => {
      setupAuthMock();

      const res = await request(app)
        .post('/api/hotels/10/payment-accounts')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({
          provider: HotelPaymentProvider.BANK_TRANSFER,
          accountName: 'Jimma Hotel CBE',
          accountNumber: '1000123456789',
          // bankName omitted!
        });

      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body.errors)).toContain('Bank name is required');
    });

    it('should create Telebirr payment account successfully without bankName', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotelPaymentAccount, 'create').mockResolvedValueOnce({
        id: 1,
        hotelId: 10,
        provider: HotelPaymentProvider.TELEBIRR,
        accountName: 'Hotel Ten Merchant',
        accountNumber: '0911223344',
        bankName: null,
        isActive: true,
      } as any);

      const res = await request(app)
        .post('/api/hotels/10/payment-accounts')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({
          provider: 'TELEBIRR',
          accountName: 'Hotel Ten Merchant',
          accountNumber: '0911223344',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it('should allow staff with VIEW_PAYMENTS to list hotel payment accounts', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotelPaymentAccount, 'findMany').mockResolvedValueOnce([
        {
          id: 1,
          hotelId: 10,
          provider: HotelPaymentProvider.TELEBIRR,
          accountName: 'Hotel Ten Merchant',
        },
      ] as any);

      const res = await request(app)
        .get('/api/hotels/10/payment-accounts')
        .set('Authorization', `Bearer ${staffHotel10ViewPaymentsTokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
    });
  });

  // --------------------------------------------------------------------------
  // 7. Multilingual Translations Management
  // --------------------------------------------------------------------------
  describe('Multilingual Translations', () => {
    it('should allow hotel manager to upsert Amharic and Afaan Oromoo hotel translations', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotelTranslation, 'upsert').mockResolvedValueOnce({
        id: 1,
        hotelId: 10,
        locale: Locale.am,
        name: 'ጅማ ሆቴል',
        description: 'ምርጥ ሆቴል በጅማ ከተማ',
      } as any);

      const res = await request(app)
        .put('/api/hotels/10/translations')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`)
        .send({
          locale: 'am',
          name: 'ጅማ ሆቴል',
          description: 'ምርጥ ሆቴል በጅማ ከተማ',
          amenities: ['ዋይፋይ', 'መኪና ማቆሚያ'],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.locale).toBe('am');
    });

    it('should allow upserting room translations', async () => {
      setupAuthMock();
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 101,
        hotelId: 10,
      } as any);
      vi.spyOn(prisma.roomTranslation, 'upsert').mockResolvedValueOnce({
        id: 1,
        roomId: 101,
        locale: Locale.or,
        name: 'Kutaa Qophaa',
        description: 'Kutaa baredaa',
      } as any);

      const res = await request(app)
        .put('/api/hotels/10/rooms/101/translations')
        .set('Authorization', `Bearer ${staffHotel10InventoryTokens.accessToken}`)
        .send({
          locale: 'or',
          name: 'Kutaa Qophaa',
          description: 'Kutaa baredaa',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.locale).toBe('or');
    });
  });

  // --------------------------------------------------------------------------
  // 8. Image Management & Tenant Protection
  // --------------------------------------------------------------------------
  describe('Image Management & Tenant Protection', () => {
    it('should reject hotel image deletion if image does not belong to hotel', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotelImage, 'findFirst').mockResolvedValueOnce(null); // Not found in Hotel 10!

      const res = await request(app)
        .delete('/api/hotels/10/images/999')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toContain('not found or does not belong to this hotel');
    });

    it('should delete hotel image safely when owned by hotel', async () => {
      setupAuthMock();
      vi.spyOn(prisma.hotelImage, 'findFirst').mockResolvedValueOnce({
        id: 1,
        hotelId: 10,
        storageKey: 'hotels/10/image1.jpg',
      } as any);
      vi.spyOn(prisma.hotelImage, 'delete').mockResolvedValueOnce({ id: 1 } as any);
      vi.spyOn(prisma.hotelImage, 'count').mockResolvedValue(0);
      vi.spyOn(prisma.roomImage, 'count').mockResolvedValue(0);
      vi.spyOn(prisma.payment, 'count').mockResolvedValue(0);
      vi.spyOn(storageProvider, 'delete').mockResolvedValue();

      const res = await request(app)
        .delete('/api/hotels/10/images/1')
        .set('Authorization', `Bearer ${managerHotel10Tokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
