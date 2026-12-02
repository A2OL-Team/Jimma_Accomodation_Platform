import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import {
  Locale,
  NotificationChannel,
  NotificationStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import { NotificationService } from '../services/notification.service';
import { MockSmsAdapter, SmsService } from '../services/sms.service';

describe('Stage 28 / Correction 6: Independent Notification Language, Consent & Dispatch Protection', () => {
  const guestAuthUser = {
    id: 501,
    uuid: 'guest-uuid-501',
    email: 'guest501@example.com',
    role: UserRole.GUEST,
    phone: '+251911223344',
    locale: Locale.en,
    notificationLocale: Locale.en,
    smsNotificationsEnabled: false,
    smsConsentAt: null,
    isActive: true,
    deletedAt: null,
    hotelUser: null,
  };

  const guestTokens = TokenUtil.generateTokens({
    userId: guestAuthUser.id,
    uuid: guestAuthUser.uuid,
    role: guestAuthUser.role,
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    SmsService.setAdapterForTesting(null);
    MockSmsAdapter.clearDispatchedMessages();
    MockSmsAdapter.setForcedFailure(null);
  });

  afterEach(() => {
    SmsService.setAdapterForTesting(null);
    MockSmsAdapter.clearDispatchedMessages();
    MockSmsAdapter.setForcedFailure(null);
  });

  describe('Database defaults & independent notification language', () => {
    it('defines notificationLocale defaulting to English (en) on Prisma User model', () => {
      const userModel = Prisma.dmmf.datamodel.models.find((m) => m.name === 'User');
      const field = userModel?.fields.find((f) => f.name === 'notificationLocale');
      expect(field).toBeDefined();
      expect(field?.type).toBe('Locale');
      expect(field?.default).toBe('en');
    });

    it('renders Amharic and Afaan Oromo notifications from notificationLocale independently of UI locale', async () => {
      for (const testCase of [
        { uiLocale: Locale.en, notifLocale: Locale.am, expectedInApp: 'ጸድቋል', expectedSms: 'ጸድቋል' },
        { uiLocale: Locale.am, notifLocale: Locale.or, expectedInApp: 'mirkaneeffameera', expectedSms: 'FUDHATAMEERA' },
      ]) {
        const created: any[] = [];
        const mockTx: any = {
          user: {
            findUnique: vi.fn().mockResolvedValue({
              id: 501,
              phone: '0911223344',
              locale: testCase.uiLocale,
              notificationLocale: testCase.notifLocale,
              smsNotificationsEnabled: true,
              smsConsentAt: new Date(),
            }),
          },
          notification: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation(async ({ data }: any) => {
              created.push(data);
              return { id: created.length };
            }),
          },
        };

        await NotificationService.enqueueReservationEvent(mockTx, {
          eventType: 'PAYMENT_APPROVED',
          reservationId: 77,
          bookingRef: 'JIMM-LANG0001',
          userId: 501,
          hotelName: 'YOOYA Hotel',
          entitySubKey: 'payment:77',
        });

        expect(created).toHaveLength(2);
        expect(created[0].channel).toBe(NotificationChannel.IN_APP);
        expect(created[0].body).toContain(testCase.expectedInApp);
        expect(created[1].channel).toBe(NotificationChannel.SMS);
        expect(created[1].body).toContain(testCase.expectedSms);
      }
    });
  });

  describe('SMS consent, disabling, and explicit consent withdrawal', () => {
    it('rejects enabling SMS without explicit consentAccepted: true', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(guestAuthUser as any);

      const res = await request(app)
        .patch('/api/notifications/preferences')
        .set('Authorization', `Bearer ${guestTokens.accessToken}`)
        .send({ smsNotificationsEnabled: true, consentAccepted: false });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects enabling SMS when user has no valid Ethiopian phone number', async () => {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        ...guestAuthUser,
        phone: null,
      } as any);

      const res = await request(app)
        .patch('/api/notifications/preferences')
        .set('Authorization', `Bearer ${guestTokens.accessToken}`)
        .send({ smsNotificationsEnabled: true, consentAccepted: true });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('valid Ethiopian phone number');
    });

    it('records consent timestamp and audit log when enabling SMS with consent', async () => {
      const now = new Date('2026-12-01T08:00:00Z');
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(guestAuthUser as any);

      const auditSpy = vi.fn().mockResolvedValue({ id: 1 });
      const userUpdateSpy = vi.fn().mockResolvedValue({
        id: guestAuthUser.id,
        phone: guestAuthUser.phone,
        notificationLocale: Locale.am,
        smsNotificationsEnabled: true,
        smsConsentAt: now,
      });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) =>
        cb({
          user: { update: userUpdateSpy },
          notification: { updateMany: vi.fn() },
          auditLog: { create: auditSpy },
        })
      );

      const res = await request(app)
        .patch('/api/notifications/preferences')
        .set('Authorization', `Bearer ${guestTokens.accessToken}`)
        .send({
          smsNotificationsEnabled: true,
          consentAccepted: true,
          notificationLocale: 'am',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.smsNotificationsEnabled).toBe(true);
      expect(res.body.data.smsConsentAt).toBeTruthy();
      expect(res.body.data.notificationLocale).toBe('am');
      expect(userUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            smsNotificationsEnabled: true,
            smsConsentAt: expect.any(Date),
            notificationLocale: Locale.am,
          }),
        })
      );
      expect(auditSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'user.sms_preference_updated',
            userId: guestAuthUser.id,
          }),
        })
      );
    });

    it('clears smsConsentAt and cancels pending SMS when disabling SMS', async () => {
      const optedInUser = {
        ...guestAuthUser,
        smsNotificationsEnabled: true,
        smsConsentAt: new Date('2026-12-01T07:00:00Z'),
      };
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(optedInUser as any);

      const cancelManySpy = vi.fn().mockResolvedValue({ count: 1 });
      const auditSpy = vi.fn().mockResolvedValue({ id: 2 });
      const userUpdateSpy = vi.fn().mockResolvedValue({
        id: optedInUser.id,
        phone: optedInUser.phone,
        notificationLocale: Locale.en,
        smsNotificationsEnabled: false,
        smsConsentAt: null,
      });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) =>
        cb({
          user: { update: userUpdateSpy },
          notification: { updateMany: cancelManySpy },
          auditLog: { create: auditSpy },
        })
      );

      const res = await request(app)
        .patch('/api/notifications/preferences/sms')
        .set('Authorization', `Bearer ${guestTokens.accessToken}`)
        .send({ smsNotificationsEnabled: false });

      expect(res.status).toBe(200);
      expect(res.body.data.smsNotificationsEnabled).toBe(false);
      expect(res.body.data.smsConsentAt).toBeNull();
      expect(userUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            smsNotificationsEnabled: false,
            smsConsentAt: null,
          }),
        })
      );
      expect(cancelManySpy).toHaveBeenCalled();
      expect(auditSpy).toHaveBeenCalled();
    });

    it('withdraws SMS consent immediately, clears timestamp, cancels pending SMS, and audits withdrawal', async () => {
      const optedInUser = {
        ...guestAuthUser,
        smsNotificationsEnabled: true,
        smsConsentAt: new Date('2026-12-01T07:00:00Z'),
      };
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(optedInUser as any);

      const cancelManySpy = vi.fn().mockResolvedValue({ count: 2 });
      const auditSpy = vi.fn().mockResolvedValue({ id: 3 });
      const userUpdateSpy = vi.fn().mockResolvedValue({
        id: optedInUser.id,
        phone: optedInUser.phone,
        notificationLocale: Locale.en,
        smsNotificationsEnabled: false,
        smsConsentAt: null,
      });

      vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) =>
        cb({
          user: { update: userUpdateSpy },
          notification: { updateMany: cancelManySpy },
          auditLog: { create: auditSpy },
        })
      );

      const res = await request(app)
        .patch('/api/notifications/preferences')
        .set('Authorization', `Bearer ${guestTokens.accessToken}`)
        .send({ smsNotificationsEnabled: false, withdrawConsent: true });

      expect(res.status).toBe(200);
      expect(res.body.data.smsNotificationsEnabled).toBe(false);
      expect(res.body.data.smsConsentAt).toBeNull();
      expect(auditSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'user.sms_consent_withdrawn',
            userId: optedInUser.id,
          }),
        })
      );
      expect(cancelManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: optedInUser.id,
            channel: NotificationChannel.SMS,
          }),
          data: expect.objectContaining({
            status: NotificationStatus.CANCELLED,
          }),
        })
      );
    });
  });

  describe('Dispatch & retry consent protection', () => {
    it('blocks queued SMS dispatch and marks CANCELLED when user withdraws consent before dispatch', async () => {
      const sendSpy = vi.fn();
      SmsService.setAdapterForTesting({ name: 'mock', sendSms: sendSpy });

      vi.spyOn(prisma.notification, 'findUnique').mockResolvedValueOnce({
        id: 801,
        userId: 501,
        channel: NotificationChannel.SMS,
        recipient: '+251911223344',
        body: 'Queued message',
        status: NotificationStatus.PENDING,
        providerMessageId: null,
      } as any);
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: 501,
        smsNotificationsEnabled: false,
        smsConsentAt: null,
        isActive: true,
        deletedAt: null,
      } as any);
      const updateSpy = vi.spyOn(prisma.notification, 'update').mockResolvedValueOnce({} as any);

      await NotificationService.dispatchSmsById(801);

      expect(sendSpy).not.toHaveBeenCalled();
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 801 },
          data: expect.objectContaining({
            status: NotificationStatus.CANCELLED,
            providerStatus: 'cancelled_by_opt_out',
          }),
        })
      );
    });

    it('blocks retryFailedSms from sending after user opts out', async () => {
      const sendSpy = vi.fn();
      SmsService.setAdapterForTesting({ name: 'mock', sendSms: sendSpy });

      vi.spyOn(prisma.notification, 'findMany').mockResolvedValueOnce([{ id: 802 }] as any);
      vi.spyOn(prisma.notification, 'findUnique')
        .mockResolvedValueOnce({
          id: 802,
          userId: 501,
          channel: NotificationChannel.SMS,
          recipient: '+251911223344',
          body: 'Failed SMS',
          status: NotificationStatus.FAILED,
          providerMessageId: null,
        } as any)
        .mockResolvedValueOnce({ status: NotificationStatus.CANCELLED } as any);
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: 501,
        smsNotificationsEnabled: false,
        smsConsentAt: null,
        isActive: true,
        deletedAt: null,
      } as any);
      const updateSpy = vi.spyOn(prisma.notification, 'update').mockResolvedValueOnce({} as any);

      const retryResult = await NotificationService.retryFailedSms({ notificationId: 802 });

      expect(sendSpy).not.toHaveBeenCalled();
      expect(retryResult).toEqual({ attempted: 1, succeeded: 0, failed: 1 });
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 802 },
          data: expect.objectContaining({ status: NotificationStatus.CANCELLED }),
        })
      );
    });

    it('keeps IN_APP notifications active after SMS opt-out', async () => {
      const created: any[] = [];
      const mockTx: any = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            id: 501,
            phone: '+251911223344',
            locale: Locale.en,
            notificationLocale: Locale.en,
            smsNotificationsEnabled: false,
            smsConsentAt: null,
          }),
        },
        notification: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockImplementation(async ({ data }: any) => {
            created.push(data);
            return { id: 1 };
          }),
        },
      };

      const res = await NotificationService.enqueueReservationEvent(mockTx, {
        eventType: 'RESERVATION_CONFIRMED',
        reservationId: 88,
        bookingRef: 'JIMM-INAPP01',
        userId: 501,
        hotelName: 'YOOYA Hotel',
        entitySubKey: 'confirmed',
      });

      expect(res.inAppNotificationId).toBe(1);
      expect(res.smsNotificationId).toBeNull();
      expect(created).toHaveLength(1);
      expect(created[0].channel).toBe(NotificationChannel.IN_APP);
    });
  });
});
