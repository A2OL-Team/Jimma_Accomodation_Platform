import { z } from 'zod';
import { RoomType, BedType, Locale } from '@prisma/client';

export const createRoomSchema = z.object({
  roomNumber: z.string().min(1).max(20).optional(),
  roomType: z.nativeEnum(RoomType),
  floor: z.number().int().optional(),
  maxOccupancy: z.number().int().min(1, 'Maximum occupancy must be at least 1').default(2),
  basePricePerNight: z.number().positive('Base price per night must be positive'),
  allowBedBooking: z.boolean().default(false),
  amenities: z.array(z.string()).optional(),
});

export const updateRoomSchema = z.object({
  roomNumber: z.string().min(1).max(20).optional(),
  roomType: z.nativeEnum(RoomType).optional(),
  floor: z.number().int().optional(),
  maxOccupancy: z.number().int().min(1).optional(),
  basePricePerNight: z.number().positive().optional(),
  allowBedBooking: z.boolean().optional(),
  isActive: z.boolean().optional(),
  amenities: z.array(z.string()).optional(),
});

export const roomTranslationSchema = z.object({
  locale: z.nativeEnum(Locale),
  name: z.string().min(1, 'Translated room name is required'),
  description: z.string().optional(),
});

export const createBedSchema = z.object({
  label: z.string().min(1, 'Bed label is required').max(50),
  bedType: z.nativeEnum(BedType),
  pricePerNight: z.number().positive('Price per night must be positive'),
});

export const updateBedSchema = z.object({
  label: z.string().min(1).max(50).optional(),
  bedType: z.nativeEnum(BedType).optional(),
  pricePerNight: z.number().positive().optional(),
  isActive: z.boolean().optional(),
});

export const createMaintenanceBlockSchema = z
  .object({
    roomId: z.number().int().positive('Valid roomId is required'),
    startDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'Invalid startDate date format',
    }),
    endDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
      message: 'Invalid endDate date format',
    }),
    reason: z.string().max(500).optional(),
  })
  .refine(
    (data) => new Date(data.startDate) < new Date(data.endDate),
    {
      message: 'Start date must be strictly before end date',
      path: ['endDate'],
    }
  );

export const setRoomActiveSchema = z.object({
  isActive: z.boolean(),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type RoomTranslationInput = z.infer<typeof roomTranslationSchema>;
export type CreateBedInput = z.infer<typeof createBedSchema>;
export type UpdateBedInput = z.infer<typeof updateBedSchema>;
export type CreateMaintenanceBlockInput = z.infer<typeof createMaintenanceBlockSchema>;
export type SetRoomActiveInput = z.infer<typeof setRoomActiveSchema>;
