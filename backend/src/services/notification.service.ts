import {
  Locale,
  NotificationChannel,
  NotificationStatus,
  Prisma,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { maskPhoneNumber, normalizeEthiopianPhone } from '../utils/phone.util';
import { SmsHubAdapter, SmsService } from './sms.service';
import {
  NotificationEventType,
  NotificationTemplateParams,
  renderNotificationTemplate,
} from './notification-templates';
import { AuditService } from './audit.service';
import { ListNotificationsQueryInput, UpdateSmsPreferenceInput } from '../validations/notification.validation';

export interface EnqueueReservationNotificationInput {
  eventType: NotificationEventType;
  reservationId: number;
  bookingRef: string;
  userId?: number | null;
  hotelName?: string | null;
  guestPhone?: string | null;
  guestLocale?: Locale | string | null;
  entitySubKey?: string;
  templateParams?: Partial<NotificationTemplateParams>;
}

export interface EnqueuedNotificationResult {
  inAppNotificationId: number | null;
  smsNotificationId: number | null;
}

export class NotificationService {
  /**
   * Enqueues IN_APP and (if consented + valid phone) SMS notifications inside
   * an active Prisma transaction. Idempotency keys prevent duplicate records
   * when operations are retried.
   *
   * SMS dispatch MUST be executed after transaction commit via `dispatchSmsById`.
   */
  static async enqueueReservationEvent(
    tx: Prisma.TransactionClient,
    input: EnqueueReservationNotificationInput
  ): Promise<EnqueuedNotificationResult> {
    const subKey = input.entitySubKey || 'default';
    if (!tx?.notification?.findUnique || !tx?.notification?.create) {
      return { inAppNotificationId: null, smsNotificationId: null };
    }

    let userRecord: {
      id: number;
      phone: string | null;
      locale: Locale;
      notificationLocale: Locale;
      smsNotificationsEnabled: boolean;
      smsConsentAt: Date | null;
    } | null = null;

    if (input.userId && tx?.user?.findUnique) {
      userRecord = await tx.user.findUnique({
        where: { id: input.userId },
        select: {
          id: true,
          phone: true,
          locale: true,
          notificationLocale: true,
          smsNotificationsEnabled: true,
          smsConsentAt: true,
        },
      });
    }

    const effectiveLocale = userRecord
      ? userRecord.notificationLocale ?? Locale.en
      : input.guestLocale || Locale.en;
    const rendered = renderNotificationTemplate(input.eventType, effectiveLocale, {
      bookingRef: input.bookingRef,
      hotelName: input.hotelName,
      ...input.templateParams,
    });

    let inAppNotificationId: number | null = null;
    let smsNotificationId: number | null = null;

    // 1. IN_APP notification (only for authenticated guest userId; never attach userId:null to another user)
    if (userRecord) {
      const inAppKey = `IN_APP:${input.eventType}:res:${input.reservationId}:${subKey}`;
      const existingInApp = await tx.notification.findUnique({
        where: { idempotencyKey: inAppKey },
        select: { id: true },
      });

      if (!existingInApp) {
        const created = await tx.notification.create({
          data: {
            userId: userRecord.id,
            reservationId: input.reservationId,
            type: input.eventType,
            channel: NotificationChannel.IN_APP,
            recipient: `user:${userRecord.id}`,
            subject: rendered.title,
            body: rendered.message,
            status: NotificationStatus.SENT,
            sentAt: new Date(),
            idempotencyKey: inAppKey,
          },
          select: { id: true },
        });
        inAppNotificationId = created.id;
      } else {
        inAppNotificationId = existingInApp.id;
      }
    }

    // 2. SMS notification (requires authenticated user consent + valid Ethiopian phone)
    if (
      userRecord &&
      userRecord.smsNotificationsEnabled &&
      userRecord.smsConsentAt !== null
    ) {
      const rawPhone = input.guestPhone || userRecord.phone;
      const normalizedPhone = normalizeEthiopianPhone(rawPhone);

      if (normalizedPhone) {
        const smsKey = `SMS:${input.eventType}:res:${input.reservationId}:${subKey}`;
        const existingSms = await tx.notification.findUnique({
          where: { idempotencyKey: smsKey },
          select: { id: true, status: true },
        });

        if (!existingSms) {
          const createdSms = await tx.notification.create({
            data: {
              userId: userRecord.id,
              reservationId: input.reservationId,
              type: input.eventType,
              channel: NotificationChannel.SMS,
              recipient: normalizedPhone,
              subject: rendered.title,
              body: rendered.smsBody,
              status: NotificationStatus.PENDING,
              idempotencyKey: smsKey,
            },
            select: { id: true },
          });
          smsNotificationId = createdSms.id;
        } else if (
          existingSms.status === NotificationStatus.PENDING ||
          existingSms.status === NotificationStatus.FAILED
        ) {
          // Safe retry for not-yet-sent SMS without duplicating SENT/DELIVERED
          smsNotificationId = existingSms.id;
        }
      }
    }

    return { inAppNotificationId, smsNotificationId };
  }

  /**
   * Dispatches a single SMS notification after the business transaction commits.
   * Never throws: records provider failure on the Notification row without reversing
   * any payment or reservation state.
   */
  static async dispatchSmsById(notificationId: number | null | undefined): Promise<void> {
    if (!notificationId) return;

    try {
      const notif = await prisma.notification.findUnique({
        where: { id: notificationId },
      });

      if (!notif || notif.channel !== NotificationChannel.SMS) {
        return;
      }

      // Prevent duplicate dispatch if already queued/accepted/sent/delivered/cancelled
      if (
        notif.status === NotificationStatus.QUEUED ||
        notif.status === NotificationStatus.SENT ||
        notif.status === NotificationStatus.DELIVERED ||
        notif.status === NotificationStatus.CANCELLED ||
        Boolean(notif.providerMessageId)
      ) {
        return;
      }

      // Re-verify live SMS consent immediately before contacting the provider
      const currentUser = notif.userId
        ? await prisma.user.findUnique({
            where: { id: notif.userId },
            select: {
              id: true,
              smsNotificationsEnabled: true,
              smsConsentAt: true,
              isActive: true,
              deletedAt: true,
            },
          })
        : null;

      if (
        !currentUser ||
        currentUser.deletedAt !== null ||
        !currentUser.isActive ||
        currentUser.smsNotificationsEnabled !== true ||
        currentUser.smsConsentAt === null
      ) {
        await prisma.notification.update({
          where: { id: notif.id },
          data: {
            status: NotificationStatus.CANCELLED,
            providerStatus: 'cancelled_by_opt_out',
            errorMessage: 'SMS cancelled: user has not granted or has withdrawn SMS consent',
          },
        });
        return;
      }

      const result = await SmsService.sendSms(notif.recipient, notif.body);

      if (result.success) {
        const mappedStatus = this.mapProviderStatusToNotificationStatus(result.providerStatus);
        const now = new Date();
        await prisma.notification.update({
          where: { id: notif.id },
          data: {
            status: mappedStatus,
            sentAt: mappedStatus === NotificationStatus.SENT || mappedStatus === NotificationStatus.DELIVERED ? now : null,
            deliveredAt: mappedStatus === NotificationStatus.DELIVERED ? now : null,
            providerMessageId: result.messageId || null,
            providerRequestId: result.requestId || null,
            providerStatus: result.providerStatus || null,
            errorMessage: null,
          },
        });
      } else {
        await prisma.notification.update({
          where: { id: notif.id },
          data: {
            status: NotificationStatus.FAILED,
            providerMessageId: result.messageId || notif.providerMessageId || null,
            providerRequestId: result.requestId || notif.providerRequestId || null,
            providerStatus: result.providerStatus || 'failed',
            errorMessage: (result.error || 'SMS delivery failed').slice(0, 500),
            retryCount: { increment: 1 },
          },
        });
      }
    } catch (err) {
      // Never propagate SMS errors to reservation/payment callers
      console.error(`SMS dispatch error for notification #${notificationId}:`, err);
    }
  }

  /**
   * Retries failed or pending SMS notifications without duplicating SENT/DELIVERED ones.
   */
  static async retryFailedSms(options?: {
    notificationId?: number;
    maxRetries?: number;
  }): Promise<{ attempted: number; succeeded: number; failed: number }> {
    const maxRetries = options?.maxRetries ?? 3;
    const where: Prisma.NotificationWhereInput = {
      channel: NotificationChannel.SMS,
      status: { in: [NotificationStatus.PENDING, NotificationStatus.FAILED] },
      providerMessageId: null,
      retryCount: { lt: maxRetries },
      ...(options?.notificationId ? { id: options.notificationId } : {}),
    };

    const pending = await prisma.notification.findMany({
      where,
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });

    let succeeded = 0;
    let failed = 0;

    for (const item of pending) {
      await this.dispatchSmsById(item.id);
      const updated = await prisma.notification.findUnique({
        where: { id: item.id },
        select: { status: true },
      });
      if (updated?.status === NotificationStatus.SENT || updated?.status === NotificationStatus.QUEUED) {
        succeeded++;
      } else {
        failed++;
      }
    }

    return { attempted: pending.length, succeeded, failed };
  }

  /**
   * Lists IN_APP notifications strictly for the authenticated user.
   */
  static async listMyNotifications(userId: number, query: ListNotificationsQueryInput) {
    const { page, limit, unreadOnly } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.NotificationWhereInput = {
      userId,
      channel: NotificationChannel.IN_APP,
      ...(unreadOnly ? { readAt: null } : {}),
    };

    const [total, unreadCount, items] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.count({
        where: {
          userId,
          channel: NotificationChannel.IN_APP,
          readAt: null,
        },
      }),
      prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          type: true,
          channel: true,
          subject: true,
          body: true,
          status: true,
          readAt: true,
          sentAt: true,
          createdAt: true,
          reservationId: true,
          reservation: {
            select: {
              id: true,
              bookingRef: true,
              status: true,
              hotel: {
                select: { id: true, name: true },
              },
            },
          },
        },
      }),
    ]);

    return {
      total,
      unreadCount,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      notifications: items.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.subject || n.type,
        message: n.body,
        channel: n.channel,
        status: n.status,
        isRead: n.readAt !== null,
        readAt: n.readAt,
        sentAt: n.sentAt,
        createdAt: n.createdAt,
        reservationId: n.reservationId,
        bookingRef: n.reservation?.bookingRef || null,
        reservationStatus: n.reservation?.status || null,
        hotelName: n.reservation?.hotel?.name || null,
      })),
    };
  }

  /**
   * Returns unread IN_APP notification count strictly for the authenticated user.
   */
  static async getUnreadCount(userId: number): Promise<number> {
    return prisma.notification.count({
      where: {
        userId,
        channel: NotificationChannel.IN_APP,
        readAt: null,
      },
    });
  }

  /**
   * Marks a single IN_APP notification as read after verifying ownership.
   */
  static async markAsRead(userId: number, notificationId: number) {
    const existing = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId,
        channel: NotificationChannel.IN_APP,
      },
    });

    if (!existing) {
      throw new AppError('Notification not found', 404);
    }

    if (existing.readAt) {
      return {
        id: existing.id,
        isRead: true,
        readAt: existing.readAt,
      };
    }

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
      select: { id: true, readAt: true },
    });

    return {
      id: updated.id,
      isRead: true,
      readAt: updated.readAt,
    };
  }

  /**
   * Returns SMS delivery statuses for the authenticated guest's notifications
   * with phone numbers masked.
   */
  static async getMySmsDeliveryStatuses(userId: number, reservationId?: number) {
    const items = await prisma.notification.findMany({
      where: {
        userId,
        channel: NotificationChannel.SMS,
        ...(reservationId ? { reservationId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        type: true,
        recipient: true,
        status: true,
        providerMessageId: true,
        providerRequestId: true,
        providerStatus: true,
        errorMessage: true,
        retryCount: true,
        sentAt: true,
        deliveredAt: true,
        createdAt: true,
        reservationId: true,
        reservation: {
          select: { bookingRef: true },
        },
      },
    });

    return items.map((item) => ({
      id: item.id,
      type: item.type,
      recipientMasked: maskPhoneNumber(item.recipient),
      status: item.status,
      providerMessageId: item.providerMessageId,
      providerRequestId: item.providerRequestId,
      providerStatus: item.providerStatus,
      errorMessage: item.errorMessage,
      retryCount: item.retryCount,
      sentAt: item.sentAt,
      deliveredAt: item.deliveredAt,
      createdAt: item.createdAt,
      reservationId: item.reservationId,
      bookingRef: item.reservation?.bookingRef || null,
    }));
  }

  /**
   * Maps provider-reported status string to NotificationStatus.
   * Never marks a message as DELIVERED unless explicitly reported as 'delivered'.
   */
  static mapProviderStatusToNotificationStatus(
    providerStatus?: string | null
  ): NotificationStatus {
    const normalized = providerStatus?.trim().toLowerCase();
    switch (normalized) {
      case 'queued':
      case 'accepted':
      case 'pending':
        return NotificationStatus.QUEUED;
      case 'sent':
        return NotificationStatus.SENT;
      case 'delivered':
        return NotificationStatus.DELIVERED;
      case 'failed':
      case 'undelivered':
        return NotificationStatus.FAILED;
      default:
        // Backward-compatible default for MockSmsAdapter / generic HTTP adapters without providerStatus
        return NotificationStatus.SENT;
    }
  }

  /**
   * Refreshes an SMS notification's delivery status from the provider using GET /api/messages/{message_id}.
   * Never resends the SMS.
   */
  static async refreshSmsStatus(userId: number, notificationId: number) {
    const notif = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId,
        channel: NotificationChannel.SMS,
      },
    });

    if (!notif) {
      throw new AppError('SMS notification not found', 404);
    }

    if (!notif.providerMessageId) {
      throw new AppError('Notification does not have a provider message ID for lookup', 400);
    }

    const lookup = await SmsService.getMessageStatus(notif.providerMessageId);
    if (!lookup.success) {
      throw new AppError(lookup.error || 'Failed to look up SMS status', 502);
    }

    const nextStatus = lookup.providerStatus
      ? this.mapProviderStatusToNotificationStatus(lookup.providerStatus)
      : notif.status;

    // Never downgrade a DELIVERED notification
    const finalStatus =
      notif.status === NotificationStatus.DELIVERED
        ? NotificationStatus.DELIVERED
        : nextStatus;

    const now = new Date();
    const updated = await prisma.notification.update({
      where: { id: notif.id },
      data: {
        status: finalStatus,
        providerStatus: lookup.providerStatus ?? notif.providerStatus,
        providerRequestId: lookup.requestId ?? notif.providerRequestId,
        sentAt:
          notif.sentAt ??
          (finalStatus === NotificationStatus.SENT || finalStatus === NotificationStatus.DELIVERED
            ? now
            : null),
        deliveredAt:
          notif.deliveredAt ?? (finalStatus === NotificationStatus.DELIVERED ? now : null),
        errorMessage:
          finalStatus === NotificationStatus.FAILED
            ? notif.errorMessage ?? `SMSHub reported status "${lookup.providerStatus}"`
            : null,
      },
      select: {
        id: true,
        status: true,
        providerMessageId: true,
        providerRequestId: true,
        providerStatus: true,
        sentAt: true,
        deliveredAt: true,
        errorMessage: true,
      },
    });

    return updated;
  }

  /**
   * Processes an inbound SMSHub webhook event idempotently after HMAC-SHA256 verification.
   * Supports: message.sent, message.failed, message.delivered, message.undelivered.
   */
  static async handleSmsHubWebhook(input: {
    rawBody: Buffer | string | undefined;
    signatureHeader: string | undefined;
    payload: Record<string, unknown>;
  }) {
    const isValidSig = SmsHubAdapter.verifyWebhookSignature(
      input.rawBody,
      input.signatureHeader
    );
    if (!isValidSig) {
      throw new AppError('Invalid SMSHub webhook signature', 401);
    }

    const body = input.payload || {};
    const dataObj =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data)
        ? (body.data as Record<string, unknown>)
        : undefined;

    const eventType =
      typeof body.event === 'string'
        ? body.event.trim()
        : typeof body.type === 'string'
          ? body.type.trim()
          : '';

    const messageId =
      typeof dataObj?.message_id === 'string'
        ? dataObj.message_id.trim()
        : typeof body.message_id === 'string'
          ? body.message_id.trim()
          : '';

    const rawEventId =
      typeof body.event_id === 'string' && body.event_id.trim()
        ? body.event_id.trim()
        : typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : '';

    if (!eventType || !messageId || !rawEventId) {
      throw new AppError('Malformed SMSHub webhook payload: missing event_id, event, or message_id', 400);
    }

    const requestId =
      typeof body.request_id === 'string'
        ? body.request_id.trim()
        : typeof dataObj?.request_id === 'string'
          ? dataObj.request_id.trim()
          : undefined;

    const errorDetail =
      typeof dataObj?.error === 'string'
        ? dataObj.error
        : typeof dataObj?.reason === 'string'
          ? dataObj.reason
          : typeof body.error === 'string'
            ? body.error
            : undefined;

    return prisma.$transaction(async (tx) => {
      const existingEvent = await tx.smsWebhookEvent.findUnique({
        where: { eventId: rawEventId },
        select: { id: true },
      });

      if (existingEvent) {
        return { processed: true, duplicate: true, eventId: rawEventId, messageId };
      }

      await tx.smsWebhookEvent.create({
        data: {
          provider: 'smshub',
          eventId: rawEventId,
          eventType,
          messageId,
          payload: body as Prisma.InputJsonValue,
        },
      });

      const notif = await tx.notification.findFirst({
        where: {
          channel: NotificationChannel.SMS,
          providerMessageId: messageId,
        },
      });

      if (!notif) {
        return {
          processed: true,
          duplicate: false,
          matched: false,
          eventId: rawEventId,
          messageId,
        };
      }

      const now = new Date();
      let nextStatus = notif.status;
      let nextProviderStatus = notif.providerStatus;
      let nextSentAt = notif.sentAt;
      let nextDeliveredAt = notif.deliveredAt;
      let nextError = notif.errorMessage;

      switch (eventType) {
        case 'message.sent':
          if (notif.status !== NotificationStatus.DELIVERED) {
            nextStatus = NotificationStatus.SENT;
          }
          nextProviderStatus = 'sent';
          nextSentAt = notif.sentAt ?? now;
          nextError = null;
          break;
        case 'message.delivered':
          nextStatus = NotificationStatus.DELIVERED;
          nextProviderStatus = 'delivered';
          nextSentAt = notif.sentAt ?? now;
          nextDeliveredAt = notif.deliveredAt ?? now;
          nextError = null;
          break;
        case 'message.failed':
          if (notif.status !== NotificationStatus.DELIVERED) {
            nextStatus = NotificationStatus.FAILED;
          }
          nextProviderStatus = 'failed';
          nextError = (errorDetail || 'SMSHub reported delivery failure').slice(0, 500);
          break;
        case 'message.undelivered':
          if (notif.status !== NotificationStatus.DELIVERED) {
            nextStatus = NotificationStatus.FAILED;
          }
          nextProviderStatus = 'undelivered';
          nextError = (errorDetail || 'SMSHub reported message undelivered').slice(0, 500);
          break;
        default:
          // Unknown event type — recorded for idempotency, no status mutation
          break;
      }

      await tx.notification.update({
        where: { id: notif.id },
        data: {
          status: nextStatus,
          providerStatus: nextProviderStatus,
          providerRequestId: requestId ?? notif.providerRequestId,
          sentAt: nextSentAt,
          deliveredAt: nextDeliveredAt,
          errorMessage: nextError,
        },
      });

      return {
        processed: true,
        duplicate: false,
        matched: true,
        eventId: rawEventId,
        messageId,
        status: nextStatus,
      };
    });
  }

  /**
   * Returns the authenticated user's notification preferences.
   */
  static async getNotificationPreferences(userId: number) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phone: true,
        notificationLocale: true,
        smsNotificationsEnabled: true,
        smsConsentAt: true,
        deletedAt: true,
      },
    });

    if (!user || user.deletedAt !== null) {
      throw new AppError('User account not found', 404);
    }

    return {
      inAppEnabled: true as const,
      smsNotificationsEnabled: user.smsNotificationsEnabled,
      smsConsentAt: user.smsConsentAt,
      notificationLocale: user.notificationLocale ?? Locale.en,
      hasValidEthiopianPhone: normalizeEthiopianPhone(user.phone) !== null,
      phoneMasked: maskPhoneNumber(user.phone),
    };
  }

  /**
   * Updates the authenticated user's notification preferences, SMS consent,
   * consent withdrawal, and independent notification language.
   */
  static async updateSmsPreference(
    userId: number,
    input: UpdateSmsPreferenceInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phone: true,
        notificationLocale: true,
        smsNotificationsEnabled: true,
        smsConsentAt: true,
        deletedAt: true,
      },
    });

    if (!existing || existing.deletedAt !== null) {
      throw new AppError('User account not found', 404);
    }

    const isExplicitWithdraw = input.withdrawConsent === true;
    const isDisablingSms = input.smsNotificationsEnabled === false;
    const isEnablingSms = input.smsNotificationsEnabled === true && !isExplicitWithdraw;

    if (isEnablingSms) {
      if (input.consentAccepted !== true) {
        throw new AppError(
          'Explicit SMS consent is required to enable SMS notifications',
          400
        );
      }
      if (!normalizeEthiopianPhone(existing.phone)) {
        throw new AppError(
          'A valid Ethiopian phone number is required to enable SMS notifications',
          400
        );
      }
    }

    const nextEnabled =
      isExplicitWithdraw || isDisablingSms
        ? false
        : isEnablingSms
          ? true
          : existing.smsNotificationsEnabled;

    const nextConsentAt =
      isExplicitWithdraw || isDisablingSms
        ? null
        : isEnablingSms
          ? new Date()
          : existing.smsConsentAt;

    const nextNotificationLocale =
      input.notificationLocale ?? existing.notificationLocale ?? Locale.en;

    const consentWasCleared =
      (isExplicitWithdraw || isDisablingSms) &&
      (existing.smsConsentAt !== null || existing.smsNotificationsEnabled);

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          smsNotificationsEnabled: nextEnabled,
          smsConsentAt: nextConsentAt,
          notificationLocale: nextNotificationLocale,
        },
        select: {
          id: true,
          phone: true,
          notificationLocale: true,
          smsNotificationsEnabled: true,
          smsConsentAt: true,
        },
      });

      // Immediately cancel any unsent/failed queued SMS if user disables SMS or withdraws consent
      if (!nextEnabled || nextConsentAt === null) {
        await tx.notification.updateMany({
          where: {
            userId,
            channel: NotificationChannel.SMS,
            status: { in: [NotificationStatus.PENDING, NotificationStatus.FAILED] },
          },
          data: {
            status: NotificationStatus.CANCELLED,
            providerStatus: 'cancelled_by_opt_out',
            errorMessage: 'SMS cancelled: user disabled SMS notifications or withdrew consent',
          },
        });
      }

      await AuditService.record(
        {
          userId,
          action: isExplicitWithdraw
            ? 'user.sms_consent_withdrawn'
            : 'user.sms_preference_updated',
          entityType: 'User',
          entityId: userId,
          oldValues: {
            smsNotificationsEnabled: existing.smsNotificationsEnabled,
            smsConsentAt: existing.smsConsentAt,
            notificationLocale: existing.notificationLocale,
          },
          newValues: {
            smsNotificationsEnabled: user.smsNotificationsEnabled,
            smsConsentAt: user.smsConsentAt,
            notificationLocale: user.notificationLocale,
            consentWithdrawn: consentWasCleared,
          },
          ipAddress,
          userAgent,
        },
        tx
      );

      return user;
    });

    return {
      inAppEnabled: true as const,
      smsNotificationsEnabled: updated.smsNotificationsEnabled,
      smsConsentAt: updated.smsConsentAt,
      notificationLocale: updated.notificationLocale,
      hasValidEthiopianPhone: normalizeEthiopianPhone(updated.phone) !== null,
      phoneMasked: maskPhoneNumber(updated.phone),
    };
  }
}
