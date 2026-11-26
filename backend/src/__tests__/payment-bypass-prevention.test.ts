/**
 * Stage 24 - Phase 2B.1: Payment Status Bypass Prevention Test Suite
 *
 * NOTE ON TEST EXECUTION ENVIRONMENT:
 * These tests are mock-isolated unit/integration tests running against the Express application
 * with simulated Prisma database transactions (vi.spyOn). They verify that controllers,
 * middleware, permission gates, and service layer validation rules strictly prevent bypassing
 * the payment verification and decision event workflow without requiring live database mutations.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import {
  UserRole,
  StaffPermission,
  BookingType,
  ReservationStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentDecision,
} from '@prisma/client';

describe('Stage 24 Phase 2B.1: Payment Status Bypass Prevention Suite (Mocked Prisma Isolation)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const staffUserId = 11;
  const hotelId = 10;

  const staffTokens = TokenUtil.generateTokens({
    userId: staffUserId,
    uuid: 'staff-11-uuid',
    role: UserRole.HOTEL_STAFF,
  });

  const mockHotel = {
    id: hotelId,
    name: 'Jimma Central Grand Hotel',
    slug: 'jimma-central-grand-hotel',
    city: 'Jimma',
    isActive: true,
    isApproved: true,
    deletedAt: null,
  };

  const mockStaffUser = {
    id: staffUserId,
    uuid: 'staff-11-uuid',
    email: 'staff11@hotel.com',
    role: UserRole.HOTEL_STAFF,
    isActive: true,
    deletedAt: null,
    hotelUser: {
      hotelId: hotelId,
      permissions: [
        StaffPermission.RECORD_RESERVATION,
        StaffPermission.VIEW_RESERVATIONS,
        StaffPermission.MANAGE_CHECKIN,
        StaffPermission.MANAGE_PAYMENTS,
        StaffPermission.VIEW_PAYMENTS,
      ],
    },
  };

  const setupAuth = () => {
    vi.spyOn(prisma.user, 'findUnique').mockImplementation((args: any) => {
      if (args.where.id === staffUserId) {
        return Promise.resolve(mockStaffUser) as any;
      }
      return Promise.resolve(null) as any;
    });
    vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValue(mockHotel as any);
  };

  // 1. ONLINE reservation cannot be directly confirmed through general status endpoint
  it('1. should reject direct CONFIRMED transition for ONLINE reservation with 400 error', async () => {
    setupAuth();

    const mockOnlinePendingVerification = {
      id: 501,
      hotelId: hotelId,
      bookingRef: 'JIMM-ONLINE01',
      bookingType: BookingType.ONLINE,
      status: ReservationStatus.PENDING_VERIFICATION,
      totalAmount: new Prisma.Decimal(3000),
      platformFeeAmount: new Prisma.Decimal(120),
    };

    vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue(mockOnlinePendingVerification as any);
    const updateSpy = vi.spyOn(prisma.reservation, 'update').mockResolvedValue({} as any);

    const res = await request(app)
      .patch(`/api/hotels/${hotelId}/reservations/501/status`)
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ status: ReservationStatus.CONFIRMED });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(
      /Online reservations cannot be directly confirmed.*Payment verification must be completed/i
    );
    expect(updateSpy).not.toHaveBeenCalled();
  });

  // 2. ONLINE reservation cannot be directly rejected through general status endpoint while pending verification
  it('2. should reject direct REJECTED transition for ONLINE reservation pending verification with 400 error', async () => {
    setupAuth();

    const mockOnlinePendingVerification = {
      id: 501,
      hotelId: hotelId,
      bookingRef: 'JIMM-ONLINE01',
      bookingType: BookingType.ONLINE,
      status: ReservationStatus.PENDING_VERIFICATION,
      totalAmount: new Prisma.Decimal(3000),
      platformFeeAmount: new Prisma.Decimal(120),
    };

    vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue(mockOnlinePendingVerification as any);
    const updateSpy = vi.spyOn(prisma.reservation, 'update').mockResolvedValue({} as any);

    const res = await request(app)
      .patch(`/api/hotels/${hotelId}/reservations/501/status`)
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ status: ReservationStatus.REJECTED, rejectionReason: 'Invalid transfer details' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(
      /Online reservations pending payment verification cannot be directly rejected.*Payment rejection must be completed/i
    );
    expect(updateSpy).not.toHaveBeenCalled();
  });

  // 3. Successful payment verification through payment workflow confirms reservation and creates VERIFIED PaymentDecisionEvent
  it('3. should confirm reservation and insert VERIFIED PaymentDecisionEvent via payment verification workflow', async () => {
    setupAuth();

    const mockReservation = {
      id: 501,
      hotelId: hotelId,
      bookingRef: 'JIMM-ONLINE01',
      bookingType: BookingType.ONLINE,
      status: ReservationStatus.PENDING_VERIFICATION,
      platformFeeAmount: new Prisma.Decimal(120),
      guestEmail: 'guest@example.com',
      guestName: 'Online Guest',
      room: { name: 'Deluxe' },
    };

    const mockPayment = {
      id: 701,
      reservationId: 501,
      paymentAccountId: 1,
      amount: new Prisma.Decimal(3000),
      status: PaymentStatus.PENDING,
      method: PaymentMethod.TELEBIRR,
      referenceNumber: 'CONFIRM-REF-123',
      paymentAccount: { id: 1, hotelId: hotelId },
      reservation: mockReservation,
    };

    vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
      id: 701,
      reservationId: 501,
    } as any);

    let createdDecisionEvent: any = null;
    let updatedReservation: any = null;

    const mockTx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      reservation: {
        findUnique: vi.fn().mockResolvedValue(mockReservation),
        update: vi.fn().mockImplementation((args: any) => {
          updatedReservation = args;
          return { ...mockReservation, status: ReservationStatus.CONFIRMED };
        }),
      },
      payment: {
        findUnique: vi.fn().mockResolvedValue(mockPayment),
        update: vi.fn().mockResolvedValue({ ...mockPayment, status: PaymentStatus.VERIFIED }),
      },
      paymentDecisionEvent: {
        create: vi.fn().mockImplementation((args: any) => {
          createdDecisionEvent = args.data;
          return { id: 1, ...args.data };
        }),
      },
      platformFeeRecord: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 1 }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 1 }),
      },
    };

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

    const res = await request(app)
      .patch(`/api/hotels/${hotelId}/payments/701/verify`)
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ notes: 'Valid bank transfer slip checked' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify PaymentDecisionEvent creation
    expect(createdDecisionEvent).not.toBeNull();
    expect(createdDecisionEvent.paymentId).toBe(701);
    expect(createdDecisionEvent.actorUserId).toBe(staffUserId);
    expect(createdDecisionEvent.decision).toBe(PaymentDecision.VERIFIED);
    expect(createdDecisionEvent.notes).toBe('Valid bank transfer slip checked');

    // Verify reservation status transitioned to CONFIRMED
    expect(updatedReservation.data.status).toBe(ReservationStatus.CONFIRMED);
    expect(updatedReservation.data.confirmedById).toBe(staffUserId);
  });

  // 4. Successful payment rejection through payment workflow rejects reservation and creates REJECTED PaymentDecisionEvent
  it('4. should reject reservation and insert REJECTED PaymentDecisionEvent via payment rejection workflow', async () => {
    setupAuth();

    const mockReservation = {
      id: 501,
      hotelId: hotelId,
      bookingRef: 'JIMM-ONLINE01',
      bookingType: BookingType.ONLINE,
      status: ReservationStatus.PENDING_VERIFICATION,
      platformFeeAmount: new Prisma.Decimal(120),
      guestEmail: 'guest@example.com',
      guestName: 'Online Guest',
      room: { name: 'Deluxe' },
    };

    const mockPayment = {
      id: 701,
      reservationId: 501,
      paymentAccountId: 1,
      amount: new Prisma.Decimal(3000),
      status: PaymentStatus.PENDING,
      method: PaymentMethod.TELEBIRR,
      referenceNumber: 'REJECT-REF-123',
      paymentAccount: { id: 1, hotelId: hotelId },
      reservation: mockReservation,
    };

    vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
      id: 701,
      reservationId: 501,
    } as any);

    let createdDecisionEvent: any = null;
    let updatedReservation: any = null;

    const mockTx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      reservation: {
        findUnique: vi.fn().mockResolvedValue(mockReservation),
        update: vi.fn().mockImplementation((args: any) => {
          updatedReservation = args;
          return { ...mockReservation, status: ReservationStatus.REJECTED };
        }),
      },
      payment: {
        findUnique: vi.fn().mockResolvedValue(mockPayment),
        update: vi.fn().mockResolvedValue({ ...mockPayment, status: PaymentStatus.REJECTED }),
      },
      paymentDecisionEvent: {
        create: vi.fn().mockImplementation((args: any) => {
          createdDecisionEvent = args.data;
          return { id: 2, ...args.data };
        }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 2 }),
      },
    };

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

    const res = await request(app)
      .patch(`/api/hotels/${hotelId}/payments/701/reject`)
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ rejectionReason: 'Invalid or fraudulent reference code' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify PaymentDecisionEvent creation
    expect(createdDecisionEvent).not.toBeNull();
    expect(createdDecisionEvent.paymentId).toBe(701);
    expect(createdDecisionEvent.actorUserId).toBe(staffUserId);
    expect(createdDecisionEvent.decision).toBe(PaymentDecision.REJECTED);
    expect(createdDecisionEvent.notes).toBe('Invalid or fraudulent reference code');

    // Verify reservation status transitioned to REJECTED
    expect(updatedReservation.data.status).toBe(ReservationStatus.REJECTED);
  });

  // 5. Direct confirmation of WALK_IN reservations remains fully functional
  it('5. should allow direct confirmation of WALK_IN reservation through general status endpoint', async () => {
    setupAuth();

    const mockWalkInReservation = {
      id: 502,
      hotelId: hotelId,
      bookingRef: 'JIMM-WALKIN01',
      bookingType: BookingType.WALK_IN,
      status: ReservationStatus.PENDING_VERIFICATION,
      totalAmount: new Prisma.Decimal(1500),
      platformFeeAmount: new Prisma.Decimal(0),
    };

    vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue(mockWalkInReservation as any);
    const mockTx = {
      reservation: {
        update: vi.fn().mockResolvedValue({
          ...mockWalkInReservation,
          status: ReservationStatus.CONFIRMED,
        }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 1 }),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

    const res = await request(app)
      .patch(`/api/hotels/${hotelId}/reservations/502/status`)
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ status: ReservationStatus.CONFIRMED });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe(ReservationStatus.CONFIRMED);
    expect(mockTx.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 502 },
        data: expect.objectContaining({
          status: ReservationStatus.CONFIRMED,
        }),
      })
    );
  });

  // 6. Direct confirmation of PHONE reservations remains fully functional
  it('6. should allow direct confirmation of PHONE reservation through general status endpoint', async () => {
    setupAuth();

    const mockPhoneReservation = {
      id: 503,
      hotelId: hotelId,
      bookingRef: 'JIMM-PHONE01',
      bookingType: BookingType.PHONE,
      status: ReservationStatus.PENDING_VERIFICATION,
      totalAmount: new Prisma.Decimal(2000),
      platformFeeAmount: new Prisma.Decimal(0),
    };

    vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue(mockPhoneReservation as any);
    const mockTx = {
      reservation: {
        update: vi.fn().mockResolvedValue({
          ...mockPhoneReservation,
          status: ReservationStatus.CONFIRMED,
        }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 1 }),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

    const res = await request(app)
      .patch(`/api/hotels/${hotelId}/reservations/503/status`)
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ status: ReservationStatus.CONFIRMED });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe(ReservationStatus.CONFIRMED);
    expect(mockTx.reservation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 503 },
        data: expect.objectContaining({
          status: ReservationStatus.CONFIRMED,
        }),
      })
    );
  });

  // 7. Existing non-payment status transitions (CHECKED_IN, CHECKED_OUT, CANCELLED) work as expected
  describe('7. Non-payment lifecycle transitions for ONLINE reservations', () => {
    it('7a. should allow CONFIRMED -> CHECKED_IN transition', async () => {
      setupAuth();

      const mockConfirmedReservation = {
        id: 504,
        hotelId: hotelId,
        bookingRef: 'JIMM-ONLINE02',
        bookingType: BookingType.ONLINE,
        status: ReservationStatus.CONFIRMED,
      };

      vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue(mockConfirmedReservation as any);
      const mockTx = {
        reservation: {
          update: vi.fn().mockResolvedValue({
            ...mockConfirmedReservation,
            status: ReservationStatus.CHECKED_IN,
          }),
        },
        auditLog: {
          create: vi.fn().mockResolvedValue({ id: 1 }),
        },
      };
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch(`/api/hotels/${hotelId}/reservations/504/status`)
        .set('Authorization', `Bearer ${staffTokens.accessToken}`)
        .send({ status: ReservationStatus.CHECKED_IN });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(ReservationStatus.CHECKED_IN);
    });

    it('7b. should allow CHECKED_IN -> CHECKED_OUT transition', async () => {
      setupAuth();

      const mockCheckedInReservation = {
        id: 505,
        hotelId: hotelId,
        bookingRef: 'JIMM-ONLINE03',
        bookingType: BookingType.ONLINE,
        status: ReservationStatus.CHECKED_IN,
      };

      vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue(mockCheckedInReservation as any);
      const mockTx = {
        reservation: {
          update: vi.fn().mockResolvedValue({
            ...mockCheckedInReservation,
            status: ReservationStatus.CHECKED_OUT,
          }),
        },
        auditLog: {
          create: vi.fn().mockResolvedValue({ id: 1 }),
        },
      };
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch(`/api/hotels/${hotelId}/reservations/505/status`)
        .set('Authorization', `Bearer ${staffTokens.accessToken}`)
        .send({ status: ReservationStatus.CHECKED_OUT });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(ReservationStatus.CHECKED_OUT);
    });

    it('7c. should allow PENDING_PAYMENT -> CANCELLED transition', async () => {
      setupAuth();

      const mockPendingPaymentReservation = {
        id: 506,
        hotelId: hotelId,
        bookingRef: 'JIMM-ONLINE04',
        bookingType: BookingType.ONLINE,
        status: ReservationStatus.PENDING_PAYMENT,
      };

      vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue(mockPendingPaymentReservation as any);
      const mockTx = {
        reservation: {
          update: vi.fn().mockResolvedValue({
            ...mockPendingPaymentReservation,
            status: ReservationStatus.CANCELLED,
          }),
        },
        auditLog: {
          create: vi.fn().mockResolvedValue({ id: 1 }),
        },
      };
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => cb(mockTx));

      const res = await request(app)
        .patch(`/api/hotels/${hotelId}/reservations/506/status`)
        .set('Authorization', `Bearer ${staffTokens.accessToken}`)
        .send({ status: ReservationStatus.CANCELLED, cancellationReason: 'Guest changed travel plans' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(ReservationStatus.CANCELLED);
    });
  });

  // 8. No endpoint permits a confirmed online reservation without a VERIFIED payment and corresponding PaymentDecisionEvent
  it('8. should prevent confirming ONLINE reservation from PENDING_PAYMENT or any non-verified state without PaymentDecisionEvent', async () => {
    setupAuth();

    const mockPendingPaymentRes = {
      id: 507,
      hotelId: hotelId,
      bookingRef: 'JIMM-ONLINE05',
      bookingType: BookingType.ONLINE,
      status: ReservationStatus.PENDING_PAYMENT,
    };

    vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValue(mockPendingPaymentRes as any);

    // Attempt direct confirmation from PENDING_PAYMENT via status endpoint
    const res = await request(app)
      .patch(`/api/hotels/${hotelId}/reservations/507/status`)
      .set('Authorization', `Bearer ${staffTokens.accessToken}`)
      .send({ status: ReservationStatus.CONFIRMED });

    // Fails with 400 (either invalid transition or bypass blocked)
    expect(res.status).toBe(400);
  });
});
