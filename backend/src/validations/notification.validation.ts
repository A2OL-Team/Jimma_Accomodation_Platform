import { Locale } from '@prisma/client';
import { z } from 'zod';

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const updateSmsPreferenceSchema = z
  .object({
    smsNotificationsEnabled: z.boolean().optional(),
    consentAccepted: z.boolean().optional(),
    withdrawConsent: z.boolean().optional(),
    notificationLocale: z.nativeEnum(Locale).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasChange =
      data.smsNotificationsEnabled !== undefined ||
      data.withdrawConsent === true ||
      data.notificationLocale !== undefined;

    if (!hasChange) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one notification preference field is required',
      });
    }

    if (
      data.smsNotificationsEnabled === true &&
      data.withdrawConsent !== true &&
      data.consentAccepted !== true
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['consentAccepted'],
        message: 'Explicit SMS consent is required to enable SMS notifications',
      });
    }
  });

export const smsStatusQuerySchema = z.object({
  reservationId: z.coerce.number().int().positive().optional(),
});

export type ListNotificationsQueryInput = z.infer<typeof listNotificationsQuerySchema>;
export type UpdateSmsPreferenceInput = z.infer<typeof updateSmsPreferenceSchema>;
