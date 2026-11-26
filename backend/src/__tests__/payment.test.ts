import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import { storageProvider } from '../lib/storage';
import {
  UserRole,
  StaffPermission,
  BookingType,
  ReservationStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentDecision,
  HotelPaymentProvider,
  FeeSettlementStatus,
} from '@prisma/client';

describe('Stage 24 Phase 2B: Payment Integrity Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  // Auth tokens
  const superAdminTokens = TokenUtil.generateTokens({
    userId: 1,
    uuid: 'admin-uuid',
    role: UserRole.SUPER_ADMIN,
  });

  const hotel10ManagerTokens = TokenUtil.generateTokens({
    userId: 10,
    uuid: 'mgr-10-uuid',
    role: UserRole.HOTEL_MANAGER,
  });

  const hotel20ManagerTokens = TokenUtil.generateTokens({
    userId: 20,
    uuid: 'mgr-20-uuid',
    role: UserRole.HOTEL_MANAGER,
  });

  const staffManagePaymentsTokens = TokenUtil.generateTokens({
    userId: 11,
    uuid: 'staff-11-uuid',
    role: UserRole.HOTEL_STAFF,
  });

  const staffViewPaymentsTokens = TokenUtil.generateTokens({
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
        permissions: [StaffPermission.MANAGE_PAYMENTS, StaffPermission.VIEW_PAYMENTS],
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

  // Fixtures
  const mockHotel = {
    id: 10,
    name: 'Jimma Central Grand Hotel',
    isActive: true,
    isApproved: true,
  };

  const mockTelebirrAccount = {
    id: 1,
    hotelId: 10,
    provider: HotelPaymentProvider.TELEBIRR,
    accountName: 'Jimma Grand Hotel Telebirr',
    accountNumber: '0911223344',
    bankName: null,
    isActive: true,
  };

  const mockTelebirrAccount2 = {
    id: 4,
    hotelId: 10,
    provider: HotelPaymentProvider.TELEBIRR,
    accountName: 'Jimma Grand Hotel Branch 2 Telebirr',
    accountNumber: '0922334455',
    bankName: null,
    isActive: true,
  };

  const mockCbeAccount = {
    id: 2,
    hotelId: 10,
    provider: HotelPaymentProvider.CBE_BIRR,
    accountName: 'Jimma Grand Hotel CBE',
    accountNumber: '1000123456789',
    bankName: 'Commercial Bank of Ethiopia',
    isActive: true,
  };

  const mockDisabledAccount = {
    id: 3,
    hotelId: 10,
    provider: HotelPaymentProvider.BANK_TRANSFER,
    accountName: 'Old Inactive Account',
    accountNumber: '999999999',
    bankName: 'Awash Bank',
    isActive: false,
  };

  const mockOtherHotelAccount = {
    id: 5,
    hotelId: 20,
    provider: HotelPaymentProvider.TELEBIRR,
    accountName: 'Other Hotel Account',
    accountNumber: '0933445566',
    bankName: null,
    isActive: true,
  };

  const mockOnlineReservation = {
    id: 100,
    uuid: 'res-100-uuid',
    bookingRef: 'JIMM-ABC12345',
    hotelId: 10,
    userId: null,
    bookingType: BookingType.ONLINE,
    status: ReservationStatus.PENDING_PAYMENT,
    totalAmount: new Prisma.Decimal(2500),
    platformFeeAmount: new Prisma.Decimal(100),
    accommodationSubtotal: new Prisma.Decimal(2400),
    currency: 'ETB',
    expiresAt: new Date(Date.now() + 1800000), // 30 mins ahead
    hotel: mockHotel,
    guests: [
      {
        id: 1,
        firstName: 'Abebe',
        lastName: 'Bikila',
        email: 'abebe@example.com',
        phone: '+251911000000',
        isPrimary: true,
      },
    ],
  };

  const mockWalkInReservation = {
    id: 101,
    uuid: 'res-101-uuid',
    bookingRef: 'JIMM-WALK9999',
    hotelId: 10,
    userId: null,
    bookingType: BookingType.WALK_IN,
    status: ReservationStatus.PENDING_PAYMENT,
    totalAmount: new Prisma.Decimal(1200),
    platformFeeAmount: new Prisma.Decimal(0),
    accommodationSubtotal: new Prisma.Decimal(1200),
    currency: 'ETB',
    expiresAt: new Date(Date.now() + 1800000),
    hotel: mockHotel,
    guests: [
      {
        id: 2,
        firstName: 'WalkIn',
        lastName: 'Guest',
        email: 'walkin@example.com',
        phone: '+251922000000',
        isPrimary: true,
      },
    ],
  };

  const mockVerificationReservation = {
    ...mockOnlineReservation,
    status: ReservationStatus.PENDING_VERIFICATION,
  };

  const mockPendingPayment = {
    id: 10,
    uuid: 'payment-10-uuid',
    reservationId: 100,
    amount: new Prisma.Decimal(2500),
    status: PaymentStatus.PENDING,
    referenceNumber: 'TX-TELE-123456',
    paymentAccountId: 1,
    receiptImageKey: 'receipts/test-key.jpg',
    reservation: {
      id: 100,
      hotelId: 10,
      bookingType: BookingType.ONLINE,
      status: ReservationStatus.PENDING_VERIFICATION,
      platformFeeAmount: new Prisma.Decimal(100),
      currency: 'ETB',
    },
  };

  const createMockTx = (
    overrides: Record<string, any> = {},
    defaultReservation: any = mockVerificationReservation
  ) => {
    return {
      $queryRaw: vi.fn().mockResolvedValue([]),
      hotelPaymentAccount: {
        findUnique: vi.fn().mockResolvedValue(mockTelebirrAccount),
        ...overrides.hotelPaymentAccount,
      },
      reservation: {
        findUnique: vi.fn().mockResolvedValue(defaultReservation),
        update: vi.fn().mockImplementation((args: any) =>
          Promise.resolve({ ...defaultReservation, ...args.data })
        ),
        ...overrides.reservation,
      },
      payment: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue(mockPendingPayment),
        create: vi.fn().mockImplementation((args: any) =>
          Promise.resolve({
            id: 1,
            uuid: 'pay-uuid-1',
            reservationId: args.data.reservationId,
            paymentAccountId: args.data.paymentAccountId,
            amount: args.data.amount,
            currency: args.data.currency,
            method: args.data.method,
            status: args.data.status,
            referenceNumber: args.data.referenceNumber,
            receiptImageKey: args.data.receiptImageKey,
            paidAt: args.data.paidAt,
          })
        ),
        update: vi.fn().mockImplementation((args: any) =>
          Promise.resolve({ ...mockPendingPayment, ...args.data })
        ),
        ...overrides.payment,
      },
      paymentAttempt: {
        create: vi.fn().mockResolvedValue({ id: 1, result: 'PENDING' }),
        update: vi.fn(),
        ...overrides.paymentAttempt,
      },
      paymentDecisionEvent: {
        create: vi.fn().mockResolvedValue({ id: 1 }),
        ...overrides.paymentDecisionEvent,
      },
      platformFeeRecord: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation((args: any) =>
          Promise.resolve({ id: 1, ...args.data })
        ),
        ...overrides.platformFeeRecord,
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 1 }),
        ...overrides.auditLog,
      },
    };
  };

  // ---------------------------------------------------------------------------
  // 1. PAYMENT SUBMISSION (GUEST WORKFLOW)
  // ---------------------------------------------------------------------------
  describe('POST /api/reservations/payment-proof', () => {
    // Scenario 1: Reference normalization (trim and uppercase)
    it('1. should normalize reference number using trim and uppercase', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);
      vi.spyOn(prisma.payment, 'findFirst').mockResolvedValue(null as any);
      vi.spyOn(prisma.hotelPaymentAccount, 'findUnique').mockResolvedValue(mockTelebirrAccount as any);

      const mockTx = createMockTx({}, mockOnlineReservation);
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'TELEBIRR')
        .field('paymentAccountId', 1)
        .field('referenceNumber', '   tx-tele-123456   ');

      expect(res.status).toBe(201);
      expect(mockTx.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            referenceNumber: 'TX-TELE-123456',
          }),
        })
      );
      expect(mockTx.paymentAttempt.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            referenceNumber: 'TX-TELE-123456',
          }),
        })
      );
    });

    // Scenario 2: Case-insensitive duplicate reference rejection within the same account
    it('2. should reject duplicate reference within the same account case-insensitively', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);
      vi.spyOn(prisma.hotelPaymentAccount, 'findUnique').mockResolvedValue(mockTelebirrAccount as any);

      // Pre-check finds existing payment on the same account with uppercase reference
      vi.spyOn(prisma.payment, 'findFirst')
        .mockResolvedValueOnce(null as any) // no active payment for this reservation
        .mockResolvedValueOnce({
          id: 50,
          paymentAccountId: 1,
          referenceNumber: 'TX-DUP-ABC',
        } as any);

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'TELEBIRR')
        .field('paymentAccountId', 1)
        .field('referenceNumber', 'tx-dup-abc'); // lowercase submitted

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/transaction reference has already been submitted for this account/i);
    });

    // Scenario 3: Same reference accepted for different accounts
    it('3. should accept the same reference for a different payment account', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);
      vi.spyOn(prisma.hotelPaymentAccount, 'findUnique').mockResolvedValue(mockTelebirrAccount2 as any);
      vi.spyOn(prisma.payment, 'findFirst').mockResolvedValue(null as any); // not found on account 4

      const mockTx = createMockTx(
        {
          hotelPaymentAccount: {
            findUnique: vi.fn().mockResolvedValue(mockTelebirrAccount2),
          },
        },
        mockOnlineReservation
      );
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'TELEBIRR')
        .field('paymentAccountId', 4)
        .field('referenceNumber', 'TX-DUP-ABC');

      expect(res.status).toBe(201);
      expect(mockTx.payment.create).toHaveBeenCalled();
    });

    // Scenario 4: Concurrent duplicate reference submissions (Prisma P2002 handling)
    it('4. should catch Prisma P2002 unique constraint error and return 409 conflict', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);
      vi.spyOn(prisma.payment, 'findFirst').mockResolvedValue(null as any);
      vi.spyOn(prisma.hotelPaymentAccount, 'findUnique').mockResolvedValue(mockTelebirrAccount as any);

      // Simulate concurrent insert colliding on @@unique([paymentAccountId, referenceNumber])
      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the constraint: payments_paymentAccountId_referenceNumber_key',
        {
          code: 'P2002',
          clientVersion: '6.19.3',
          meta: { target: ['paymentAccountId', 'referenceNumber'] },
        }
      );

      vi.spyOn(prisma, '$transaction').mockRejectedValue(p2002Error);

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'TELEBIRR')
        .field('paymentAccountId', 1)
        .field('referenceNumber', 'TX-CONCURRENT-123');

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/transaction reference has already been submitted for this account/i);
    });

    // Scenario 5: Missing/inactive/wrong-hotel payment account
    it('5a. should reject submission when payment account is inactive', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);
      vi.spyOn(prisma.payment, 'findFirst').mockResolvedValue(null as any);
      vi.spyOn(prisma.hotelPaymentAccount, 'findUnique').mockResolvedValue(mockDisabledAccount as any);

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'BANK_TRANSFER')
        .field('paymentAccountId', 3)
        .field('referenceNumber', 'TX-INACTIVE-123');

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/inactive or disabled/i);
    });

    it('5b. should reject submission when payment account belongs to another hotel', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);
      vi.spyOn(prisma.payment, 'findFirst').mockResolvedValue(null as any);
      vi.spyOn(prisma.hotelPaymentAccount, 'findUnique').mockResolvedValue(mockOtherHotelAccount as any);

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'TELEBIRR')
        .field('paymentAccountId', 5)
        .field('referenceNumber', 'TX-WRONG-HOTEL-123');

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/does not belong to this hotel/i);
    });

    // Scenario 6: Account provider mismatch
    it('6. should reject payment submission when account provider does not match paymentMethod', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);
      vi.spyOn(prisma.payment, 'findFirst').mockResolvedValue(null as any);
      vi.spyOn(prisma.hotelPaymentAccount, 'findUnique').mockResolvedValue(mockCbeAccount as any);

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'TELEBIRR') // Requested Telebirr but chose CBE account
        .field('paymentAccountId', 2)
        .field('referenceNumber', 'TX-MISMATCH-123');

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/does not match submitted payment method/i);
    });

    // Scenario 7: Correct ONLINE versus WALK_IN/PHONE payment rules
    it('7a. should reject CASH payment method for ONLINE reservation', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'CASH')
        .field('referenceNumber', 'CASH-RECEIPT-001');

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Cash payment is not supported for online reservations/i);
    });

    it('7b. should accept CASH payment without paymentAccountId for WALK_IN reservation', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockWalkInReservation as any);
      vi.spyOn(prisma.payment, 'findFirst').mockResolvedValue(null as any);

      const mockTx = createMockTx({
        reservation: {
          findUnique: vi.fn().mockResolvedValue(mockWalkInReservation),
          update: vi.fn().mockResolvedValue({
            ...mockWalkInReservation,
            status: ReservationStatus.PENDING_VERIFICATION,
          }),
        },
      });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-WALK9999')
        .field('contact', 'walkin@example.com')
        .field('paymentMethod', 'CASH')
        .field('referenceNumber', 'CASH-REF-001');

      expect(res.status).toBe(201);
      expect(mockTx.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            paymentAccountId: null,
            method: PaymentMethod.CASH,
          }),
        })
      );
    });

    // Scenario 8: Payment submission transaction rollback and file cleanup
    it('8. should roll back transaction and delete uploaded receipt file on failure', async () => {
      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValue(mockOnlineReservation as any);
      vi.spyOn(prisma.payment, 'findFirst').mockResolvedValue(null as any);
      vi.spyOn(prisma.hotelPaymentAccount, 'findUnique').mockResolvedValue(mockTelebirrAccount as any);

      const deleteSpy = vi.spyOn(storageProvider, 'delete').mockResolvedValue();
      vi.spyOn(storageProvider, 'upload').mockResolvedValue({
        storageKey: 'receipts/orphan-file.jpg',
        url: '/uploads/receipts/orphan-file.jpg',
        fileName: 'receipt.jpg',
        size: 500,
        mimeType: 'image/jpeg',
      });

      // Simulate database failure during transaction
      vi.spyOn(prisma, '$transaction').mockRejectedValue(new Error('Simulated DB Crash'));

      const validJpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .field('bookingRef', 'JIMM-ABC12345')
        .field('contact', 'abebe@example.com')
        .field('paymentMethod', 'TELEBIRR')
        .field('paymentAccountId', 1)
        .field('referenceNumber', 'TX-CRASH-TEST')
        .attach('receipt', validJpegBuffer, 'receipt.jpg');

      expect(res.status).toBe(500);
      expect(deleteSpy).toHaveBeenCalledWith('receipts/orphan-file.jpg');
    });
  });

  // ---------------------------------------------------------------------------
  // 2. PAYMENT VERIFICATION (HOTEL STAFF WORKFLOW)
  // ---------------------------------------------------------------------------
  describe('PATCH /api/hotels/:hotelId/payments/:id/verify', () => {
    // Scenario 9: Verification requires PENDING_VERIFICATION
    it('9. should reject verification if reservation status is not PENDING_VERIFICATION', async () => {
      setupAuthMock();

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 10,
        reservationId: 100,
      } as any);

      const confirmedRes = {
        ...mockPendingPayment.reservation,
        status: ReservationStatus.CONFIRMED,
      };

      const mockTx = createMockTx({
        reservation: {
          findUnique: vi.fn().mockResolvedValue(confirmedRes),
        },
      });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch('/api/hotels/10/payments/10/verify')
        .set('Authorization', `Bearer ${staffManagePaymentsTokens.accessToken}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Cannot verify payment for reservation in CONFIRMED status/i);
    });

    // Scenario 11: Payment must belong to the locked reservation
    it('11. should reject verification if payment does not belong to the locked reservation', async () => {
      setupAuthMock();

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 10,
        reservationId: 100,
      } as any);

      // Payment in db has reservationId 999 instead of 100
      const mismatchedPayment = {
        ...mockPendingPayment,
        reservationId: 999,
      };

      const mockTx = createMockTx({
        payment: {
          findUnique: vi.fn().mockResolvedValue(mismatchedPayment),
        },
      });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch('/api/hotels/10/payments/10/verify')
        .set('Authorization', `Bearer ${staffManagePaymentsTokens.accessToken}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Payment does not belong to the locked reservation/i);
    });

    // Scenario 12: Cross-hotel verification is rejected (tenant isolation)
    it('12. should reject verification across different hotel properties (403)', async () => {
      setupAuthMock();

      // Manager from Hotel 20 attempts to verify Hotel 10 payment
      const res = await request(app)
        .patch('/api/hotels/10/payments/10/verify')
        .set('Authorization', `Bearer ${hotel20ManagerTokens.accessToken}`)
        .send({});

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/cannot access another hotel/i);
    });

    // Scenario 14 & 15 & 16: Verification creates PaymentDecisionEvent, preserves PaymentAttempt, creates fee for ONLINE
    it('14 & 15 & 16. should insert PaymentDecisionEvent(VERIFIED), keep PaymentAttempt immutable, and create PlatformFeeRecord', async () => {
      setupAuthMock();

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 10,
        reservationId: 100,
      } as any);

      let createdDecisionEvent: any = null;
      let createdFeeRecord: any = null;

      const mockTx = createMockTx({
        paymentDecisionEvent: {
          create: vi.fn().mockImplementation((args: any) => {
            createdDecisionEvent = { id: 1, ...args.data };
            return Promise.resolve(createdDecisionEvent);
          }),
        },
        platformFeeRecord: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockImplementation((args: any) => {
            createdFeeRecord = { id: 1, ...args.data };
            return Promise.resolve(createdFeeRecord);
          }),
        },
      });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch('/api/hotels/10/payments/10/verify')
        .set('Authorization', `Bearer ${staffManagePaymentsTokens.accessToken}`)
        .send({ notes: 'Verified via bank portal' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.payment.status).toBe(PaymentStatus.VERIFIED);
      expect(res.body.data.reservation.status).toBe(ReservationStatus.CONFIRMED);

      // 14. Exactly one PaymentDecisionEvent created with VERIFIED
      expect(createdDecisionEvent).not.toBeNull();
      expect(createdDecisionEvent.paymentId).toBe(10);
      expect(createdDecisionEvent.decision).toBe(PaymentDecision.VERIFIED);
      expect(createdDecisionEvent.actorUserId).toBe(11);
      expect(createdDecisionEvent.notes).toBe('Verified via bank portal');

      // 15. PaymentAttempt is never updated or deleted
      expect(mockTx.paymentAttempt.update).not.toHaveBeenCalled();

      // 16. Platform fee created for ONLINE
      expect(createdFeeRecord).not.toBeNull();
      expect(createdFeeRecord.feeAmount.toString()).toBe('100');
      expect(createdFeeRecord.status).toBe(FeeSettlementStatus.PENDING);
    });

    it('16b. should NOT create a PlatformFeeRecord when confirming a WALK_IN reservation', async () => {
      setupAuthMock();

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 10,
        reservationId: 101,
      } as any);

      const walkInPayment = {
        ...mockPendingPayment,
        reservationId: 101,
        reservation: {
          ...mockPendingPayment.reservation,
          id: 101,
          bookingType: BookingType.WALK_IN,
          platformFeeAmount: new Prisma.Decimal(0),
        },
      };

      const feeCreateSpy = vi.fn();
      const mockTx = createMockTx({
        reservation: {
          findUnique: vi.fn().mockResolvedValue(walkInPayment.reservation),
          update: vi.fn().mockResolvedValue({
            ...walkInPayment.reservation,
            status: ReservationStatus.CONFIRMED,
          }),
        },
        payment: {
          findUnique: vi.fn().mockResolvedValue(walkInPayment),
          update: vi.fn().mockResolvedValue({
            ...walkInPayment,
            status: PaymentStatus.VERIFIED,
          }),
        },
        platformFeeRecord: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: feeCreateSpy,
        },
      });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch('/api/hotels/10/payments/10/verify')
        .set('Authorization', `Bearer ${staffManagePaymentsTokens.accessToken}`)
        .send({});

      expect(res.status).toBe(200);
      expect(feeCreateSpy).not.toHaveBeenCalled();
      expect(res.body.data.platformFeeRecord).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // 3. PAYMENT REJECTION (HOTEL STAFF WORKFLOW)
  // ---------------------------------------------------------------------------
  describe('PATCH /api/hotels/:hotelId/payments/:id/reject', () => {
    // Scenario 10: Rejection requires PENDING_VERIFICATION
    it('10. should reject rejection if reservation status is not PENDING_VERIFICATION', async () => {
      setupAuthMock();

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 10,
        reservationId: 100,
      } as any);

      const rejectedRes = {
        ...mockPendingPayment.reservation,
        status: ReservationStatus.REJECTED,
      };

      const mockTx = createMockTx({
        reservation: {
          findUnique: vi.fn().mockResolvedValue(rejectedRes),
        },
      });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch('/api/hotels/10/payments/10/reject')
        .set('Authorization', `Bearer ${staffManagePaymentsTokens.accessToken}`)
        .send({ rejectionReason: 'Reference not valid on banking portal' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Cannot reject payment for reservation in REJECTED status/i);
    });

    // Scenario 13: Concurrent verify-vs-reject produces exactly one final decision
    it('13a. should reject rejection when payment has already been verified', async () => {
      setupAuthMock();

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 10,
        reservationId: 100,
      } as any);

      const verifiedPayment = {
        ...mockPendingPayment,
        status: PaymentStatus.VERIFIED,
      };

      const mockTx = createMockTx({
        payment: {
          findUnique: vi.fn().mockResolvedValue(verifiedPayment),
        },
      });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch('/api/hotels/10/payments/10/reject')
        .set('Authorization', `Bearer ${staffManagePaymentsTokens.accessToken}`)
        .send({ rejectionReason: 'Attempt to reject verified payment' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Cannot reject an already verified payment/i);
    });

    it('13b. should reject verification when payment has already been rejected', async () => {
      setupAuthMock();

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 10,
        reservationId: 100,
      } as any);

      const rejectedPayment = {
        ...mockPendingPayment,
        status: PaymentStatus.REJECTED,
      };

      const mockTx = createMockTx({
        payment: {
          findUnique: vi.fn().mockResolvedValue(rejectedPayment),
        },
      });
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch('/api/hotels/10/payments/10/verify')
        .set('Authorization', `Bearer ${staffManagePaymentsTokens.accessToken}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Cannot verify a previously rejected payment/i);
    });

    // Scenario 14 & 15 & 17: Rejection creates PaymentDecisionEvent(REJECTED), does NOT set verifiedById, keeps PaymentAttempt immutable, does NOT create fee
    it('14 & 15 & 17. should insert PaymentDecisionEvent(REJECTED), not set verifiedById, not update PaymentAttempt, and not create fee', async () => {
      setupAuthMock();

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 10,
        reservationId: 100,
      } as any);

      let createdDecisionEvent: any = null;
      const feeCreateSpy = vi.fn();

      const mockTx = createMockTx({
        paymentDecisionEvent: {
          create: vi.fn().mockImplementation((args: any) => {
            createdDecisionEvent = { id: 1, ...args.data };
            return Promise.resolve(createdDecisionEvent);
          }),
        },
        platformFeeRecord: {
          create: feeCreateSpy,
        },
      });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch('/api/hotels/10/payments/10/reject')
        .set('Authorization', `Bearer ${staffManagePaymentsTokens.accessToken}`)
        .send({ rejectionReason: 'Transaction reference not found in bank statement' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.payment.status).toBe(PaymentStatus.REJECTED);
      expect(res.body.data.reservation.status).toBe(ReservationStatus.REJECTED);

      // Payment update must NOT include verifiedById or verifiedAt
      expect(mockTx.payment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            status: PaymentStatus.REJECTED,
            rejectionReason: 'Transaction reference not found in bank statement',
          },
        })
      );

      // 14. Exactly one PaymentDecisionEvent created with REJECTED
      expect(createdDecisionEvent).not.toBeNull();
      expect(createdDecisionEvent.paymentId).toBe(10);
      expect(createdDecisionEvent.decision).toBe(PaymentDecision.REJECTED);
      expect(createdDecisionEvent.actorUserId).toBe(11);
      expect(createdDecisionEvent.notes).toBe('Transaction reference not found in bank statement');

      // 15. PaymentAttempt is never updated or deleted
      expect(mockTx.paymentAttempt.update).not.toHaveBeenCalled();

      // 17. Platform fee must NOT be created
      expect(feeCreateSpy).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // 4. SCHEMA INTEGRITY & RESTRICTED DELETION VERIFICATION
  // ---------------------------------------------------------------------------
  describe('Schema Integrity & Foreign Key Rules', () => {
    // Scenario 18: Staff hard deletion is restricted after recording a decision
    it('18. should verify PaymentDecisionEvent schema has onDelete: Restrict for payment and actorUser', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const schemaPath = path.resolve('prisma/schema.prisma');
      const schema = fs.readFileSync(schemaPath, 'utf8');

      // Verify PaymentDecisionEvent model definition
      expect(schema).toMatch(/model\s+PaymentDecisionEvent\s*\{/);
      expect(schema).toMatch(/payment\s+Payment\s+@relation\([^)]*onDelete:\s*Restrict[^)]*\)/);
      expect(schema).toMatch(/actorUser\s+User\s+@relation\([^)]*onDelete:\s*Restrict[^)]*\)/);

      // Verify Payment.paymentAccountId has onDelete: Restrict
      expect(schema).toMatch(/paymentAccount\s+HotelPaymentAccount\?\s+@relation\([^)]*onDelete:\s*Restrict[^)]*\)/);

      // Verify composite unique index
      expect(schema).toMatch(/@@unique\(\[paymentAccountId,\s*referenceNumber\]/);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. RECEIPT ACCESS SECURITY & STATIC ROUTE PROTECTION
  // ---------------------------------------------------------------------------
  describe('Receipt Access Security', () => {
    it('should block unrestricted static access to /uploads/receipts with 403', async () => {
      const res = await request(app).get('/uploads/receipts/secret-receipt.jpg');
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/receipt files are private/i);
    });

    it('should reject staff receipt access if staff lacks VIEW_PAYMENTS', async () => {
      setupAuthMock();

      const res = await request(app)
        .get('/api/hotels/10/payments/10/receipt')
        .set('Authorization', `Bearer ${staffNoPermTokens.accessToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/VIEW_PAYMENTS/i);
    });
  });
});
