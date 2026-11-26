import { z } from 'zod';
import { PaymentMethod, PaymentStatus } from '@prisma/client';

export const submitPaymentProofSchema = z.object({
  bookingRef: z.string().trim().min(5, 'Booking reference is required').max(20),
  contact: z.string().trim().min(3, 'Guest email or phone number is required'),
  paymentMethod: z.nativeEnum(PaymentMethod),
  paymentAccountId: z.coerce.number().int().positive().optional(),
  referenceNumber: z.string().trim().min(3, 'Transaction reference is required').max(255),
  paidAt: z.string().datetime().optional(),
});

export type SubmitPaymentProofInput = z.infer<typeof submitPaymentProofSchema>;

export const verifyPaymentSchema = z.object({
  notes: z.string().trim().max(500).optional(),
});

export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;

export const rejectPaymentSchema = z.object({
  rejectionReason: z
    .string()
    .trim()
    .min(3, 'Rejection reason must be at least 3 characters')
    .max(500, 'Rejection reason cannot exceed 500 characters'),
});

export type RejectPaymentInput = z.infer<typeof rejectPaymentSchema>;

export const listPaymentsQuerySchema = z.object({
  status: z.nativeEnum(PaymentStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListPaymentsQueryInput = z.infer<typeof listPaymentsQuerySchema>;
