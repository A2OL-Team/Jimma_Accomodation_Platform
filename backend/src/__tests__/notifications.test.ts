import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import {
  BookingType,
  Locale,
  NotificationChannel,
  NotificationStatus,
  PaymentDecision,
  PaymentMethod,
  PaymentStatus,
  ReservationStatus,
  UserRole,
} from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import { normalizeEthiopianPhone } from '../utils/phone.util';
import { MockSmsAdapter } from '../services/sms.service';
import { NotificationService } from '../services/notification.service';
import { renderNotificationTemplate } from '../services/notification-templates';
import { PaymentService } from '../services/payment.service';

describe('Stage 26 Task 10: Guest Notification System (In-App + SMS)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    MockSmsAdapter.setForcedFailure(null);
    MockSmsAdapter.clearDispatchedMessages();
  });

  const guest1Tokens = TokenUtil.generateTokens({
    userId: 101,
    uuid: 'guest-101-uuid',
    role: UserRole.GUEST,
  });

  const guest2Tokens = TokenUtil.generateTokens({
    userId: 102,
    uuid: 'guest-102-uuid',
    role: UserRole.GUEST,
  });

  const guest1AuthUser = {
    id: 101,
    uuid: 'guest-101-uuid',
    email: 'guest101@example.com',
    role: UserRole.GUEST,
    isActive: true,
    deletedAt: null,
    hotelUser: null,
  };

  const guest2AuthUser = {
    id: 102,
    uuid: 'guest-102-uuid',
    email: 'guest102@example.com',
    role: UserRole.GUEST,
    isActive: true,
    deletedAt: null,
    hotelUser: null,
  };

  describe('Ethiopian Phone Number Normalization', () => {
    it('normalizes valid +251, 251, 09, 07, 9, and 7 formats to +251 E.164', () => {
      expect(normalizeEthiopianPhone('+251911223344')).toBe('+251911223344');
      expect(normalizeEthiopianPhone('251911223344')).toBe('+251911223344');
      expect(normalizeEthiopianPhone('0911223344')).toBe('+251911223344');
      expect(normalizeEthiopianPhone('911223344')).toBe('+251911223344');
      expect(normalizeEthiopianPhone('0711 22 33 44')).toBe('+251711223344');
      expect(normalizeEthiopianPhone('+251-711-223-344')).toBe('+251711223344');
    });

    it('returns null for missing or invalid phone numbers', () => {
      expect(normalizeEthiopianPhone(null)).toBeNull();
      expect(normalizeEthiopianPhone('')).toBeNull();
      expect(normalizeEthiopianPhone('12345')).toBeNull();
      expect(normalizeEthiopianPhone('+14155552671')).toBeNull();
      expect(normalizeEthiopianPhone('0811223344')).toBeNull();
    });
  });

  describe('Multilingual Templates', () => {
    it('renders EN, AM, and OR templates with accurate booking details', () => {
      const en = renderNotificationTemplate('PAYMENT_APPROVED', Locale.en, {
        bookingRef: 'JIMM-TEST1234',
        hotelName: 'Test Hotel',
      });
      const am = renderNotificationTemplate('PAYMENT_APPROVED', Locale.am, {
        bookingRef: 'JIMM-TEST1234',
        hotelName: 'Test Hotel',
      });
      const or = renderNotificationTemplate('PAYMENT_APPROVED', Locale.or, {
        bookingRef: 'JIMM-TEST1234',
        hotelName: 'Test Hotel',
      });

      expect(en.title).toContain('JIMM-TEST1234');
      expect(en.smsBody).toContain('APPROVED');
      expect(am.title).toContain('JIMM-TEST1234');
      expect(am.message).toContain('Test Hotel');
      expect(or.title).toContain('JIMM-TEST1234');
      expect(or.smsBody).toContain('FUDHATAMEERA');
    });
  });

  describe('In-App & SMS Enqueue + Duplicate Prevention', () => {
    it('creates IN_APP + SMS when enabled, consented, and phone is valid', async () => {
      const createdPayloads: any[] = [];
      const mockTx: any = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: 101,
            phone: '0911223344',
            locale: Locale.en,
            smsNotificationsEnabled: true,
            smsConsentAt: new Date(),
          }),
        },
        notification: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockImplementation(async ({ data }: any) => {
            createdPayloads.push(data);
            return { id: createdPayloads.length * 10 };
          }),
        },
      };

      const result = await NotificationService.enqueueReservationEvent(mockTx, {
        eventType: 'RESERVATION_SUBMITTED',
        reservationId: 50,
        bookingRef: 'JIMM-SUBMIT01',
        userId: 101,
        hotelName: 'Test Hotel',
        entitySubKey: 'submitted',
        templateParams: { accommodationAmount: 3000, currency: 'ETB' },
      });

      expect(result.inAppNotificationId).toBe(10);
      expect(result.smsNotificationId).toBe(20);
      expect(createdPayloads).toHaveLength(2);
      expect(createdPayloads[0].channel).toBe(NotificationChannel.IN_APP);
      expect(createdPayloads[0].status).toBe(NotificationStatus.SENT);
      expect(createdPayloads[1].channel).toBe(NotificationChannel.SMS);
      expect(createdPayloads[1].status).toBe(NotificationStatus.PENDING);
      expect(createdPayloads[1].recipient).toBe('+251911223344');
    });

    it('skips SMS when disabled, consent is absent, or phone is invalid', async () => {
      const scenarios = [
        { smsNotificationsEnabled: false, smsConsentAt: new Date(), phone: '0911223344' },
        { smsNotificationsEnabled: true, smsConsentAt: null, phone: '0911223344' },
        { smsNotificationsEnabled: true, smsConsentAt: new Date(), phone: 'invalid-phone' },
      ];

      for (const scenario of scenarios) {
        const created: any[] = [];
        const mockTx: any = {
          user: { findUnique: vi.fn().mockResolvedValue({ id: 101, locale: Locale.en, ...scenario }) },
          notification: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation(async ({ data }: any) => {
              created.push(data);
              return { id: 1 };
            }),
          },
        };

        const res = await NotificationService.enqueueReservationEvent(mockTx, {
          eventType: 'RESERVATION_CANCELLED',
          reservationId: 51,
          bookingRef: 'JIMM-CANC0001',
          userId: 101,
          hotelName: 'Test Hotel',
          entitySubKey: 'cancelled',
        });

        expect(res.inAppNotificationId).toBe(1);
        expect(res.smsNotificationId).toBeNull();
        expect(created).toHaveLength(1);
        expect(created[0].channel).toBe(NotificationChannel.IN_APP);
      }
    });

    it('safely skips IN_APP and SMS when reservation has userId: null', async () => {
      const mockTx: any = {
        user: { findUnique: vi.fn() },
        notification: { findUnique: vi.fn(), create: vi.fn() },
      };

      const res = await NotificationService.enqueueReservationEvent(mockTx, {
        eventType: 'RESERVATION_SUBMITTED',
        reservationId: 52,
        bookingRef: 'JIMM-ANON0001',
        userId: null,
        hotelName: 'Test Hotel',
      });

      expect(res.inAppNotificationId).toBeNull();
      expect(res.smsNotificationId).toBeNull();
      expect(mockTx.notification.create).not.toHaveBeenCalled();
    });

    it('prevents duplicate IN_APP and SENT SMS on retry via idempotencyKey', async () => {
      const mockTx: any = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: 101,
            phone: '0911223344',
            locale: Locale.en,
            smsNotificationsEnabled: true,
            smsConsentAt: new Date(),
          }),
        },
        notification: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce({ id: 100 })
            .mockResolvedValueOnce({ id: 200, status: NotificationStatus.SENT }),
          create: vi.fn(),
        },
      };

      const res = await NotificationService.enqueueReservationEvent(mockTx, {
        eventType: 'PAYMENT_APPROVED',
        reservationId: 53,
        bookingRef: 'JIMM-DUP00001',
        userId: 101,
        hotelName: 'Test Hotel',
        entitySubKey: 'payment:9',
      });

      expect(res.inAppNotificationId).toBe(100);
      expect(res.smsNotificationId).toBeNull();
      expect(mockTx.notification.create).not.toHaveBeenCalled();
    });
  });

  describe('SMS Dispatch, Failure Isolation, and Retry Behavior', () => {
    it('marks SMS SENT on mock provider success and skips already SENT on duplicate dispatch', async () => {
      const updateMock = vi.fn().mockResolvedValue({});
      vi.spyOn(prisma.notification, 'findUnique')
        .mockResolvedValueOnce({
          id: 300,
          userId: 101,
          channel: NotificationChannel.SMS,
          recipient: '+251911223344',
          body: 'Test SMS',
          status: NotificationStatus.PENDING,
        } as any)
        .mockResolvedValueOnce({
          id: 300,
          userId: 101,
          channel: NotificationChannel.SMS,
          recipient: '+251911223344',
          body: 'Test SMS',
          status: NotificationStatus.SENT,
        } as any);
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 101,
        smsNotificationsEnabled: true,
        smsConsentAt: new Date(),
        isActive: true,
        deletedAt: null,
      } as any);
      vi.spyOn(prisma.notification, 'update').mockImplementation(updateMock);

      await NotificationService.dispatchSmsById(300);
      expect(MockSmsAdapter.getDispatchedMessages()).toHaveLength(1);
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 300 },
          data: expect.objectContaining({ status: NotificationStatus.SENT }),
        })
      );

      // Second dispatch on already SENT notification must not re-send
      await NotificationService.dispatchSmsById(300);
      expect(MockSmsAdapter.getDispatchedMessages()).toHaveLength(1);
    });

    it('records SMS failure without throwing and retries successfully later', async () => {
      MockSmsAdapter.setForcedFailure('Simulated gateway timeout');
      const updateMock = vi.fn().mockResolvedValue({});

      vi.spyOn(prisma.notification, 'findUnique').mockResolvedValue({
        id: 301,
        userId: 101,
        channel: NotificationChannel.SMS,
        recipient: '+251911223344',
        body: 'Test SMS',
        status: NotificationStatus.PENDING,
      } as any);
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 101,
        smsNotificationsEnabled: true,
        smsConsentAt: new Date(),
        isActive: true,
        deletedAt: null,
      } as any);
      vi.spyOn(prisma.notification, 'update').mockImplementation(updateMock);

      await expect(NotificationService.dispatchSmsById(301)).resolves.toBeUndefined();
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 301 },
          data: expect.objectContaining({
            status: NotificationStatus.FAILED,
            errorMessage: 'Simulated gateway timeout',
            retryCount: { increment: 1 },
          }),
        })
      );

      // Now recover provider and run retryFailedSms
      MockSmsAdapter.setForcedFailure(null);
      vi.spyOn(prisma.notification, 'findMany').mockResolvedValue([{ id: 301 }] as any);
      vi.spyOn(prisma.notification, 'findUnique')
        .mockResolvedValueOnce({
          id: 301,
          userId: 101,
          channel: NotificationChannel.SMS,
          recipient: '+251911223344',
          body: 'Test SMS',
          status: NotificationStatus.FAILED,
        } as any)
        .mockResolvedValueOnce({ status: NotificationStatus.SENT } as any);

      const retryRes = await NotificationService.retryFailedSms({ notificationId: 301 });
      expect(retryRes).toEqual({ attempted: 1, succeeded: 1, failed: 0 });
    });
  });

  describe('Payment Verification & Rejection Integration with Notifications', () => {
    it('creates IN_APP notification on payment approval even when SMS fails', async () => {
      MockSmsAdapter.setForcedFailure('Gateway down');
      const createdNotifs: any[] = [];

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 55,
        reservationId: 2,
      } as any);

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        const tx: any = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          reservation: {
            findUnique: vi
              .fn()
              .mockResolvedValueOnce({
                id: 2,
                hotelId: 1,
                userId: 101,
                bookingRef: 'JIMM-KPGCSP5V',
                bookingType: BookingType.ONLINE,
                status: ReservationStatus.PENDING_VERIFICATION,
                accommodationSubtotal: 3000,
                platformFeeAmount: 100,
                currency: 'ETB',
              })
              .mockResolvedValueOnce({
                hotel: { name: 'Test Hotel' },
                guests: [{ phone: '0911223344' }],
              }),
            update: vi.fn().mockResolvedValue({
              id: 2,
              bookingRef: 'JIMM-KPGCSP5V',
              status: ReservationStatus.CONFIRMED,
            }),
          },
          payment: {
            findUnique: vi.fn().mockResolvedValue({
              id: 55,
              reservationId: 2,
              status: PaymentStatus.PENDING,
            }),
            update: vi.fn().mockResolvedValue({
              id: 55,
              status: PaymentStatus.VERIFIED,
            }),
          },
          paymentDecisionEvent: {
            create: vi.fn().mockResolvedValue({ id: 1, decision: PaymentDecision.VERIFIED }),
          },
          platformFeeRecord: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({ id: 1, feeAmount: 100 }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 1 }) },
          user: {
            findUnique: vi.fn().mockResolvedValue({
              id: 101,
              phone: '0911223344',
              locale: Locale.en,
              smsNotificationsEnabled: true,
              smsConsentAt: new Date(),
            }),
          },
          notification: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation(async ({ data }: any) => {
              createdNotifs.push(data);
              return { id: createdNotifs.length + 500 };
            }),
          },
        };
        return cb(tx);
      });

      vi.spyOn(prisma.notification, 'findUnique').mockResolvedValue({
        id: 502,
        userId: 101,
        channel: NotificationChannel.SMS,
        recipient: '+251911223344',
        body: 'Approved',
        status: NotificationStatus.PENDING,
      } as any);
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 101,
        smsNotificationsEnabled: true,
        smsConsentAt: new Date(),
        isActive: true,
        deletedAt: null,
      } as any);
      vi.spyOn(prisma.notification, 'update').mockResolvedValue({} as any);

      const res = await PaymentService.verifyPayment(1, 55, 10, {});
      expect(res.payment.status).toBe(PaymentStatus.VERIFIED);
      expect(res.reservation.status).toBe(ReservationStatus.CONFIRMED);
      expect(createdNotifs.some((n) => n.type === 'PAYMENT_APPROVED' && n.channel === 'IN_APP')).toBe(true);
      expect(createdNotifs.some((n) => n.type === 'PAYMENT_APPROVED' && n.channel === 'SMS')).toBe(true);
    });

    it('creates IN_APP notification on payment rejection', async () => {
      const createdNotifs: any[] = [];

      vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue({
        id: 56,
        reservationId: 2,
      } as any);

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
        const tx: any = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          reservation: {
            findUnique: vi
              .fn()
              .mockResolvedValueOnce({
                id: 2,
                hotelId: 1,
                userId: 101,
                bookingRef: 'JIMM-KPGCSP5V',
                bookingType: BookingType.ONLINE,
                status: ReservationStatus.PENDING_VERIFICATION,
                currency: 'ETB',
              })
              .mockResolvedValueOnce({
                hotel: { name: 'Test Hotel' },
                guests: [{ phone: '0911223344' }],
              }),
            update: vi.fn().mockResolvedValue({
              id: 2,
              bookingRef: 'JIMM-KPGCSP5V',
              status: ReservationStatus.REJECTED,
            }),
          },
          payment: {
            findUnique: vi.fn().mockResolvedValue({
              id: 56,
              reservationId: 2,
              status: PaymentStatus.PENDING,
            }),
            update: vi.fn().mockResolvedValue({
              id: 56,
              status: PaymentStatus.REJECTED,
            }),
          },
          paymentDecisionEvent: {
            create: vi.fn().mockResolvedValue({ id: 2, decision: PaymentDecision.REJECTED }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({ id: 2 }) },
          user: {
            findUnique: vi.fn().mockResolvedValue({
              id: 101,
              phone: '0911223344',
              locale: Locale.en,
              smsNotificationsEnabled: false,
              smsConsentAt: null,
            }),
          },
          notification: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation(async ({ data }: any) => {
              createdNotifs.push(data);
              return { id: 601 };
            }),
          },
        };
        return cb(tx);
      });

      const res = await PaymentService.rejectPayment(1, 56, 10, {
        rejectionReason: 'Unreadable receipt',
      });
      expect(res.payment.status).toBe(PaymentStatus.REJECTED);
      expect(res.reservation.status).toBe(ReservationStatus.REJECTED);
      expect(createdNotifs).toHaveLength(1);
      expect(createdNotifs[0].type).toBe('PAYMENT_REJECTED');
      expect(createdNotifs[0].body).toContain('Unreadable receipt');
    });
  });

  describe('Guest Notification API Endpoints & Ownership Security', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/notifications');
      expect(res.status).toBe(401);
    });

    it('returns authenticated guest notifications and unread count', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(guest1AuthUser as any);
      vi.spyOn(prisma.notification, 'count')
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(1);
      vi.spyOn(prisma.notification, 'findMany').mockResolvedValue([
        {
          id: 901,
          type: 'PAYMENT_APPROVED',
          channel: NotificationChannel.IN_APP,
          subject: 'Payment Approved (JIMM-KPGCSP5V)',
          body: 'Confirmed',
          status: NotificationStatus.SENT,
          readAt: null,
          sentAt: new Date(),
          createdAt: new Date(),
          reservationId: 2,
          reservation: {
            id: 2,
            bookingRef: 'JIMM-KPGCSP5V',
            status: ReservationStatus.CONFIRMED,
            hotel: { id: 1, name: 'Test Hotel' },
          },
        },
      ] as any);

      const res = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${guest1Tokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.unreadCount).toBe(1);
      expect(res.body.data.notifications).toHaveLength(1);
      expect(res.body.data.notifications[0].bookingRef).toBe('JIMM-KPGCSP5V');
    });

    it('prevents guest2 from marking guest1 notification as read', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(guest2AuthUser as any);
      vi.spyOn(prisma.notification, 'findFirst').mockResolvedValue(null);

      const res = await request(app)
        .patch('/api/notifications/901/read')
        .set('Authorization', `Bearer ${guest2Tokens.accessToken}`);

      expect(res.status).toBe(404);
    });

    it('marks own notification as read', async () => {
      const now = new Date();
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(guest1AuthUser as any);
      vi.spyOn(prisma.notification, 'findFirst').mockResolvedValue({
        id: 901,
        userId: 101,
        channel: NotificationChannel.IN_APP,
        readAt: null,
      } as any);
      vi.spyOn(prisma.notification, 'update').mockResolvedValue({
        id: 901,
        readAt: now,
      } as any);

      const res = await request(app)
        .patch('/api/notifications/901/read')
        .set('Authorization', `Bearer ${guest1Tokens.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.isRead).toBe(true);
    });

    it('requires explicit consent when enabling SMS preference', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(guest1AuthUser as any);

      const badRes = await request(app)
        .patch('/api/notifications/preferences/sms')
        .set('Authorization', `Bearer ${guest1Tokens.accessToken}`)
        .send({ smsNotificationsEnabled: true, consentAccepted: false });

      expect(badRes.status).toBe(400);
    });
  });
});
