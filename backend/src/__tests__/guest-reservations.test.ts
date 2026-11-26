import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { UserRole, ReservationStatus, PaymentStatus, PaymentMethod, RoomType } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';

describe('Stage 25 Task 3: Guest Reservation & Cancellation APIs', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const guest100Tokens = TokenUtil.generateTokens({
    userId: 100,
    uuid: 'guest-100',
    role: UserRole.GUEST,
  });

  const mockGuest100 = {
    id: 100,
    uuid: 'guest-100',
    email: 'guest100@example.com',
    role: UserRole.GUEST,
    isActive: true,
    deletedAt: null,
    hotelUser: null,
  };

  const setupAuthMock = () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(mockGuest100 as any);
  };

  // ==========================================================================
  // 1. Guest Reservation History & Single Details
  // ==========================================================================
  describe('1. Guest Reservation History & Details', () => {
    it('lists authenticated guest reservations with status filter and pagination', async () => {
      setupAuthMock();
      vi.spyOn(prisma.reservation, 'count').mockResolvedValueOnce(1);
      const findManySpy = vi.spyOn(prisma.reservation, 'findMany').mockResolvedValueOnce([
        {
          id: 501,
          bookingRef: 'JIMM-GUEST001',
          userId: 100,
          status: ReservationStatus.CONFIRMED,
          hotel: { id: 10, name: 'Jimma Hotel', city: 'Jimma' },
          guests: [{ id: 1, firstName: 'Abebe', lastName: 'Bikila', email: 'guest100@example.com' }],
          allocations: [{ id: 1, room: { id: 101, roomNumber: '101', roomType: RoomType.SINGLE }, bed: null }],
          payments: [{ id: 1, status: PaymentStatus.VERIFIED, method: PaymentMethod.TELEBIRR }],
        } as any,
      ]);

      const res = await request(app)
        .get('/api/reservations/my?status=CONFIRMED&page=1&limit=10')
        .set('Authorization', `Bearer ${guest100Tokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.total).toBe(1);
      expect(res.body.data.reservations).toHaveLength(1);
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 100, status: ReservationStatus.CONFIRMED },
        })
      );
    });

    it('returns single reservation owned by authenticated guest and denies cross-guest access (404)', async () => {
      setupAuthMock();
      vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValueOnce({
        id: 501,
        bookingRef: 'JIMM-GUEST001',
        userId: 100,
        status: ReservationStatus.PENDING_PAYMENT,
      } as any);

      const ownRes = await request(app)
        .get('/api/reservations/my/501')
        .set('Authorization', `Bearer ${guest100Tokens.accessToken}`);
      expect(ownRes.status).toBe(200);
      expect(ownRes.body.data.bookingRef).toBe('JIMM-GUEST001');

      vi.spyOn(prisma.reservation, 'findFirst').mockResolvedValueOnce(null);
      const otherRes = await request(app)
        .get('/api/reservations/my/999')
        .set('Authorization', `Bearer ${guest100Tokens.accessToken}`);
      expect(otherRes.status).toBe(404);
    });
  });

  // ==========================================================================
  // 2. Guest Reservation Cancellation
  // ==========================================================================
  describe('2. Guest Reservation Cancellation', () => {
    it('cancels PENDING_PAYMENT reservation for contact-verified anonymous guest', async () => {
      const updateMock = vi.fn().mockResolvedValue({
        id: 601,
        bookingRef: 'JIMM-CANC001',
        status: ReservationStatus.CANCELLED,
        allocations: [],
        payments: [],
      });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          reservation: {
            findUnique: vi.fn().mockResolvedValue({
              id: 601,
              bookingRef: 'JIMM-CANC001',
              userId: null,
              status: ReservationStatus.PENDING_PAYMENT,
              guests: [{ email: 'anon@example.com', phone: '+251911223344' }],
              payments: [],
            }),
            update: updateMock,
          },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 1 }) },
        });
      });

      const res = await request(app)
        .post('/api/reservations/JIMM-CANC001/cancel')
        .send({ contact: 'anon@example.com', cancellationReason: 'Change of travel plans' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(ReservationStatus.CANCELLED);
      expect(res.body.data.refundPolicyNote).toBeNull();
      expect(updateMock).toHaveBeenCalledTimes(1);
    });

    it('cancels PENDING_VERIFICATION reservation while preserving payment and noting direct-payment refund policy', async () => {
      setupAuthMock();
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          reservation: {
            findUnique: vi.fn().mockResolvedValue({
              id: 602,
              bookingRef: 'JIMM-CANC002',
              userId: 100,
              status: ReservationStatus.PENDING_VERIFICATION,
              guests: [{ email: 'guest100@example.com' }],
              payments: [{ id: 12, status: PaymentStatus.PENDING }],
            }),
            update: vi.fn().mockResolvedValue({
              id: 602,
              bookingRef: 'JIMM-CANC002',
              status: ReservationStatus.CANCELLED,
              allocations: [],
              payments: [{ id: 12, status: PaymentStatus.PENDING }],
            }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 2 }) },
        });
      });

      const res = await request(app)
        .post('/api/reservations/JIMM-CANC002/cancel')
        .set('Authorization', `Bearer ${guest100Tokens.accessToken}`)
        .send({ cancellationReason: 'Plans changed' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(ReservationStatus.CANCELLED);
      expect(res.body.data.payments).toHaveLength(1);
      expect(res.body.data.refundPolicyNote).toContain('not automatically refunded');
    });

    it('rejects cancellation by bookingRef alone without matching owner or contact (404)', async () => {
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          reservation: {
            findUnique: vi.fn().mockResolvedValue({
              id: 603,
              bookingRef: 'JIMM-CANC003',
              userId: 100,
              status: ReservationStatus.PENDING_PAYMENT,
              guests: [{ email: 'real@example.com' }],
              payments: [],
            }),
          },
        });
      });

      const res = await request(app)
        .post('/api/reservations/JIMM-CANC003/cancel')
        .send({ cancellationReason: 'Unauthorized attempt' });

      expect(res.status).toBe(404);
    });

    it('rejects cancellation after CHECKED_IN (400)', async () => {
      setupAuthMock();
      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        return cb({
          $queryRaw: vi.fn().mockResolvedValue([]),
          reservation: {
            findUnique: vi.fn().mockResolvedValue({
              id: 604,
              bookingRef: 'JIMM-CANC004',
              userId: 100,
              status: ReservationStatus.CHECKED_IN,
              guests: [{ email: 'guest100@example.com' }],
              payments: [],
            }),
          },
        });
      });

      const res = await request(app)
        .post('/api/reservations/JIMM-CANC004/cancel')
        .set('Authorization', `Bearer ${guest100Tokens.accessToken}`)
        .send({ cancellationReason: 'Too late' });

      expect(res.status).toBe(400);
    });
  });

  // ==========================================================================
  // 3. Public Lookup Verification & Sensitive Data Exclusion
  // ==========================================================================
  describe('3. Public Lookup Contact Verification & Sensitive Data Exclusion', () => {
    it('requires matching contact and selects safe guest/payment fields without ID numbers', async () => {
      const findUniqueSpy = vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValueOnce({
        id: 701,
        bookingRef: 'JIMM-LOOK001',
        status: ReservationStatus.CONFIRMED,
        guests: [
          { id: 1, firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', phone: null, isPrimary: true },
        ],
        payments: [{ id: 1, amount: 1600, currency: 'ETB', method: PaymentMethod.TELEBIRR, status: PaymentStatus.VERIFIED, referenceNumber: 'REF123', createdAt: new Date() }],
      } as any);

      const okRes = await request(app).get('/api/reservations/lookup?bookingRef=JIMM-LOOK001&contact=jane@example.com');
      expect(okRes.status).toBe(200);
      expect(findUniqueSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            guests: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                isPrimary: true,
              },
            },
          }),
        })
      );

      vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValueOnce({
        id: 701,
        bookingRef: 'JIMM-LOOK001',
        guests: [{ email: 'jane@example.com', phone: null }],
      } as any);

      const badRes = await request(app).get('/api/reservations/lookup?bookingRef=JIMM-LOOK001&contact=wrong@example.com');
      expect(badRes.status).toBe(404);
    });
  });
});
