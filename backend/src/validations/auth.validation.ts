import { z } from 'zod';
import { Locale, StaffPermission, UserRole } from '@prisma/client';

export const loginSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required'),
});

export const registerGuestSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  firstName: z.string().min(1, 'First name is required').max(100).optional(),
  lastName: z.string().min(1, 'Last name is required').max(100).optional(),
  phone: z.string().max(32).optional(),
});

export const createManagerSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  firstName: z.string().min(1, 'First name is required').max(100).optional(),
  lastName: z.string().min(1, 'Last name is required').max(100).optional(),
  phone: z.string().max(32).optional(),
  hotelId: z.number().int().positive('Valid positive hotelId is required'),
});

export const createStaffSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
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
    newPassword: z.string().min(8, 'New password must be at least 8 characters long').max(128),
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

export const listAdminUsersQuerySchema = z.object({
  role: z.nativeEnum(UserRole).optional(),
  hotelId: z.coerce.number().int().positive().optional(),
  isActive: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type LoginInput = z.infer<typeof loginSchema>;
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
