import crypto from 'crypto';
import { Prisma, ReservationStatus, BookingType, AllocationMode, RoomType, FeeSettlementStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { AuditService } from './audit.service';
import { NotificationService } from './notification.service';
import { withDbRetry } from '../utils/db-retry.util';
import {
  AvailabilityQueryInput,
  CreateOnlineReservationInput,
  CreateManualReservationInput,
  UpdateReservationStatusInput,
  ListReservationsQueryInput,
  ListGuestReservationsQueryInput,
  CancelGuestReservationInput,
} from '../validations/reservation.validation';

export function generateBookingRef(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let ref = '';
  for (let i = 0; i < 8; i++) {
    ref += chars[bytes[i] % chars.length];
  }
  return `JIMM-${ref}`;
}

const PUBLIC_RESERVATION_HOTEL_SELECT = {
  id: true,
  name: true,
  city: true,
  contactPhone: true,
  contactEmail: true,
  paymentAccounts: {
    where: { isActive: true },
    orderBy: { createdAt: 'asc' as const },
    select: {
      id: true,
      provider: true,
      accountName: true,
      accountNumber: true,
      bankName: true,
    },
  },
} satisfies Prisma.HotelSelect;

export class ReservationService {
  /**
   * Public Availability Search
   * Evaluates room and bed inventory against maintenance blocks and active overlapping reservations.
   */
  static async searchAvailability(params: AvailabilityQueryInput) {
    const checkIn = new Date(params.checkIn);
    const checkOut = new Date(params.checkOut);
    const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24));

    if (nights <= 0) {
      throw new AppError('Check-out date must be strictly after check-in date', 400);
    }

    const hotelWhere: Prisma.HotelWhereInput = {
      isActive: true,
      isApproved: true,
      deletedAt: null,
    };

    if (params.hotelId) {
      hotelWhere.id = params.hotelId;
    }

    if (params.city) {
      hotelWhere.city = { contains: params.city };
    }

    const hotels = await prisma.hotel.findMany({
      where: hotelWhere,
      include: {
        rooms: {
          where: {
            isActive: true,
            ...(params.roomType ? { roomType: params.roomType } : {}),
          },
          include: {
            beds: {
              where: { isActive: true },
            },
            maintenanceBlocks: {
              where: {
                startDate: { lt: checkOut },
                endDate: { gt: checkIn },
              },
            },
            allocations: {
              where: {
                checkInDate: { lt: checkOut },
                checkOutDate: { gt: checkIn },
                reservation: {
                  OR: [
                    {
                      status: {
                        in: [
                          ReservationStatus.CONFIRMED,
                          ReservationStatus.PENDING_VERIFICATION,
                          ReservationStatus.CHECKED_IN,
                        ],
                      },
                    },
                    {
                      status: ReservationStatus.PENDING_PAYMENT,
                      expiresAt: { gt: new Date() },
                    },
                  ],
                },
              },
              select: {
                id: true,
                allocationMode: true,
                bedId: true,
              },
            },
          },
        },
      },
    });

    const results = [];

    for (const hotel of hotels) {
      const availableRooms = [];

      for (const room of hotel.rooms) {
        // If room is under maintenance, it cannot be booked
        if (room.maintenanceBlocks.length > 0) {
          continue;
        }

        const roomAllocations = room.allocations;
        const hasEntireRoomBooking = roomAllocations.some(
          (a) => a.allocationMode === AllocationMode.ENTIRE_ROOM
        );
        const bookedBedIds = new Set(
          roomAllocations
            .filter((a) => a.allocationMode === AllocationMode.BED && a.bedId)
            .map((a) => a.bedId as number)
        );

        const entireRoomAvailable = !hasEntireRoomBooking && roomAllocations.length === 0;

        const availableBeds = room.allowBedBooking
          ? room.beds.filter((bed) => !hasEntireRoomBooking && !bookedBedIds.has(bed.id))
          : [];

        // Apply filters
        const matchesMode =
          !params.allocationMode ||
          (params.allocationMode === AllocationMode.ENTIRE_ROOM && entireRoomAvailable) ||
          (params.allocationMode === AllocationMode.BED && availableBeds.length > 0);

        if (!matchesMode) {
          continue;
        }

        const roomRate = Number(room.basePricePerNight);
        const roomStayTotal = roomRate * nights;

        // Price filter check for room or beds
        let matchesPrice = true;
        if (params.minPrice !== undefined && roomStayTotal < params.minPrice) {
          matchesPrice = false;
        }
        if (params.maxPrice !== undefined && roomStayTotal > params.maxPrice) {
          matchesPrice = false;
        }

        if (entireRoomAvailable || availableBeds.length > 0) {
          availableRooms.push({
            roomId: room.id,
            roomNumber: room.roomNumber,
            roomType: room.roomType,
            floor: room.floor,
            maxOccupancy: room.maxOccupancy,
            basePricePerNight: roomRate,
            allowBedBooking: room.allowBedBooking,
            amenities: room.amenitiesJson ? JSON.parse(room.amenitiesJson) : [],
            entireRoomAvailable,
            entireRoomStayPrice: entireRoomAvailable ? roomStayTotal : null,
            availableBeds: availableBeds.map((b) => ({
              bedId: b.id,
              label: b.label,
              bedType: b.bedType,
              pricePerNight: Number(b.pricePerNight),
              stayPrice: Number(b.pricePerNight) * nights,
            })),
          });
        }
      }

      if (availableRooms.length > 0) {
        results.push({
          hotelId: hotel.id,
          name: hotel.name,
          slug: hotel.slug,
          city: hotel.city,
          starRating: hotel.starRating,
          checkIn: params.checkIn,
          checkOut: params.checkOut,
          nights,
          rooms: availableRooms,
        });
      }
    }

    return results;
  }

  /**
   * Internal transactional reservation creator.
   * Shared by Online and Manual (WALK_IN, PHONE) bookings to enforce identical inventory concurrency guarantees.
   */
  private static async executeReservationTransaction({
    hotelId,
    bookingType,
    checkInDate,
    checkOutDate,
    adultCount,
    childCount,
    specialRequests,
    primaryGuest,
    additionalGuests = [],
    allocations,
    staffUserId,
    guestUserId,
    ipAddress,
    userAgent,
  }: {
    hotelId: number;
    bookingType: BookingType;
    checkInDate: string;
    checkOutDate: string;
    adultCount: number;
    childCount: number;
    specialRequests?: string;
    primaryGuest: {
      firstName: string;
      lastName: string;
      email?: string | null;
      phone?: string | null;
      idType?: any;
      idNumber?: string | null;
    };
    additionalGuests?: Array<{
      firstName: string;
      lastName: string;
      email?: string | null;
      phone?: string | null;
      idType?: any;
      idNumber?: string | null;
    }>;
    allocations: Array<{
      roomId: number;
      allocationMode: AllocationMode;
      bedId?: number | null;
    }>;
    staffUserId?: number;
    guestUserId?: number;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const checkIn = new Date(checkInDate);
    const checkOut = new Date(checkOutDate);
    const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24));

    if (nights <= 0) {
      throw new AppError('Check-out date must be strictly after check-in date', 400);
    }

    // Sort room IDs to ensure deterministic lock acquisition order (prevents deadlocks)
    const sortedRoomIds = Array.from(new Set(allocations.map((a) => a.roomId))).sort((a, b) => a - b);

    // Validate allocation internal integrity
    const seenBedIds = new Set<number>();
    const seenEntireRoomIds = new Set<number>();

    for (const alloc of allocations) {
      if (alloc.allocationMode === AllocationMode.ENTIRE_ROOM) {
        if (seenEntireRoomIds.has(alloc.roomId)) {
          throw new AppError(`Duplicate entire room allocation requested for room ID ${alloc.roomId}`, 400);
        }
        seenEntireRoomIds.add(alloc.roomId);
      } else if (alloc.allocationMode === AllocationMode.BED) {
        if (!alloc.bedId) {
          throw new AppError('bedId is required for BED allocation mode', 400);
        }
        if (seenBedIds.has(alloc.bedId)) {
          throw new AppError(`Duplicate bed allocation requested for bed ID ${alloc.bedId}`, 400);
        }
        seenBedIds.add(alloc.bedId);
      }
    }

    // Check for overlap between ENTIRE_ROOM and BED requests within the same booking
    for (const alloc of allocations) {
      if (alloc.allocationMode === AllocationMode.BED && seenEntireRoomIds.has(alloc.roomId)) {
        throw new AppError(
          `Cannot allocate both entire room and individual bed for room ID ${alloc.roomId} in the same reservation`,
          400
        );
      }
    }

    const txResult = await prisma.$transaction(async (tx) => {
      // 1. Concurrency row locking on parent rooms
      for (const rId of sortedRoomIds) {
        await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${rId} FOR UPDATE`;
      }

      // 2. Validate hotel existence and approval
      const hotel = await tx.hotel.findUnique({
        where: { id: hotelId },
      });

      if (!hotel || !hotel.isActive || !hotel.isApproved || hotel.deletedAt) {
        throw new AppError('Hotel property is either not found, deactivated, or not approved for bookings', 400);
      }

      // 3. Fetch rooms and child beds belonging to this hotel
      const rooms = await tx.room.findMany({
        where: {
          id: { in: sortedRoomIds },
          hotelId,
          isActive: true,
        },
        include: {
          beds: { where: { isActive: true } },
        },
      });

      if (rooms.length !== sortedRoomIds.length) {
        throw new AppError('One or more requested rooms do not exist, are inactive, or belong to another hotel', 400);
      }

      const roomMap = new Map(rooms.map((r) => [r.id, r]));

      // 4. Validate maintenance blocks
      const maintenanceBlocks = await tx.maintenanceBlock.findMany({
        where: {
          roomId: { in: sortedRoomIds },
          startDate: { lt: checkOut },
          endDate: { gt: checkIn },
        },
      });

      if (maintenanceBlocks.length > 0) {
        const conflictedRoom = maintenanceBlocks[0];
        throw new AppError(
          `Room ${conflictedRoom.roomId} is under scheduled maintenance between ${conflictedRoom.startDate.toISOString().split('T')[0]} and ${conflictedRoom.endDate.toISOString().split('T')[0]}`,
          409
        );
      }

      // 5. Query active overlapping reservation allocations
      const now = new Date();
      const overlappingAllocations = await tx.reservationAllocation.findMany({
        where: {
          roomId: { in: sortedRoomIds },
          checkInDate: { lt: checkOut },
          checkOutDate: { gt: checkIn },
          reservation: {
            OR: [
              {
                status: {
                  in: [
                    ReservationStatus.CONFIRMED,
                    ReservationStatus.PENDING_VERIFICATION,
                    ReservationStatus.CHECKED_IN,
                  ],
                },
              },
              {
                status: ReservationStatus.PENDING_PAYMENT,
                expiresAt: { gt: now },
              },
            ],
          },
        },
        include: {
          reservation: {
            select: { id: true, status: true, bookingRef: true, expiresAt: true },
          },
        },
      });

      // 6. Conflict checks
      for (const reqAlloc of allocations) {
        const room = roomMap.get(reqAlloc.roomId)!;

        if (reqAlloc.allocationMode === AllocationMode.ENTIRE_ROOM) {
          // Check if any overlapping allocation exists for this room
          const hasConflict = overlappingAllocations.some((a) => a.roomId === reqAlloc.roomId);
          if (hasConflict) {
            throw new AppError(
              `Room ${room.roomNumber || room.id} is already reserved for the selected dates`,
              409
            );
          }
        } else if (reqAlloc.allocationMode === AllocationMode.BED) {
          if (!room.allowBedBooking) {
            throw new AppError(
              `Room ${room.roomNumber || room.id} does not support individual bed bookings`,
              400
            );
          }

          const targetBed = room.beds.find((b) => b.id === reqAlloc.bedId);
          if (!targetBed) {
            throw new AppError(
              `Bed ${reqAlloc.bedId} not found or inactive in room ${room.roomNumber || room.id}`,
              400
            );
          }

          // Conflict if room is booked ENTIRE_ROOM
          const entireRoomConflict = overlappingAllocations.some(
            (a) => a.roomId === reqAlloc.roomId && a.allocationMode === AllocationMode.ENTIRE_ROOM
          );
          if (entireRoomConflict) {
            throw new AppError(
              `Room ${room.roomNumber || room.id} is reserved as an entire unit for the selected dates`,
              409
            );
          }

          // Conflict if this specific bed is booked
          const bedConflict = overlappingAllocations.some(
            (a) => a.bedId === reqAlloc.bedId
          );
          if (bedConflict) {
            throw new AppError(
              `Bed '${targetBed.label}' is already reserved for the selected dates`,
              409
            );
          }
        }
      }

      // 7. Calculate financial snapshots strictly on server
      let accommodationSubtotal = 0;
      const computedAllocations = [];

      for (const alloc of allocations) {
        const room = roomMap.get(alloc.roomId)!;
        let unitPrice = 0;

        if (alloc.allocationMode === AllocationMode.ENTIRE_ROOM) {
          unitPrice = Number(room.basePricePerNight);
        } else {
          const bed = room.beds.find((b) => b.id === alloc.bedId)!;
          unitPrice = Number(bed.pricePerNight);
        }

        const lineTotal = unitPrice * nights;
        accommodationSubtotal += lineTotal;

        computedAllocations.push({
          allocationMode: alloc.allocationMode,
          roomId: alloc.roomId,
          bedId: alloc.bedId || null,
          unitPrice,
          lineTotal,
        });
      }

      // Platform fee rule: ONLINE = exactly 100 ETB once; WALK_IN / PHONE = 0 ETB
      const platformFeeAmount = bookingType === BookingType.ONLINE ? 100.0 : 0.0;
      const totalAmount = accommodationSubtotal + platformFeeAmount;

      // Online bookings: 30-minute hold window with status PENDING_PAYMENT
      // Manual bookings: Immediate CONFIRMED with status CONFIRMED and staff tracking
      const isOnline = bookingType === BookingType.ONLINE;
      const initialStatus = isOnline ? ReservationStatus.PENDING_PAYMENT : ReservationStatus.CONFIRMED;
      const expiresAt = isOnline ? new Date(Date.now() + 30 * 60 * 1000) : null;
      const confirmedAt = !isOnline ? new Date() : null;
      const confirmedById = !isOnline ? staffUserId : null;
      const createdById = !isOnline ? staffUserId : null;

      // Generate unique public bookingRef
      let bookingRef = generateBookingRef();
      let exists = await tx.reservation.findUnique({ where: { bookingRef } });
      while (exists) {
        bookingRef = generateBookingRef();
        exists = await tx.reservation.findUnique({ where: { bookingRef } });
      }

      // 8. Create reservation records atomically
      const reservation = await tx.reservation.create({
        data: {
          hotelId,
          userId: guestUserId || null,
          bookingRef,
          bookingType,
          checkInDate: checkIn,
          checkOutDate: checkOut,
          nights,
          adultCount,
          childCount,
          status: initialStatus,
          accommodationSubtotal: new Prisma.Decimal(accommodationSubtotal),
          platformFeeAmount: new Prisma.Decimal(platformFeeAmount),
          totalAmount: new Prisma.Decimal(totalAmount),
          currency: 'ETB',
          specialRequests: specialRequests || null,
          expiresAt,
          confirmedAt,
          confirmedById,
          createdById,
          guests: {
            create: [
              {
                firstName: primaryGuest.firstName,
                lastName: primaryGuest.lastName,
                email: primaryGuest.email || null,
                phone: primaryGuest.phone || null,
                idType: primaryGuest.idType || null,
                idNumber: primaryGuest.idNumber || null,
                isPrimary: true,
              },
              ...additionalGuests.map((g) => ({
                firstName: g.firstName,
                lastName: g.lastName,
                email: g.email || null,
                phone: g.phone || null,
                idType: g.idType || null,
                idNumber: g.idNumber || null,
                isPrimary: false,
              })),
            ],
          },
          allocations: {
            create: computedAllocations.map((a) => ({
              allocationMode: a.allocationMode,
              roomId: a.roomId,
              bedId: a.bedId,
              checkInDate: checkIn,
              checkOutDate: checkOut,
              nights,
              unitPrice: new Prisma.Decimal(a.unitPrice),
              lineTotal: new Prisma.Decimal(a.lineTotal),
            })),
          },
        },
        include: {
          guests: true,
          allocations: {
            include: {
              room: {
                select: { id: true, roomNumber: true, roomType: true },
              },
              bed: {
                select: { id: true, label: true, bedType: true },
              },
            },
          },
          hotel: {
            select: PUBLIC_RESERVATION_HOTEL_SELECT,
          },
        },
      });

      // 9. Audit log entry
      await AuditService.record(
        {
          userId: staffUserId || guestUserId || null,
          action: isOnline ? 'reservation.created' : 'reservation.manual_created',
          entityType: 'Reservation',
          entityId: reservation.id,
          newValues: {
            bookingRef: reservation.bookingRef,
            hotelId: reservation.hotelId,
            bookingType: reservation.bookingType,
            status: reservation.status,
            accommodationSubtotal: Number(reservation.accommodationSubtotal),
            platformFeeAmount: Number(reservation.platformFeeAmount),
            totalAmount: Number(reservation.totalAmount),
            expiresAt: reservation.expiresAt?.toISOString() || null,
          },
          ipAddress,
          userAgent,
        },
        tx
      );

      const primaryPhone =
        reservation.guests?.find((g) => g.isPrimary)?.phone || reservation.guests?.[0]?.phone || null;

      const notifResult = await NotificationService.enqueueReservationEvent(tx, {
        eventType: isOnline ? 'RESERVATION_SUBMITTED' : 'RESERVATION_CONFIRMED',
        reservationId: reservation.id,
        bookingRef: reservation.bookingRef,
        userId: reservation.userId,
        hotelName: reservation.hotel?.name,
        guestPhone: primaryPhone,
        entitySubKey: isOnline ? 'submitted' : 'confirmed',
        templateParams: {
          accommodationAmount: Number(reservation.accommodationSubtotal),
          currency: reservation.currency,
        },
      });

      return {
        reservation,
        pendingSmsNotificationId: notifResult.smsNotificationId,
      };
    });

    await NotificationService.dispatchSmsById(txResult.pendingSmsNotificationId);
    return txResult.reservation;
  }

  /**
   * Public Online Reservation Creation
   * 100 ETB platform fee, temporary hold (30 mins), status PENDING_PAYMENT.
   */
  static async createOnlineReservation(
    input: CreateOnlineReservationInput,
    guestUserId?: number,
    ipAddress?: string,
    userAgent?: string
  ) {
    return await this.executeReservationTransaction({
      hotelId: input.hotelId,
      bookingType: BookingType.ONLINE,
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      adultCount: input.adultCount,
      childCount: input.childCount,
      specialRequests: input.specialRequests,
      primaryGuest: input.primaryGuest,
      additionalGuests: input.additionalGuests,
      allocations: input.allocations,
      guestUserId,
      ipAddress,
      userAgent,
    });
  }

  /**
   * Manual Reservation Creation by Hotel Staff
   * 0 ETB platform fee, immediate CONFIRMED, staff actor logged.
   */
  static async createManualReservation(
    hotelId: number,
    staffUserId: number,
    input: CreateManualReservationInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    return await this.executeReservationTransaction({
      hotelId,
      bookingType: input.bookingType,
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      adultCount: input.adultCount,
      childCount: input.childCount,
      specialRequests: input.specialRequests,
      primaryGuest: input.primaryGuest,
      additionalGuests: input.additionalGuests,
      allocations: input.allocations,
      staffUserId,
      ipAddress,
      userAgent,
    });
  }

  /**
   * Public Safe Reservation Lookup
   * Requires matching bookingRef and either email or phone of primary guest.
   */
  static async lookupReservation(bookingRef: string, contact: string) {
    const reservation = await prisma.reservation.findUnique({
      where: { bookingRef },
      include: {
        hotel: {
          select: PUBLIC_RESERVATION_HOTEL_SELECT,
        },
        guests: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            isPrimary: true,
          },
        },
        allocations: {
          include: {
            room: { select: { id: true, roomNumber: true, roomType: true } },
            bed: { select: { id: true, label: true, bedType: true } },
          },
        },
        payments: {
          select: {
            id: true,
            amount: true,
            currency: true,
            method: true,
            status: true,
            referenceNumber: true,
            createdAt: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new AppError('Reservation not found with the provided details', 404);
    }

    const trimmedContact = contact.trim().toLowerCase();
    const guestMatches = reservation.guests.some((g) => {
      const emailMatches = g.email && g.email.toLowerCase() === trimmedContact;
      const phoneMatches = g.phone && g.phone.replace(/[\s-]/g, '') === trimmedContact.replace(/[\s-]/g, '');
      return emailMatches || phoneMatches;
    });

    if (!guestMatches) {
      throw new AppError('Reservation not found with the provided details', 404);
    }

    return reservation;
  }

  /**
   * Authenticated Guest Reservation History
   */
  static async listGuestReservations(
    guestUserId: number,
    query: ListGuestReservationsQueryInput
  ) {
    const where: Prisma.ReservationWhereInput = {
      userId: guestUserId,
      ...(query.status ? { status: query.status } : {}),
    };

    const total = await prisma.reservation.count({ where });
    const reservations = await prisma.reservation.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        hotel: {
          select: PUBLIC_RESERVATION_HOTEL_SELECT,
        },
        guests: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true, isPrimary: true },
        },
        allocations: {
          include: {
            room: { select: { id: true, roomNumber: true, roomType: true } },
            bed: { select: { id: true, label: true, bedType: true } },
          },
        },
        payments: {
          select: {
            id: true,
            uuid: true,
            amount: true,
            currency: true,
            method: true,
            status: true,
            referenceNumber: true,
            paidAt: true,
            createdAt: true,
          },
        },
      },
    });

    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      reservations,
    };
  }

  /**
   * Authenticated Guest Single Reservation Details
   */
  static async getGuestReservationById(guestUserId: number, reservationId: number) {
    const reservation = await prisma.reservation.findFirst({
      where: {
        id: reservationId,
        userId: guestUserId,
      },
      include: {
        hotel: {
          select: PUBLIC_RESERVATION_HOTEL_SELECT,
        },
        guests: {
          select: { id: true, firstName: true, lastName: true, email: true, phone: true, isPrimary: true },
        },
        allocations: {
          include: {
            room: { select: { id: true, roomNumber: true, roomType: true } },
            bed: { select: { id: true, label: true, bedType: true } },
          },
        },
        payments: {
          select: {
            id: true,
            uuid: true,
            amount: true,
            currency: true,
            method: true,
            status: true,
            referenceNumber: true,
            paidAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!reservation) {
      throw new AppError('Reservation not found', 404);
    }

    return reservation;
  }

  /**
   * Guest Reservation Cancellation (Authenticated owner or verified booking contact)
   * Acquires FOR UPDATE row lock on Reservation to serialize against payment verification and check-in.
   */
  static async cancelGuestReservation(
    bookingRef: string,
    input: CancelGuestReservationInput,
    authenticatedUserId?: number,
    ipAddress?: string,
    userAgent?: string
  ) {
    const txResult = await withDbRetry(async () => {
      return await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM reservations WHERE bookingRef = ${bookingRef} FOR UPDATE`;

        const reservation = await tx.reservation.findUnique({
          where: { bookingRef },
          include: {
            hotel: { select: { name: true } },
            guests: true,
            payments: {
              select: { id: true, status: true },
            },
          },
        });

        if (!reservation) {
          throw new AppError('Reservation not found with the provided details', 404);
        }

        const isAuthenticatedOwner =
          authenticatedUserId !== undefined && reservation.userId === authenticatedUserId;

        let contactMatches = false;
        if (!isAuthenticatedOwner && input.contact) {
          const trimmedContact = input.contact.trim().toLowerCase();
          contactMatches = reservation.guests.some((g) => {
            const emailMatches = g.email && g.email.toLowerCase() === trimmedContact;
            const phoneMatches =
              g.phone && g.phone.replace(/[\s-]/g, '') === trimmedContact.replace(/[\s-]/g, '');
            return Boolean(emailMatches || phoneMatches);
          });
        }

        if (!isAuthenticatedOwner && !contactMatches) {
          throw new AppError('Reservation not found with the provided details', 404);
        }

        if (
          reservation.status === ReservationStatus.CHECKED_IN ||
          reservation.status === ReservationStatus.CHECKED_OUT ||
          reservation.status === ReservationStatus.NO_SHOW
        ) {
          throw new AppError(
            `Cannot cancel reservation in ${reservation.status} status`,
            400
          );
        }

        if (
          reservation.status === ReservationStatus.CANCELLED ||
          reservation.status === ReservationStatus.REJECTED ||
          reservation.status === ReservationStatus.EXPIRED
        ) {
          throw new AppError(
            `Reservation is already ${reservation.status} and cannot be cancelled`,
            400
          );
        }

        const updated = await tx.reservation.update({
          where: { id: reservation.id },
          data: {
            status: ReservationStatus.CANCELLED,
            cancelledAt: new Date(),
            cancellationReason: input.cancellationReason,
          },
          include: {
            allocations: true,
            payments: {
              select: { id: true, status: true, amount: true, currency: true, method: true },
            },
          },
        });

        const hasDirectPayment = reservation.payments.length > 0;

        await AuditService.record(
          {
            userId: authenticatedUserId ?? reservation.userId ?? null,
            action: 'reservation.guest_cancelled',
            entityType: 'Reservation',
            entityId: reservation.id,
            oldValues: { status: reservation.status },
            newValues: {
              status: ReservationStatus.CANCELLED,
              cancellationReason: input.cancellationReason,
              verificationMethod: isAuthenticatedOwner ? 'AUTHENTICATED_USER' : 'BOOKING_CONTACT',
            },
            ipAddress,
            userAgent,
          },
          tx
        );

        const primaryPhone =
          reservation.guests?.find((g) => g.isPrimary)?.phone || reservation.guests?.[0]?.phone || null;

        const notifResult = await NotificationService.enqueueReservationEvent(tx, {
          eventType: 'RESERVATION_CANCELLED',
          reservationId: reservation.id,
          bookingRef: reservation.bookingRef,
          userId: reservation.userId,
          hotelName: reservation.hotel?.name,
          guestPhone: primaryPhone,
          entitySubKey: 'cancelled',
          templateParams: {
            reason: input.cancellationReason,
          },
        });

        return {
          cancelledReservation: {
            ...updated,
            refundPolicyNote: hasDirectPayment
              ? 'Direct hotel payments are not automatically refunded. Please contact the hotel regarding payment settlement.'
              : null,
          },
          pendingSmsNotificationId: notifResult.smsNotificationId,
        };
      });
    });

    await NotificationService.dispatchSmsById(txResult.pendingSmsNotificationId);
    return txResult.cancelledReservation;
  }

  /**
   * Hotel Staff Reservation List (Tenant-Scoped)
   */
  static async listHotelReservations(hotelId: number, query: ListReservationsQueryInput) {
    const where: Prisma.ReservationWhereInput = {
      hotelId,
    };

    if (query.status) {
      where.status = query.status;
    }
    if (query.bookingType) {
      where.bookingType = query.bookingType;
    }
    if (query.checkInDate) {
      where.checkInDate = new Date(query.checkInDate);
    }
    if (query.checkOutDate) {
      where.checkOutDate = new Date(query.checkOutDate);
    }
    if (query.search) {
      const search = query.search.trim();
      where.OR = [
        { bookingRef: { contains: search } },
        { guests: { some: { firstName: { contains: search } } } },
        { guests: { some: { lastName: { contains: search } } } },
        { guests: { some: { phone: { contains: search } } } },
        { guests: { some: { email: { contains: search } } } },
      ];
    }

    const total = await prisma.reservation.count({ where });
    const reservations = await prisma.reservation.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        guests: {
          where: { isPrimary: true },
        },
        allocations: {
          include: {
            room: { select: { roomNumber: true, roomType: true } },
            bed: { select: { label: true } },
          },
        },
      },
    });

    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      reservations,
    };
  }

  /**
   * Get Single Hotel Reservation (Tenant-Scoped)
   */
  static async getHotelReservationById(hotelId: number, reservationId: number) {
    const reservation = await prisma.reservation.findFirst({
      where: {
        id: reservationId,
        hotelId,
      },
      include: {
        guests: true,
        allocations: {
          include: {
            room: { select: { id: true, roomNumber: true, roomType: true } },
            bed: { select: { id: true, label: true, bedType: true } },
          },
        },
        payments: true,
        createdBy: { select: { id: true, firstName: true, lastName: true, role: true } },
        confirmedBy: { select: { id: true, firstName: true, lastName: true, role: true } },
        checkedInBy: { select: { id: true, firstName: true, lastName: true, role: true } },
        checkedOutBy: { select: { id: true, firstName: true, lastName: true, role: true } },
      },
    });

    if (!reservation) {
      throw new AppError('Reservation not found for this hotel property', 404);
    }

    return reservation;
  }

  /**
   * Update Reservation Status & Lifecycle Transitions
   */
  static async updateReservationStatus(
    hotelId: number,
    reservationId: number,
    staffUserId: number,
    input: UpdateReservationStatusInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    const reservation = await prisma.reservation.findFirst({
      where: {
        id: reservationId,
        hotelId,
      },
    });

    if (!reservation) {
      throw new AppError('Reservation not found for this hotel property', 404);
    }

    const currentStatus = reservation.status;
    const targetStatus = input.status;

    // Validate lifecycle transitions
    const validTransitions: Record<ReservationStatus, ReservationStatus[]> = {
      [ReservationStatus.PENDING_PAYMENT]: [
        ReservationStatus.PENDING_VERIFICATION,
        ReservationStatus.EXPIRED,
        ReservationStatus.CANCELLED,
      ],
      [ReservationStatus.PENDING_VERIFICATION]: [
        ReservationStatus.CONFIRMED,
        ReservationStatus.REJECTED,
        ReservationStatus.CANCELLED,
      ],
      [ReservationStatus.CONFIRMED]: [
        ReservationStatus.CHECKED_IN,
        ReservationStatus.CANCELLED,
        ReservationStatus.NO_SHOW,
      ],
      [ReservationStatus.CHECKED_IN]: [ReservationStatus.CHECKED_OUT],
      [ReservationStatus.CHECKED_OUT]: [],
      [ReservationStatus.REJECTED]: [],
      [ReservationStatus.EXPIRED]: [],
      [ReservationStatus.CANCELLED]: [],
      [ReservationStatus.NO_SHOW]: [],
    };

    const allowed = validTransitions[currentStatus] || [];
    if (!allowed.includes(targetStatus)) {
      throw new AppError(
        `Invalid reservation transition from ${currentStatus} to ${targetStatus}`,
        400
      );
    }

    // ONLINE reservations cannot bypass payment verification or rejection workflows
    if (reservation.bookingType === BookingType.ONLINE) {
      if (targetStatus === ReservationStatus.CONFIRMED) {
        throw new AppError(
          'Online reservations cannot be directly confirmed. Payment verification must be completed through the payment verification workflow.',
          400
        );
      }
      if (
        targetStatus === ReservationStatus.REJECTED &&
        currentStatus === ReservationStatus.PENDING_VERIFICATION
      ) {
        throw new AppError(
          'Online reservations pending payment verification cannot be directly rejected through this endpoint. Payment rejection must be completed through the payment rejection workflow.',
          400
        );
      }
    }

    const updateData: Prisma.ReservationUpdateInput = {
      status: targetStatus,
    };

    if (targetStatus === ReservationStatus.CONFIRMED) {
      updateData.confirmedAt = new Date();
      updateData.confirmedBy = { connect: { id: staffUserId } };
    } else if (targetStatus === ReservationStatus.CHECKED_IN) {
      updateData.checkedInAt = new Date();
      updateData.checkedInBy = { connect: { id: staffUserId } };
    } else if (targetStatus === ReservationStatus.CHECKED_OUT) {
      updateData.checkedOutAt = new Date();
      updateData.checkedOutBy = { connect: { id: staffUserId } };
    } else if (targetStatus === ReservationStatus.REJECTED) {
      updateData.rejectedAt = new Date();
      updateData.rejectedBy = { connect: { id: staffUserId } };
      updateData.rejectionReason = input.rejectionReason;
    } else if (targetStatus === ReservationStatus.CANCELLED) {
      updateData.cancelledAt = new Date();
      updateData.cancellationReason = input.cancellationReason;
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const result = await tx.reservation.update({
        where: { id: reservationId },
        data: updateData,
        include: {
          hotel: { select: { name: true } },
          guests: true,
          allocations: true,
        },
      });

      // Create PlatformFeeRecord ONLY when ONLINE reservation becomes CONFIRMED
      if (
        targetStatus === ReservationStatus.CONFIRMED &&
        reservation.bookingType === BookingType.ONLINE
      ) {
        const existingFee = await tx.platformFeeRecord.findUnique({
          where: { reservationId: reservation.id },
        });

        if (!existingFee) {
          await tx.platformFeeRecord.create({
            data: {
              reservationId: reservation.id,
              hotelId: reservation.hotelId,
              feeAmount: reservation.platformFeeAmount,
              currency: reservation.currency || 'ETB',
              status: FeeSettlementStatus.PENDING,
            },
          });
        }
      }

      await AuditService.record(
        {
          userId: staffUserId,
          action: `reservation.${targetStatus.toLowerCase()}`,
          entityType: 'Reservation',
          entityId: reservationId,
          oldValues: {
            status: currentStatus,
          },
          newValues: {
            status: targetStatus,
            rejectionReason: input.rejectionReason,
            cancellationReason: input.cancellationReason,
          },
          ipAddress,
          userAgent,
        },
        tx
      );

      const eventType =
        targetStatus === ReservationStatus.CONFIRMED
          ? 'RESERVATION_CONFIRMED'
          : targetStatus === ReservationStatus.CANCELLED
            ? 'RESERVATION_CANCELLED'
            : 'RESERVATION_STATUS_CHANGED';

      const primaryPhone =
        result.guests?.find((g) => g.isPrimary)?.phone || result.guests?.[0]?.phone || null;

      const notifResult = await NotificationService.enqueueReservationEvent(tx, {
        eventType,
        reservationId: result.id,
        bookingRef: result.bookingRef,
        userId: result.userId,
        hotelName: result.hotel?.name,
        guestPhone: primaryPhone,
        entitySubKey: `status:${targetStatus}`,
        templateParams: {
          newStatus: targetStatus,
          reason: input.rejectionReason || input.cancellationReason || null,
        },
      });

      return {
        result,
        pendingSmsNotificationId: notifResult.smsNotificationId,
      };
    });

    await NotificationService.dispatchSmsById(txResult.pendingSmsNotificationId);
    return txResult.result;
  }

  /**
   * Super Admin Platform-Wide Reservation Listing
   */
  static async listAdminReservations(
    query: ListReservationsQueryInput & { hotelId?: number }
  ) {
    const where: Prisma.ReservationWhereInput = {};

    if (query.hotelId) {
      where.hotelId = query.hotelId;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.bookingType) {
      where.bookingType = query.bookingType;
    }
    if (query.checkInDate) {
      where.checkInDate = new Date(query.checkInDate);
    }
    if (query.checkOutDate) {
      where.checkOutDate = new Date(query.checkOutDate);
    }
    if (query.search) {
      const search = query.search.trim();
      where.OR = [
        { bookingRef: { contains: search } },
        { guests: { some: { firstName: { contains: search } } } },
        { guests: { some: { lastName: { contains: search } } } },
        { guests: { some: { phone: { contains: search } } } },
        { guests: { some: { email: { contains: search } } } },
      ];
    }

    const total = await prisma.reservation.count({ where });
    const reservations = await prisma.reservation.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        hotel: { select: { id: true, name: true, city: true } },
        guests: { where: { isPrimary: true } },
        allocations: {
          include: {
            room: { select: { roomNumber: true, roomType: true } },
            bed: { select: { label: true } },
          },
        },
      },
    });

    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      reservations,
    };
  }

  /**
   * Expiry Sweeper Service
   * Idempotently releases temporary holds whose expiresAt <= now.
   */
  static async sweepExpiredReservations(ipAddress?: string, userAgent?: string) {
    const now = new Date();

    const expiredList = await prisma.reservation.findMany({
      where: {
        status: ReservationStatus.PENDING_PAYMENT,
        expiresAt: { lte: now },
      },
      select: {
        id: true,
        bookingRef: true,
        userId: true,
        expiresAt: true,
        hotel: { select: { name: true } },
        guests: { where: { isPrimary: true }, select: { phone: true } },
      },
    });

    if (expiredList.length === 0) {
      return { sweptCount: 0, expiredReservationIds: [] };
    }

    const ids = expiredList.map((r) => r.id);
    const pendingSmsIds: number[] = [];

    await prisma.$transaction(async (tx) => {
      await tx.reservation.updateMany({
        where: { id: { in: ids } },
        data: { status: ReservationStatus.EXPIRED },
      });

      for (const item of expiredList) {
        await AuditService.record(
          {
            userId: null, // System event
            action: 'reservation.expired',
            entityType: 'Reservation',
            entityId: item.id,
            oldValues: { status: ReservationStatus.PENDING_PAYMENT, expiresAt: item.expiresAt?.toISOString() },
            newValues: { status: ReservationStatus.EXPIRED },
            ipAddress,
            userAgent,
          },
          tx
        );

        const notifResult = await NotificationService.enqueueReservationEvent(tx, {
          eventType: 'RESERVATION_STATUS_CHANGED',
          reservationId: item.id,
          bookingRef: item.bookingRef,
          userId: item.userId,
          hotelName: item.hotel?.name,
          guestPhone: item.guests?.[0]?.phone,
          entitySubKey: 'status:EXPIRED',
          templateParams: {
            newStatus: ReservationStatus.EXPIRED,
          },
        });

        if (notifResult.smsNotificationId) {
          pendingSmsIds.push(notifResult.smsNotificationId);
        }
      }
    });

    for (const smsId of pendingSmsIds) {
      await NotificationService.dispatchSmsById(smsId);
    }

    return {
      sweptCount: ids.length,
      expiredReservationIds: ids,
    };
  }
}
