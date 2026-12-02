import { z } from 'zod';
import { Locale, HotelPaymentProvider } from '@prisma/client';

export const createHotelSchema = z.object({
  name: z.string().min(2, 'Hotel name must be at least 2 characters'),
  slug: z
    .string()
    .min(2, 'Slug must be at least 2 characters')
    .regex(/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens'),
  city: z.string().min(2, 'City is required'),
  subCity: z.string().optional(),
  woreda: z.string().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  starRating: z.number().int().min(1).max(5).optional(),
  contactPhone: z.string().min(5).max(32).optional(),
  contactEmail: z.string().email('Invalid email address').optional(),
});

export const updateHotelProfileSchema = z.object({
  name: z.string().min(2).optional(),
  slug: z
    .string()
    .min(2)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  city: z.string().min(2).optional(),
  subCity: z.string().optional(),
  woreda: z.string().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  starRating: z.number().int().min(1).max(5).optional(),
  contactPhone: z.string().min(5).max(32).optional(),
  contactEmail: z.string().email().optional(),
});

export const hotelTranslationSchema = z.object({
  locale: z.nativeEnum(Locale),
  name: z.string().min(1, 'Translated name is required'),
  description: z.string().optional(),
  addressText: z.string().optional(),
  amenities: z.array(z.string()).optional(),
});

export const hotelPaymentAccountSchema = z
  .object({
    provider: z.nativeEnum(HotelPaymentProvider),
    accountName: z.string().trim().min(2, 'Account name must be at least 2 characters'),
    accountNumber: z.string().trim().min(2, 'Account number is required'),
    bankName: z.string().trim().optional(),
    isActive: z.boolean().optional().default(true),
  })
  .refine(
    (data) => {
      if (data.provider === HotelPaymentProvider.BANK_TRANSFER) {
        return !!data.bankName && data.bankName.trim().length > 0;
      }
      return true;
    },
    {
      message: 'Bank name is required when provider is BANK_TRANSFER',
      path: ['bankName'],
    }
  );

export const setHotelApprovalSchema = z.object({
  isApproved: z.boolean(),
});

export const setHotelActiveSchema = z.object({
  isActive: z.boolean(),
});

export type CreateHotelInput = z.infer<typeof createHotelSchema>;
export type UpdateHotelProfileInput = z.infer<typeof updateHotelProfileSchema>;
export type HotelTranslationInput = z.infer<typeof hotelTranslationSchema>;
export type HotelPaymentAccountInput = z.infer<typeof hotelPaymentAccountSchema>;
export type SetHotelApprovalInput = z.infer<typeof setHotelApprovalSchema>;
export type SetHotelActiveInput = z.infer<typeof setHotelActiveSchema>;
