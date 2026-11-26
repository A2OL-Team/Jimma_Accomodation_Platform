import { z } from 'zod';
import { FeeSettlementStatus } from '@prisma/client';

const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

export const listHotelCommissionsQuerySchema = z.object({
  status: z.nativeEnum(FeeSettlementStatus).optional(),
  fromDate: z.string().regex(dateOnlyRegex, 'fromDate must be YYYY-MM-DD').optional(),
  toDate: z.string().regex(dateOnlyRegex, 'toDate must be YYYY-MM-DD').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listAdminCommissionsQuerySchema = listHotelCommissionsQuerySchema.extend({
  hotelId: z.coerce.number().int().positive().optional(),
});

export const settleHotelCommissionsSchema = z
  .object({
    amount: z.number().finite().positive('Settlement amount must be strictly positive'),
    settlementRef: z.string().trim().min(2, 'Settlement reference is required').max(255),
    feeRecordIds: z.array(z.number().int().positive()).min(1).optional(),
    settledAt: z
      .string()
      .refine((val) => !isNaN(Date.parse(val)), 'Invalid settledAt date')
      .optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const waiveCommissionSchema = z
  .object({
    reason: z.string().trim().min(3, 'Waiver reason must be at least 3 characters').max(500),
  })
  .strict();

export type ListHotelCommissionsQueryInput = z.infer<typeof listHotelCommissionsQuerySchema>;
export type ListAdminCommissionsQueryInput = z.infer<typeof listAdminCommissionsQuerySchema>;
export type SettleHotelCommissionsInput = z.infer<typeof settleHotelCommissionsSchema>;
export type WaiveCommissionInput = z.infer<typeof waiveCommissionSchema>;
