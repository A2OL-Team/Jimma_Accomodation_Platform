import path from 'path';
import fs from 'fs';
import {
  Prisma,
  PaymentMethod,
  PaymentStatus,
  PaymentAttemptResult,
  PaymentDecision,
  ReservationStatus,
  BookingType,
  HotelPaymentProvider,
  FeeSettlementStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { storageProvider, UploadedFileMeta } from '../lib/storage';
import { AuditService } from './audit.service';
import { NotificationService } from './notification.service';
import { validateFileContent } from '../utils/file-validation.util';
import { withDbRetry } from '../utils/db-retry.util';
import {
  SubmitPaymentProofInput,
  VerifyPaymentInput,
  RejectPaymentInput,
  ListPaymentsQueryInput,
} from '../validations/payment.validation';

export function validateUploadedFileSignature(file: Express.Multer.File): {
  isValid: boolean;
  detectedExtension: string;
  detectedMime: string;
} {
  const result = validateFileContent(file, { allowPdf: true });
  return {
    isValid: result.isValid,
    detectedExtension: result.detectedExtension,
    detectedMime: result.detectedMime,
  };
}

export class PaymentService {
  /**
   * Guest Payment Proof Submission
   * Validates reservation eligibility, selected payment account compatibility,
   * inspects binary file signature, records Payment and PaymentAttempt,
   * transitions reservation to PENDING_VERIFICATION, and records audit trail.
   */
  static async submitPaymentProof(
    input: SubmitPaymentProofInput,
    file?: Express.Multer.File,
    ipAddress?: string,
    userAgent?: string
  ) {
    // 1. Validate and normalize reference
    if (!input.referenceNumber || !input.referenceNumber.trim()) {
      throw new AppError('Transaction reference cannot be empty', 400);
    }
    const normalizedRef = input.referenceNumber.trim().toUpperCase();

    // 2. Find reservation with guests
    const reservation = await prisma.reservation.findUnique({
      where: { bookingRef: input.bookingRef },
      include: {
        guests: true,
        hotel: {
          select: {
            id: true,
            name: true,
            isActive: true,
            isApproved: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new AppError('Reservation not found with the provided details', 404);
    }

    // 3. Verify guest contact matches primary or named guest
    const trimmedContact = input.contact.trim().toLowerCase();
    const guestMatches = reservation.guests.some((g) => {
      const emailMatches = g.email && g.email.toLowerCase() === trimmedContact;
      const phoneMatches =
        g.phone && g.phone.replace(/[\s-]/g, '') === trimmedContact.replace(/[\s-]/g, '');
      return emailMatches || phoneMatches;
    });

    if (!guestMatches) {
      throw new AppError('Reservation not found with the provided details', 404);
    }

    // 4. Check reservation eligibility
    if (reservation.status === ReservationStatus.PENDING_VERIFICATION) {
      throw new AppError(
        'Payment proof has already been submitted and is currently pending hotel verification',
        409
      );
    }

    if (reservation.status === ReservationStatus.CONFIRMED) {
      throw new AppError('Reservation is already confirmed', 400);
    }

    if (reservation.status === ReservationStatus.EXPIRED) {
      throw new AppError('Reservation hold has expired. Inventory is no longer held.', 400);
    }

    if (
      reservation.status === ReservationStatus.CANCELLED ||
      reservation.status === ReservationStatus.REJECTED
    ) {
      throw new AppError(
        `Reservation is in ${reservation.status} status and cannot accept payment`,
        400
      );
    }

    if (reservation.status !== ReservationStatus.PENDING_PAYMENT) {
      throw new AppError(
        `Cannot submit payment for reservation in ${reservation.status} status`,
        400
      );
    }

    // Check expiration timestamp for PENDING_PAYMENT
    if (reservation.expiresAt && reservation.expiresAt.getTime() <= Date.now()) {
      throw new AppError('Reservation payment window has expired', 400);
    }

    // 5. Validate booking type and payment method compatibility
    if (reservation.bookingType === BookingType.ONLINE && input.paymentMethod === PaymentMethod.CASH) {
      throw new AppError(
        'Cash payment is not supported for online reservations. Please use Telebirr, CBE Birr, or Bank Transfer.',
        400
      );
    }

    // 6. Select and validate Hotel Payment Account
    let selectedAccount: {
      id: number;
      hotelId: number;
      provider: HotelPaymentProvider;
      accountName: string;
      accountNumber: string;
      bankName: string | null;
      isActive: boolean;
    } | null = null;

    if (input.paymentAccountId) {
      const account = await prisma.hotelPaymentAccount.findUnique({
        where: { id: input.paymentAccountId },
      });

      if (!account || account.hotelId !== reservation.hotelId) {
        throw new AppError('Selected payment account does not belong to this hotel', 400);
      }

      if (!account.isActive) {
        throw new AppError('Selected hotel payment account is inactive or disabled', 400);
      }

      // Check provider compatibility with submitted payment method
      if (
        (input.paymentMethod === PaymentMethod.TELEBIRR &&
          account.provider !== HotelPaymentProvider.TELEBIRR) ||
        (input.paymentMethod === PaymentMethod.CBE_BIRR &&
          account.provider !== HotelPaymentProvider.CBE_BIRR) ||
        (input.paymentMethod === PaymentMethod.BANK_TRANSFER &&
          account.provider !== HotelPaymentProvider.BANK_TRANSFER) ||
        (input.paymentMethod === PaymentMethod.CASH &&
          account.provider !== HotelPaymentProvider.CASH)
      ) {
        throw new AppError(
          `Payment account provider (${account.provider}) does not match submitted payment method (${input.paymentMethod})`,
          400
        );
      }

      selectedAccount = account;
    } else {
      // If paymentAccountId was not explicitly provided by the guest
      if (
        input.paymentMethod === PaymentMethod.CASH ||
        input.paymentMethod === PaymentMethod.OTHER
      ) {
        selectedAccount = null;
      } else {
        const matchingAccounts = await prisma.hotelPaymentAccount.findMany({
          where: {
            hotelId: reservation.hotelId,
            isActive: true,
            provider: input.paymentMethod as unknown as HotelPaymentProvider,
          },
        });

        if (matchingAccounts.length === 0) {
          throw new AppError(
            `Hotel does not have an active payment account for method ${input.paymentMethod}`,
            400
          );
        }

        if (matchingAccounts.length > 1) {
          throw new AppError(
            `Hotel has multiple active accounts for ${input.paymentMethod}. Please specify paymentAccountId.`,
            400
          );
        }

        selectedAccount = matchingAccounts[0];
      }
    }

    if (reservation.bookingType === BookingType.ONLINE && !selectedAccount) {
      throw new AppError('A valid payment account is required for online reservations', 400);
    }

    // 7. Duplicate payment submission pre-checks
    const existingPayment = await prisma.payment.findFirst({
      where: {
        reservationId: reservation.id,
        status: { in: [PaymentStatus.PENDING, PaymentStatus.VERIFIED] },
      },
    });

    if (existingPayment) {
      throw new AppError('An active payment record already exists for this reservation', 409);
    }

    // Account-scoped duplicate reference pre-check
    if (selectedAccount) {
      const duplicateRef = await prisma.payment.findFirst({
        where: {
          paymentAccountId: selectedAccount.id,
          referenceNumber: normalizedRef,
        },
      });

      if (duplicateRef) {
        throw new AppError(
          'A payment with this transaction reference has already been submitted for this account',
          409
        );
      }
    }

    // 8. Validate and upload payment proof file (if provided) outside transaction
    let uploadMeta: UploadedFileMeta | null = null;
    if (file) {
      // Validate file size (max 5 MB)
      if (file.size > 5 * 1024 * 1024) {
        throw new AppError('Payment proof file size exceeds the 5 MB limit', 400);
      }

      // Inspect binary content signature (magic bytes)
      const sig = validateUploadedFileSignature(file);
      if (!sig.isValid) {
        throw new AppError(
          'Invalid file content signature. Allowed formats are JPEG, PNG, WEBP, and PDF.',
          400
        );
      }

      // Override original extension and mime type with verified values to prevent script execution
      const sanitizedFile: Express.Multer.File = {
        ...file,
        originalname: `receipt_${Date.now()}${sig.detectedExtension}`,
        mimetype: sig.detectedMime,
      };

      uploadMeta = await storageProvider.upload(sanitizedFile, 'receipts');
    }

    // 9. Atomic database transaction with retry on transient locks
    try {
      const result = await withDbRetry(async () => {
        return await prisma.$transaction(async (tx) => {
          // Lock selected payment account if applicable
          let lockedAccount = selectedAccount;
          if (selectedAccount) {
            await tx.$queryRaw`SELECT id FROM hotel_payment_accounts WHERE id = ${selectedAccount.id} FOR UPDATE`;
            const acc = await tx.hotelPaymentAccount.findUnique({
              where: { id: selectedAccount.id },
            });
            if (!acc || !acc.isActive || acc.hotelId !== reservation.hotelId) {
              throw new AppError('Selected hotel payment account is inactive or disabled', 400);
            }
            lockedAccount = acc;
          }

          // Lock reservation
          await tx.$queryRaw`SELECT id FROM reservations WHERE id = ${reservation.id} FOR UPDATE`;
          const lockedRes = await tx.reservation.findUnique({
            where: { id: reservation.id },
          });

          if (!lockedRes) {
            throw new AppError('Reservation not found', 404);
          }

          if (lockedRes.status !== ReservationStatus.PENDING_PAYMENT) {
            if (lockedRes.status === ReservationStatus.PENDING_VERIFICATION) {
              throw new AppError(
                'Payment proof has already been submitted and is currently pending hotel verification',
                409
              );
            }
            throw new AppError(
              `Cannot submit payment for reservation in ${lockedRes.status} status`,
              400
            );
          }

          if (lockedRes.expiresAt && lockedRes.expiresAt.getTime() <= Date.now()) {
            throw new AppError('Reservation payment window has expired', 400);
          }

          // Re-check active payment inside lock
          const activePay = await tx.payment.findFirst({
            where: {
              reservationId: lockedRes.id,
              status: { in: [PaymentStatus.PENDING, PaymentStatus.VERIFIED] },
            },
          });
          if (activePay) {
            throw new AppError('An active payment record already exists for this reservation', 409);
          }

          // Re-check account-scoped duplicate reference inside lock
          if (lockedAccount) {
            const dup = await tx.payment.findFirst({
              where: {
                paymentAccountId: lockedAccount.id,
                referenceNumber: normalizedRef,
              },
            });
            if (dup) {
              throw new AppError(
                'A payment with this transaction reference has already been submitted for this account',
                409
              );
            }
          }

          // Create Payment record
          const payment = await tx.payment.create({
            data: {
              reservationId: lockedRes.id,
              paymentAccountId: lockedAccount ? lockedAccount.id : null,
              snapshotProvider: lockedAccount ? lockedAccount.provider : null,
              snapshotAccountName: lockedAccount ? lockedAccount.accountName : null,
              snapshotAccountNumber: lockedAccount ? lockedAccount.accountNumber : null,
              snapshotBankName: lockedAccount ? lockedAccount.bankName : null,
              amount: lockedRes.totalAmount,
              currency: lockedRes.currency || 'ETB',
              method: input.paymentMethod,
              status: PaymentStatus.PENDING,
              referenceNumber: normalizedRef,
              receiptImageKey: uploadMeta ? uploadMeta.storageKey : null,
              paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
            },
          });

          // Create PaymentAttempt record (append-only, never modified)
          await tx.paymentAttempt.create({
            data: {
              paymentId: payment.id,
              attemptNumber: 1,
              referenceNumber: normalizedRef,
              receiptImageKey: uploadMeta ? uploadMeta.storageKey : null,
              submittedAt: new Date(),
              result: PaymentAttemptResult.PENDING,
            },
          });

          // Transition reservation status to PENDING_VERIFICATION
          const updatedReservation = await tx.reservation.update({
            where: { id: lockedRes.id },
            data: {
              status: ReservationStatus.PENDING_VERIFICATION,
              paymentSubmittedAt: new Date(),
            },
          });

          // Record AuditLog
          await AuditService.record(
            {
              userId: lockedRes.userId || null,
              action: 'payment.submitted',
              entityType: 'Payment',
              entityId: payment.id,
              newValues: {
                reservationId: lockedRes.id,
                bookingRef: lockedRes.bookingRef,
                paymentMethod: input.paymentMethod,
                referenceNumber: normalizedRef,
                amount: Number(payment.amount),
                receiptUploaded: Boolean(uploadMeta),
              },
              ipAddress,
              userAgent,
            },
            tx
          );

          const resContext = await tx.reservation.findUnique({
            where: { id: lockedRes.id },
            select: {
              hotel: { select: { name: true } },
              guests: { where: { isPrimary: true }, select: { phone: true } },
            },
          });

          const notifResult = await NotificationService.enqueueReservationEvent(tx, {
            eventType: 'PAYMENT_PROOF_SUBMITTED',
            reservationId: lockedRes.id,
            bookingRef: lockedRes.bookingRef,
            userId: lockedRes.userId,
            hotelName: resContext?.hotel?.name,
            guestPhone: resContext?.guests?.[0]?.phone,
            entitySubKey: `payment:${payment.id}`,
            templateParams: {
              accommodationAmount: Number(lockedRes.accommodationSubtotal),
              currency: lockedRes.currency,
            },
          });

          return {
            payment,
            reservation: updatedReservation,
            pendingSmsNotificationId: notifResult.smsNotificationId,
          };
        });
      });

      await NotificationService.dispatchSmsById(result.pendingSmsNotificationId);

      return {
        paymentId: result.payment.id,
        uuid: result.payment.uuid,
        status: result.payment.status,
        amount: Number(result.payment.amount),
        currency: result.payment.currency,
        referenceNumber: result.payment.referenceNumber,
        paidAt: result.payment.paidAt,
        reservationStatus: result.reservation.status,
        hasReceipt: Boolean(uploadMeta),
      };
    } catch (dbError: any) {
      // Prevent orphaned file on transaction failure
      if (uploadMeta) {
        await storageProvider.delete(uploadMeta.storageKey).catch((cleanupError) => {
          console.error(
            `Failed to clean up receipt file ${uploadMeta.storageKey} after transaction failure:`,
            cleanupError
          );
        });
      }
      if (dbError instanceof Prisma.PrismaClientKnownRequestError && dbError.code === 'P2002') {
        throw new AppError(
          'A payment with this transaction reference has already been submitted for this account',
          409
        );
      }
      throw dbError;
    }
  }

  /**
   * Hotel Staff Payment Verification
   * Updates Payment to VERIFIED, Reservation to CONFIRMED,
   * creates PlatformFeeRecord for ONLINE reservations (exact 100 ETB snapshot),
   * creates PaymentDecisionEvent, and records audit logs atomically.
   */
  static async verifyPayment(
    hotelId: number,
    paymentId: number,
    staffUserId: number,
    _input: VerifyPaymentInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    const paymentPre = await prisma.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, reservationId: true },
    });

    if (!paymentPre) {
      throw new AppError('Payment record not found', 404);
    }

    const result = await withDbRetry(async () => {
      return await prisma.$transaction(async (tx) => {
        // 1. Lock Reservation first
        await tx.$queryRaw`SELECT id FROM reservations WHERE id = ${paymentPre.reservationId} FOR UPDATE`;
        const reservation = await tx.reservation.findUnique({
          where: { id: paymentPre.reservationId },
        });

        if (!reservation) {
          throw new AppError('Reservation record not found', 404);
        }

        if (reservation.hotelId !== hotelId) {
          throw new AppError('Access denied: cannot verify payment for another hotel property', 403);
        }

        if (reservation.status !== ReservationStatus.PENDING_VERIFICATION) {
          throw new AppError(
            `Cannot verify payment for reservation in ${reservation.status} status`,
            400
          );
        }

        // 2. Lock Payment second
        await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId} FOR UPDATE`;
        const payment = await tx.payment.findUnique({
          where: { id: paymentId },
        });

        if (!payment) {
          throw new AppError('Payment record not found', 404);
        }

        if (payment.reservationId !== reservation.id) {
          throw new AppError('Payment does not belong to the locked reservation', 400);
        }

        if (payment.status !== PaymentStatus.PENDING) {
          if (payment.status === PaymentStatus.VERIFIED) {
            throw new AppError('Payment has already been verified', 400);
          }
          if (payment.status === PaymentStatus.REJECTED) {
            throw new AppError('Cannot verify a previously rejected payment', 400);
          }
          throw new AppError(`Cannot verify payment in ${payment.status} status`, 400);
        }

        // 3. Insert exactly one PaymentDecisionEvent
        await tx.paymentDecisionEvent.create({
          data: {
            paymentId: payment.id,
            actorUserId: staffUserId,
            decision: PaymentDecision.VERIFIED,
            notes: _input?.notes || null,
          },
        });

        // 4. Update Payment status
        const updatedPayment = await tx.payment.update({
          where: { id: paymentId },
          data: {
            status: PaymentStatus.VERIFIED,
            verifiedById: staffUserId,
            verifiedAt: new Date(),
          },
        });

        // 5. Update Reservation to CONFIRMED
        const updatedReservation = await tx.reservation.update({
          where: { id: reservation.id },
          data: {
            status: ReservationStatus.CONFIRMED,
            paymentVerifiedAt: new Date(),
            confirmedAt: new Date(),
            confirmedById: staffUserId,
          },
        });

        // 6. Create PlatformFeeRecord ONLY for ONLINE confirmed reservations
        let platformFeeRecord = null;
        if (reservation.bookingType === BookingType.ONLINE) {
          const existingFee = await tx.platformFeeRecord.findUnique({
            where: { reservationId: reservation.id },
          });

          if (!existingFee) {
            platformFeeRecord = await tx.platformFeeRecord.create({
              data: {
                reservationId: reservation.id,
                hotelId: reservation.hotelId,
                feeAmount: reservation.platformFeeAmount,
                currency: reservation.currency || 'ETB',
                status: FeeSettlementStatus.PENDING,
              },
            });
          } else {
            platformFeeRecord = existingFee;
          }
        }

        // 7. Record Audit Logs
        await AuditService.record(
          {
            userId: staffUserId,
            action: 'payment.verified',
            entityType: 'Payment',
            entityId: paymentId,
            oldValues: { status: payment.status },
            newValues: { status: PaymentStatus.VERIFIED, verifiedById: staffUserId },
            ipAddress,
            userAgent,
          },
          tx
        );

        await AuditService.record(
          {
            userId: staffUserId,
            action: 'reservation.confirmed',
            entityType: 'Reservation',
            entityId: reservation.id,
            oldValues: { status: reservation.status },
            newValues: {
              status: ReservationStatus.CONFIRMED,
              confirmedById: staffUserId,
              platformFeeCreated: Boolean(platformFeeRecord),
              platformFeeAmount: platformFeeRecord ? Number(platformFeeRecord.feeAmount) : 0,
            },
            ipAddress,
            userAgent,
          },
          tx
        );

        const resContext = await tx.reservation.findUnique({
          where: { id: reservation.id },
          select: {
            hotel: { select: { name: true } },
            guests: { where: { isPrimary: true }, select: { phone: true } },
          },
        });

        const notifResult = await NotificationService.enqueueReservationEvent(tx, {
          eventType: 'PAYMENT_APPROVED',
          reservationId: reservation.id,
          bookingRef: reservation.bookingRef,
          userId: reservation.userId,
          hotelName: resContext?.hotel?.name,
          guestPhone: resContext?.guests?.[0]?.phone,
          entitySubKey: `payment:${payment.id}`,
          templateParams: {
            accommodationAmount: Number(reservation.accommodationSubtotal),
            currency: reservation.currency,
          },
        });

        return {
          payment: updatedPayment,
          reservation: updatedReservation,
          platformFeeRecord,
          pendingSmsNotificationId: notifResult.smsNotificationId,
        };
      });
    });

    await NotificationService.dispatchSmsById(result.pendingSmsNotificationId);

    return {
      payment: result.payment,
      reservation: result.reservation,
      platformFeeRecord: result.platformFeeRecord,
    };
  }

  /**
   * Hotel Staff Payment Rejection
   * Updates Payment to REJECTED with reason, transitions Reservation to REJECTED,
   * creates PaymentDecisionEvent, does not set verifiedById/verifiedAt,
   * does not create fee record, and records audit.
   */
  static async rejectPayment(
    hotelId: number,
    paymentId: number,
    staffUserId: number,
    input: RejectPaymentInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    const paymentPre = await prisma.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, reservationId: true },
    });

    if (!paymentPre) {
      throw new AppError('Payment record not found', 404);
    }

    const result = await withDbRetry(async () => {
      return await prisma.$transaction(async (tx) => {
        // 1. Lock Reservation first
        await tx.$queryRaw`SELECT id FROM reservations WHERE id = ${paymentPre.reservationId} FOR UPDATE`;
        const reservation = await tx.reservation.findUnique({
          where: { id: paymentPre.reservationId },
        });

        if (!reservation) {
          throw new AppError('Reservation record not found', 404);
        }

        if (reservation.hotelId !== hotelId) {
          throw new AppError('Access denied: cannot reject payment for another hotel property', 403);
        }

        if (reservation.status !== ReservationStatus.PENDING_VERIFICATION) {
          throw new AppError(
            `Cannot reject payment for reservation in ${reservation.status} status`,
            400
          );
        }

        // 2. Lock Payment second
        await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId} FOR UPDATE`;
        const payment = await tx.payment.findUnique({
          where: { id: paymentId },
        });

        if (!payment) {
          throw new AppError('Payment record not found', 404);
        }

        if (payment.reservationId !== reservation.id) {
          throw new AppError('Payment does not belong to the locked reservation', 400);
        }

        if (payment.status !== PaymentStatus.PENDING) {
          if (payment.status === PaymentStatus.VERIFIED) {
            throw new AppError('Cannot reject an already verified payment', 400);
          }
          if (payment.status === PaymentStatus.REJECTED) {
            throw new AppError('Payment is already rejected', 400);
          }
          throw new AppError(`Cannot reject payment in ${payment.status} status`, 400);
        }

        // 3. Insert exactly one PaymentDecisionEvent
        await tx.paymentDecisionEvent.create({
          data: {
            paymentId: payment.id,
            actorUserId: staffUserId,
            decision: PaymentDecision.REJECTED,
            notes: input.rejectionReason,
          },
        });

        // 4. Update Payment status (Explicitly DO NOT set verifiedById or verifiedAt)
        const updatedPayment = await tx.payment.update({
          where: { id: paymentId },
          data: {
            status: PaymentStatus.REJECTED,
            rejectionReason: input.rejectionReason,
          },
        });

        // 5. Update Reservation to REJECTED
        const updatedReservation = await tx.reservation.update({
          where: { id: reservation.id },
          data: {
            status: ReservationStatus.REJECTED,
            rejectedAt: new Date(),
            rejectedById: staffUserId,
            rejectionReason: input.rejectionReason,
          },
        });

        // 6. Audit logging
        await AuditService.record(
          {
            userId: staffUserId,
            action: 'payment.rejected',
            entityType: 'Payment',
            entityId: paymentId,
            oldValues: { status: payment.status },
            newValues: {
              status: PaymentStatus.REJECTED,
              rejectionReason: input.rejectionReason,
            },
            ipAddress,
            userAgent,
          },
          tx
        );

        await AuditService.record(
          {
            userId: staffUserId,
            action: 'reservation.rejected',
            entityType: 'Reservation',
            entityId: reservation.id,
            oldValues: { status: reservation.status },
            newValues: {
              status: ReservationStatus.REJECTED,
              rejectionReason: input.rejectionReason,
            },
            ipAddress,
            userAgent,
          },
          tx
        );

        const resContext = await tx.reservation.findUnique({
          where: { id: reservation.id },
          select: {
            hotel: { select: { name: true } },
            guests: { where: { isPrimary: true }, select: { phone: true } },
          },
        });

        const notifResult = await NotificationService.enqueueReservationEvent(tx, {
          eventType: 'PAYMENT_REJECTED',
          reservationId: reservation.id,
          bookingRef: reservation.bookingRef,
          userId: reservation.userId,
          hotelName: resContext?.hotel?.name,
          guestPhone: resContext?.guests?.[0]?.phone,
          entitySubKey: `payment:${payment.id}`,
          templateParams: {
            reason: input.rejectionReason,
          },
        });

        return {
          payment: updatedPayment,
          reservation: updatedReservation,
          pendingSmsNotificationId: notifResult.smsNotificationId,
        };
      });
    });

    await NotificationService.dispatchSmsById(result.pendingSmsNotificationId);

    return {
      payment: result.payment,
      reservation: result.reservation,
    };
  }

  /**
   * List Payments Awaiting Verification (Tenant-Scoped)
   */
  static async listAwaitingPayments(hotelId: number, query: ListPaymentsQueryInput) {
    const where: Prisma.PaymentWhereInput = {
      reservation: { hotelId },
      status: query.status || PaymentStatus.PENDING,
    };

    const total = await prisma.payment.count({ where });
    const payments = await prisma.payment.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        reservation: {
          select: {
            id: true,
            bookingRef: true,
            bookingType: true,
            totalAmount: true,
            platformFeeAmount: true,
            status: true,
            checkInDate: true,
            checkOutDate: true,
            guests: { where: { isPrimary: true } },
          },
        },
        paymentAccount: {
          select: {
            id: true,
            provider: true,
            accountName: true,
            accountNumber: true,
            bankName: true,
          },
        },
      },
    });

    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      payments: payments.map((p) => ({
        id: p.id,
        uuid: p.uuid,
        amount: Number(p.amount),
        currency: p.currency,
        method: p.method,
        status: p.status,
        referenceNumber: p.referenceNumber,
        paidAt: p.paidAt,
        createdAt: p.createdAt,
        hasReceipt: Boolean(p.receiptImageKey),
        reservation: p.reservation,
        paymentAccount: p.paymentAccount,
      })),
    };
  }

  /**
   * Get Single Payment Details (Tenant-Scoped)
   */
  static async getPaymentDetails(hotelId: number, paymentId: number) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        reservation: {
          include: {
            guests: true,
            allocations: {
              include: {
                room: { select: { roomNumber: true, roomType: true } },
                bed: { select: { label: true } },
              },
            },
          },
        },
        paymentAccount: true,
        verifiedBy: {
          select: { id: true, firstName: true, lastName: true, role: true },
        },
        attempts: {
          orderBy: { attemptNumber: 'desc' },
        },
        decisionEvent: true,
      },
    });

    if (!payment || payment.reservation.hotelId !== hotelId) {
      throw new AppError('Payment not found for this hotel property', 404);
    }

    return {
      id: payment.id,
      uuid: payment.uuid,
      amount: Number(payment.amount),
      currency: payment.currency,
      method: payment.method,
      status: payment.status,
      referenceNumber: payment.referenceNumber,
      hasReceipt: Boolean(payment.receiptImageKey),
      paidAt: payment.paidAt,
      verifiedAt: payment.verifiedAt,
      verifiedBy: payment.verifiedBy,
      rejectionReason: payment.rejectionReason,
      snapshotProvider: payment.snapshotProvider,
      snapshotAccountName: payment.snapshotAccountName,
      snapshotAccountNumber: payment.snapshotAccountNumber,
      snapshotBankName: payment.snapshotBankName,
      reservation: payment.reservation,
      attempts: payment.attempts,
      decisionEvent: payment.decisionEvent,
    };
  }

  /**
   * Secure Receipt Image Retrieval (Tenant-Scoped)
   * Streams verified file directly from storage without exposing storage keys.
   */
  static async getReceiptFile(hotelId: number, paymentId: number): Promise<{
    filePath: string;
    mimeType: string;
    fileName: string;
  }> {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { reservation: { select: { hotelId: true } } },
    });

    if (!payment || payment.reservation.hotelId !== hotelId) {
      throw new AppError('Payment not found for this hotel property', 404);
    }

    if (!payment.receiptImageKey) {
      throw new AppError('No receipt image was uploaded for this payment', 404);
    }

    // Resolve full path securely using process.cwd() / uploads
    const baseDir = path.resolve(process.cwd(), 'uploads');
    const safeKey = payment.receiptImageKey.replace(/\.\./g, '');
    const filePath = path.join(baseDir, safeKey);

    if (!fs.existsSync(filePath)) {
      throw new AppError('Receipt file not found on disk', 404);
    }

    const ext = path.extname(filePath).toLowerCase();
    let mimeType = 'application/octet-stream';
    if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
    else if (ext === '.png') mimeType = 'image/png';
    else if (ext === '.pdf') mimeType = 'application/pdf';
    else if (ext === '.webp') mimeType = 'image/webp';

    return {
      filePath,
      mimeType,
      fileName: `receipt_${payment.id}${ext}`,
    };
  }
}
