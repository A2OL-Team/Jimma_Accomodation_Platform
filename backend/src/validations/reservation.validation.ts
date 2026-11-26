import { z } from 'zod';
import {
  BookingType,
  ReservationStatus,
  AllocationMode,
  RoomType,
  IdDocumentType,
} from '@prisma/client';

export const availabilityQuerySchema = z
  .object({
    checkIn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'checkIn must be in YYYY-MM-DD format'),
    checkOut: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'checkOut must be in YYYY-MM-DD format'),
    hotelId: z.coerce.number().int().positive().optional(),
    city: z.string().trim().min(1).optional(),
    adultCount: z.coerce.number().int().min(1).default(1),
    childCount: z.coerce.number().int().min(0).default(0),
    roomType: z.nativeEnum(RoomType).optional(),
    allocationMode: z.nativeEnum(AllocationMode).optional(),
    minPrice: z.coerce.number().positive().optional(),
    maxPrice: z.coerce.number().positive().optional(),
  })
  .refine(
    (data) => new Date(data.checkIn) < new Date(data.checkOut),
    {
      message: 'checkOut must be strictly after checkIn',
      path: ['checkOut'],
    }
  );

export const reservationAllocationInputSchema = z
  .object({
    roomId: z.number().int().positive('roomId is required'),
    allocationMode: z.nativeEnum(AllocationMode),
    bedId: z.number().int().positive().optional(),
  })
  .refine(
    (data) => {
      if (data.allocationMode === AllocationMode.BED) {
        return !!data.bedId;
      }
      return true;
    },
    {
      message: 'bedId is required when allocationMode is BED',
      path: ['bedId'],
    }
  );

export const reservationGuestInputSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name is required').max(100),
    lastName: z.string().trim().min(1, 'Last name is required').max(100),
    email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
    phone: z.string().trim().min(5).max(32).optional().or(z.literal('')),
    idType: z.nativeEnum(IdDocumentType).optional(),
    idNumber: z.string().trim().max(100).optional(),
    isPrimary: z.boolean().default(false),
  });

export const createOnlineReservationSchema = z
  .object({
    hotelId: z.number().int().positive('hotelId is required'),
    checkInDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'checkInDate must be in YYYY-MM-DD format'),
    checkOutDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'checkOutDate must be in YYYY-MM-DD format'),
    adultCount: z.number().int().min(1, 'At least 1 adult is required').default(1),
    childCount: z.number().int().min(0).default(0),
    specialRequests: z.string().trim().max(2000).optional(),
    primaryGuest: reservationGuestInputSchema.refine(
      (guest) => (guest.email && guest.email.length > 0) || (guest.phone && guest.phone.length > 0),
      {
        message: 'Primary guest must provide either an email or phone number for communication',
        path: ['email'],
      }
    ),
    additionalGuests: z.array(reservationGuestInputSchema).optional().default([]),
    allocations: z
      .array(reservationAllocationInputSchema)
      .min(1, 'At least one room or bed allocation must be requested'),
  })
  .refine(
    (data) => new Date(data.checkInDate) < new Date(data.checkOutDate),
    {
      message: 'checkOutDate must be strictly after checkInDate',
      path: ['checkOutDate'],
    }
  );

export const createManualReservationSchema = z
  .object({
    bookingType: z.enum([BookingType.WALK_IN, BookingType.PHONE]),
    checkInDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'checkInDate must be in YYYY-MM-DD format'),
    checkOutDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'checkOutDate must be in YYYY-MM-DD format'),
    adultCount: z.number().int().min(1, 'At least 1 adult is required').default(1),
    childCount: z.number().int().min(0).default(0),
    specialRequests: z.string().trim().max(2000).optional(),
    primaryGuest: reservationGuestInputSchema,
    additionalGuests: z.array(reservationGuestInputSchema).optional().default([]),
    allocations: z
      .array(reservationAllocationInputSchema)
      .min(1, 'At least one room or bed allocation must be requested'),
  })
  .refine(
    (data) => new Date(data.checkInDate) < new Date(data.checkOutDate),
    {
      message: 'checkOutDate must be strictly after checkInDate',
      path: ['checkOutDate'],
    }
  );

export const updateReservationStatusSchema = z
  .object({
    status: z.nativeEnum(ReservationStatus),
    rejectionReason: z.string().trim().max(500).optional(),
    cancellationReason: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => {
      if (data.status === ReservationStatus.REJECTED && !data.rejectionReason) {
        return false;
      }
      return true;
    },
    {
      message: 'rejectionReason is required when status is REJECTED',
      path: ['rejectionReason'],
    }
  )
  .refine(
    (data) => {
      if (data.status === ReservationStatus.CANCELLED && !data.cancellationReason) {
        return false;
      }
      return true;
    },
    {
      message: 'cancellationReason is required when status is CANCELLED',
      path: ['cancellationReason'],
    }
  );

export const lookupReservationSchema = z.object({
  bookingRef: z.string().trim().min(5, 'Valid bookingRef required').max(30),
  contact: z.string().trim().min(3, 'Valid contact phone or email required').max(191),
});

export const listReservationsQuerySchema = z.object({
  status: z.nativeEnum(ReservationStatus).optional(),
  bookingType: z.nativeEnum(BookingType).optional(),
  checkInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  checkOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listGuestReservationsQuerySchema = z.object({
  status: z.nativeEnum(ReservationStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const cancelGuestReservationSchema = z.object({
  contact: z.string().trim().min(3, 'Valid contact phone or email required').max(191).optional(),
  cancellationReason: z.string().trim().min(3, 'Cancellation reason is required').max(500),
});

export type AvailabilityQueryInput = z.infer<typeof availabilityQuerySchema>;
export type ReservationAllocationInput = z.infer<typeof reservationAllocationInputSchema>;
export type ReservationGuestInput = z.infer<typeof reservationGuestInputSchema>;
export type CreateOnlineReservationInput = z.infer<typeof createOnlineReservationSchema>;
export type CreateManualReservationInput = z.infer<typeof createManualReservationSchema>;
export type UpdateReservationStatusInput = z.infer<typeof updateReservationStatusSchema>;
export type LookupReservationInput = z.infer<typeof lookupReservationSchema>;
export type ListReservationsQueryInput = z.infer<typeof listReservationsQuerySchema>;
export type ListGuestReservationsQueryInput = z.infer<typeof listGuestReservationsQuerySchema>;
export type CancelGuestReservationInput = z.infer<typeof cancelGuestReservationSchema>;
