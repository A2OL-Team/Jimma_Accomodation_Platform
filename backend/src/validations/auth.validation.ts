import { z } from 'zod';
import { Locale, StaffPermission, UserRole } from '@prisma/client';

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'admin123',
  'letmein1',
  'welcome1',
  'changeme',
  'iloveyou',
  'abc12345',
  '00000000',
  '11111111',
]);

export const newPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .refine((val) => !COMMON_WEAK_PASSWORDS.has(val.trim().toLowerCase()), {
    message: 'Password is too common or weak; please choose a stronger password',
  })
  .refine((val) => !/^(.)\1+$/.test(val), {
    message: 'Password cannot consist of a single repeated character',
  });

export const loginSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required'),
});

export const registerGuestSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: newPasswordSchema,
  firstName: z.string().min(1, 'First name is required').max(100).optional(),
  lastName: z.string().min(1, 'Last name is required').max(100).optional(),
  phone: z.string().max(32).optional(),
});

export const createManagerSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: newPasswordSchema,
  firstName: z.string().min(1, 'First name is required').max(100).optional(),
  lastName: z.string().min(1, 'Last name is required').max(100).optional(),
  phone: z.string().max(32).optional(),
  hotelId: z.number().int().positive('Valid positive hotelId is required'),
});

export const createStaffSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: newPasswordSchema,
  firstName: z.string().min(1, 'First name is required').max(100).optional(),
  lastName: z.string().min(1, 'Last name is required').max(100).optional(),
  phone: z.string().max(32).optional(),
  permissions: z
    .array(z.nativeEnum(StaffPermission))
    .default([]),
});

export const updateProfileSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name cannot be empty').max(100).optional(),
    lastName: z.string().trim().min(1, 'Last name cannot be empty').max(100).optional(),
    phone: z.string().trim().min(5).max(32).nullable().optional(),
    locale: z.nativeEnum(Locale).optional(),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: newPasswordSchema,
  })
  .strict()
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from current password',
    path: ['newPassword'],
  });

export const updateStaffSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name cannot be empty').max(100).optional(),
    lastName: z.string().trim().min(1, 'Last name cannot be empty').max(100).optional(),
    phone: z.string().trim().min(5).max(32).nullable().optional(),
    locale: z.nativeEnum(Locale).optional(),
  })
  .strict();

export const setUserActiveSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const updateStaffPermissionsSchema = z
  .object({
    permissions: z.array(z.nativeEnum(StaffPermission)),
  })
  .strict();

export const updateManagerSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name cannot be empty').max(100).optional(),
    lastName: z.string().trim().min(1, 'Last name cannot be empty').max(100).optional(),
    phone: z.string().trim().min(5).max(32).nullable().optional(),
    locale: z.nativeEnum(Locale).optional(),
    hotelId: z.number().int().positive('Valid positive hotelId is required').optional(),
  })
  .strict();

export const googleAuthSchema = z
  .object({
    idToken: z.string().trim().min(1, 'Google ID token is required'),
  })
  .strict();

export const listAdminUsersQuerySchema = z.object({
  role: z.nativeEnum(UserRole).optional(),
  hotelId: z.coerce.number().int().positive().optional(),
  isActive: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;
export type RegisterGuestInput = z.infer<typeof registerGuestSchema>;
export type CreateManagerInput = z.infer<typeof createManagerSchema>;
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type SetUserActiveInput = z.infer<typeof setUserActiveSchema>;
export type UpdateStaffPermissionsInput = z.infer<typeof updateStaffPermissionsSchema>;
export type UpdateManagerInput = z.infer<typeof updateManagerSchema>;
export type ListAdminUsersQueryInput = z.infer<typeof listAdminUsersQuerySchema>;
