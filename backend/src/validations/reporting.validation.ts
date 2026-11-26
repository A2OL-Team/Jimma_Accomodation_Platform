import { z } from 'zod';
import { BookingType, PaymentMethod, PaymentStatus, ReservationStatus } from '@prisma/client';

const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

export const hotelDashboardQuerySchema = z
  .object({
    startDate: z.string().regex(dateOnlyRegex, 'startDate must be YYYY-MM-DD').optional(),
    endDate: z.string().regex(dateOnlyRegex, 'endDate must be YYYY-MM-DD').optional(),
  })
  .refine(
    (data) => {
      if ((data.startDate && !data.endDate) || (!data.startDate && data.endDate)) {
        return false;
      }
      if (data.startDate && data.endDate) {
        return new Date(data.startDate) < new Date(data.endDate);
      }
      return true;
    },
    {
      message: 'Both startDate and endDate must be provided with endDate strictly after startDate',
      path: ['endDate'],
    }
  );

const baseReportQuerySchema = z.object({
  fromDate: z.string().regex(dateOnlyRegex, 'fromDate must be YYYY-MM-DD').optional(),
  toDate: z.string().regex(dateOnlyRegex, 'toDate must be YYYY-MM-DD').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const reservationReportQuerySchema = baseReportQuerySchema.extend({
  hotelId: z.coerce.number().int().positive().optional(),
  status: z.nativeEnum(ReservationStatus).optional(),
  bookingType: z.nativeEnum(BookingType).optional(),
});

export const paymentReportQuerySchema = baseReportQuerySchema.extend({
  hotelId: z.coerce.number().int().positive().optional(),
  status: z.nativeEnum(PaymentStatus).optional(),
  method: z.nativeEnum(PaymentMethod).optional(),
});

export const auditLogQuerySchema = baseReportQuerySchema.extend({
  actorUserId: z.coerce.number().int().positive().optional(),
  action: z.string().trim().min(1).max(100).optional(),
  entityType: z.string().trim().min(1).max(100).optional(),
  entityId: z.coerce.number().int().positive().optional(),
});

export type HotelDashboardQueryInput = z.infer<typeof hotelDashboardQuerySchema>;
export type ReservationReportQueryInput = z.infer<typeof reservationReportQuerySchema>;
export type PaymentReportQueryInput = z.infer<typeof paymentReportQuerySchema>;
export type AuditLogQueryInput = z.infer<typeof auditLogQuerySchema>;
