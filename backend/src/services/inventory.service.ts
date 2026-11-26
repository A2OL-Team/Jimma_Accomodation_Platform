import crypto from 'crypto';
import { Prisma, AllocationMode, ReservationStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { storageProvider } from '../lib/storage';
import { validateFileContent } from '../utils/file-validation.util';
import {
  deleteOrphanedFile,
  safeDeleteUnreferencedFile,
} from '../utils/file-cleanup.util';
import {
  CreateRoomInput,
  UpdateRoomInput,
  RoomTranslationInput,
  CreateBedInput,
  UpdateBedInput,
  CreateMaintenanceBlockInput,
} from '../validations/inventory.validation';

export class InventoryService {
  /**
   * Builds the active/upcoming reservation status filter matching ReservationService.
   */
  private static activeReservationWhere(now: Date): Prisma.ReservationWhereInput {
    return {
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
    };
  }

  /**
   * Returns UTC midnight for today so exclusive checkOutDate (> todayUtc) matches
   * reservations currently occupying inventory today or in the future.
   */
  private static todayUtcDate(now: Date): Date {
    return new Date(now.toISOString().split('T')[0]);
  }

  private static async ensureRoomCanDeactivate(
    tx: Prisma.TransactionClient,
    roomId: number,
    now: Date
  ): Promise<void> {
    const todayUtc = this.todayUtcDate(now);
    const conflict = await tx.reservationAllocation.findFirst({
      where: {
        roomId,
        checkOutDate: { gt: todayUtc },
        reservation: this.activeReservationWhere(now),
      },
      select: { id: true, reservationId: true },
    });

    if (conflict) {
      throw new AppError(
        'Cannot deactivate room while active or upcoming reservations exist',
        409
      );
    }
  }

  private static async ensureBedCanDeactivate(
    tx: Prisma.TransactionClient,
    roomId: number,
    bedId: number,
    now: Date
  ): Promise<void> {
    const todayUtc = this.todayUtcDate(now);
    const conflict = await tx.reservationAllocation.findFirst({
      where: {
        roomId,
        checkOutDate: { gt: todayUtc },
        reservation: this.activeReservationWhere(now),
        OR: [
          { allocationMode: AllocationMode.BED, bedId },
          { allocationMode: AllocationMode.ENTIRE_ROOM },
        ],
      },
      select: { id: true, reservationId: true },
    });

    if (conflict) {
      throw new AppError(
        'Cannot deactivate bed while active or upcoming bed or entire-room reservations exist',
        409
      );
    }
  }
  // --------------------------------------------------------------------------
  // Rooms
  // --------------------------------------------------------------------------

  static async createRoom(hotelId: number, input: CreateRoomInput) {
    const hotel = await prisma.hotel.findUnique({
      where: { id: hotelId },
    });

    if (!hotel || hotel.deletedAt !== null) {
      const err = new Error('Hotel not found or deactivated');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    const amenitiesJson = input.amenities ? JSON.stringify(input.amenities) : null;

    return prisma.room.create({
      data: {
        hotelId,
        roomNumber: input.roomNumber || null,
        roomType: input.roomType,
        floor: input.floor || null,
        maxOccupancy: input.maxOccupancy,
        basePricePerNight: new Prisma.Decimal(input.basePricePerNight),
        allowBedBooking: input.allowBedBooking ?? false,
        isActive: true,
        amenitiesJson,
      },
    });
  }

  static async updateRoom(
    hotelId: number,
    roomId: number,
    input: UpdateRoomInput
  ) {
    const amenitiesJson =
      input.amenities !== undefined
        ? JSON.stringify(input.amenities)
        : undefined;

    const updateData: Prisma.RoomUpdateInput = {
      roomNumber: input.roomNumber,
      roomType: input.roomType,
      floor: input.floor,
      maxOccupancy: input.maxOccupancy,
      basePricePerNight:
        input.basePricePerNight !== undefined
          ? new Prisma.Decimal(input.basePricePerNight)
          : undefined,
      allowBedBooking: input.allowBedBooking,
      isActive: input.isActive,
      amenitiesJson,
    };

    if (input.isActive === false) {
      return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;

        const room = await tx.room.findFirst({
          where: { id: roomId, hotelId },
        });

        if (!room || room.deletedAt !== null) {
          throw new AppError('Room not found or does not belong to this hotel', 404);
        }

        await this.ensureRoomCanDeactivate(tx, roomId, new Date());

        return tx.room.update({
          where: { id: roomId },
          data: updateData,
        });
      });
    }

    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
    });

    if (!room || room.deletedAt !== null) {
      throw new AppError('Room not found or does not belong to this hotel', 404);
    }

    return prisma.room.update({
      where: { id: roomId },
      data: updateData,
    });
  }

  static async getRoom(hotelId: number, roomId: number) {
    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
      include: {
        translations: true,
        images: { orderBy: { sortOrder: 'asc' } },
        beds: { where: { isActive: true } },
        maintenanceBlocks: {
          where: { endDate: { gte: new Date() } },
          orderBy: { startDate: 'asc' },
        },
      },
    });

    if (!room || room.deletedAt !== null) {
      const err = new Error('Room not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    return room;
  }

  static async listRooms(hotelId: number, includeInactive = false) {
    return prisma.room.findMany({
      where: {
        hotelId,
        deletedAt: null,
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: {
        translations: true,
        images: { where: { isCover: true }, take: 1 },
        beds: true,
      },
      orderBy: { roomNumber: 'asc' },
    });
  }

  static async setRoomActive(hotelId: number, roomId: number, isActive: boolean) {
    if (!isActive) {
      return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;

        const room = await tx.room.findFirst({
          where: { id: roomId, hotelId },
        });

        if (!room || room.deletedAt !== null) {
          throw new AppError('Room not found or does not belong to this hotel', 404);
        }

        await this.ensureRoomCanDeactivate(tx, roomId, new Date());

        return tx.room.update({
          where: { id: roomId },
          data: { isActive: false },
        });
      });
    }

    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
    });

    if (!room || room.deletedAt !== null) {
      throw new AppError('Room not found or does not belong to this hotel', 404);
    }

    return prisma.room.update({
      where: { id: roomId },
      data: { isActive: true },
    });
  }

  // --------------------------------------------------------------------------
  // Room Translations
  // --------------------------------------------------------------------------

  static async upsertRoomTranslation(
    hotelId: number,
    roomId: number,
    input: RoomTranslationInput
  ) {
    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
    });

    if (!room) {
      const err = new Error('Room not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    return prisma.roomTranslation.upsert({
      where: {
        roomId_locale: {
          roomId,
          locale: input.locale,
        },
      },
      update: {
        name: input.name,
        description: input.description,
      },
      create: {
        roomId,
        locale: input.locale,
        name: input.name,
        description: input.description,
      },
    });
  }

  // --------------------------------------------------------------------------
  // Room Images
  // --------------------------------------------------------------------------

  static async addRoomImage(
    hotelId: number,
    roomId: number,
    file: Express.Multer.File,
    altText?: string,
    isCover = false,
    uploadedById?: number
  ) {
    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
    });

    if (!room) {
      const err = new Error('Room not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    if (!file || !file.buffer) {
      const err = new Error('Image file is required');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    if (file.size > 5 * 1024 * 1024) {
      const err = new Error('File size exceeds maximum permitted limit of 5MB');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    // Validate actual file content using magic-byte inspection (JPEG, PNG, WebP only)
    const validation = validateFileContent(file, {
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    });

    if (!validation.isValid) {
      const err = new Error(
        validation.error || 'Invalid file type. Only JPEG, PNG, and WebP are allowed.'
      );
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    // Sanitize file with trusted extension and mime type; never trust original client filename
    const randomSuffix = crypto.randomUUID();
    const sanitizedFile: Express.Multer.File = {
      ...file,
      originalname: `room_${Date.now()}_${randomSuffix}${validation.detectedExtension}`,
      mimetype: validation.detectedMime,
    };

    let uploadMeta: { storageKey: string; url: string } | null = null;
    try {
      uploadMeta = await storageProvider.upload(sanitizedFile, `rooms/${roomId}`);

      return await prisma.$transaction(async (tx) => {
        if (isCover) {
          await tx.roomImage.updateMany({
            where: { roomId, isCover: true },
            data: { isCover: false },
          });
        }

        return tx.roomImage.create({
          data: {
            roomId,
            storageKey: uploadMeta!.storageKey,
            url: uploadMeta!.url,
            altText: altText || null,
            isCover,
            uploadedById: uploadedById || null,
          },
        });
      });
    } catch (dbError) {
      if (uploadMeta) {
        await deleteOrphanedFile(uploadMeta.storageKey);
      }
      throw dbError;
    }
  }

  static async replaceRoomImage(
    hotelId: number,
    roomId: number,
    imageId: number,
    file: Express.Multer.File,
    altText?: string,
    isCover?: boolean
  ) {
    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
    });

    if (!room) {
      const err = new Error('Room not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    const existing = await prisma.roomImage.findFirst({
      where: { id: imageId, roomId },
    });

    if (!existing) {
      const err = new Error('Room image not found');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    if (!file || !file.buffer) {
      const err = new Error('Image file is required');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    if (file.size > 5 * 1024 * 1024) {
      const err = new Error('File size exceeds maximum permitted limit of 5MB');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    const validation = validateFileContent(file, {
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    });

    if (!validation.isValid) {
      const err = new Error(
        validation.error || 'Invalid file type. Only JPEG, PNG, and WebP are allowed.'
      );
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    const randomSuffix = crypto.randomUUID();
    const sanitizedFile: Express.Multer.File = {
      ...file,
      originalname: `room_${Date.now()}_${randomSuffix}${validation.detectedExtension}`,
      mimetype: validation.detectedMime,
    };

    const oldStorageKey = existing.storageKey;
    let newUploadMeta: { storageKey: string; url: string } | null = null;

    try {
      newUploadMeta = await storageProvider.upload(sanitizedFile, `rooms/${roomId}`);

      const updated = await prisma.$transaction(async (tx) => {
        if (isCover) {
          await tx.roomImage.updateMany({
            where: { roomId, isCover: true, id: { not: imageId } },
            data: { isCover: false },
          });
        }

        return tx.roomImage.update({
          where: { id: imageId },
          data: {
            storageKey: newUploadMeta!.storageKey,
            url: newUploadMeta!.url,
            altText: altText !== undefined ? altText : existing.altText,
            isCover: isCover !== undefined ? isCover : existing.isCover,
          },
        });
      });

      // DB update succeeded: safely delete old image if no longer referenced
      if (oldStorageKey && oldStorageKey !== newUploadMeta.storageKey) {
        await safeDeleteUnreferencedFile(oldStorageKey);
      }

      return updated;
    } catch (dbError) {
      // DB operation failed: remove newly uploaded file and preserve the old image
      if (newUploadMeta) {
        await deleteOrphanedFile(newUploadMeta.storageKey);
      }
      throw dbError;
    }
  }

  static async deleteRoomImage(hotelId: number, roomId: number, imageId: number) {
    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
    });

    if (!room) {
      const err = new Error('Room not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    const image = await prisma.roomImage.findFirst({
      where: { id: imageId, roomId },
    });

    if (!image) {
      const err = new Error('Room image not found');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    await prisma.roomImage.delete({
      where: { id: imageId },
    });

    // Safely delete unreferenced file from storage; does not throw if file is missing or shared
    await safeDeleteUnreferencedFile(image.storageKey);
  }

  // --------------------------------------------------------------------------
  // Beds
  // --------------------------------------------------------------------------

  static async createBed(hotelId: number, roomId: number, input: CreateBedInput) {
    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
    });

    if (!room) {
      const err = new Error('Room not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    if (!room.allowBedBooking) {
      const err = new Error('Bed booking is disabled for this room. Enable allowBedBooking on the room first.');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    const existingLabel = await prisma.bed.findFirst({
      where: { roomId, label: input.label },
    });

    if (existingLabel) {
      const err = new Error(`A bed labeled "${input.label}" already exists in this room`);
      (err as { statusCode?: number }).statusCode = 409;
      throw err;
    }

    return prisma.bed.create({
      data: {
        roomId,
        label: input.label,
        bedType: input.bedType,
        pricePerNight: new Prisma.Decimal(input.pricePerNight),
        isActive: true,
      },
    });
  }

  static async updateBed(
    hotelId: number,
    roomId: number,
    bedId: number,
    input: UpdateBedInput
  ) {
    const applyBedUpdate = async (client: Prisma.TransactionClient | typeof prisma) => {
      const room = await client.room.findFirst({
        where: { id: roomId, hotelId },
      });

      if (!room || room.deletedAt !== null) {
        throw new AppError('Room not found or does not belong to this hotel', 404);
      }

      const bed = await client.bed.findFirst({
        where: { id: bedId, roomId },
      });

      if (!bed) {
        throw new AppError('Bed not found in this room', 404);
      }

      if (input.isActive === false) {
        await this.ensureBedCanDeactivate(
          client as Prisma.TransactionClient,
          roomId,
          bedId,
          new Date()
        );
      }

      if (input.label && input.label !== bed.label) {
        const existingLabel = await client.bed.findFirst({
          where: { roomId, label: input.label },
        });
        if (existingLabel) {
          throw new AppError(`A bed labeled "${input.label}" already exists in this room`, 409);
        }
      }

      return client.bed.update({
        where: { id: bedId },
        data: {
          label: input.label,
          bedType: input.bedType,
          pricePerNight:
            input.pricePerNight !== undefined
              ? new Prisma.Decimal(input.pricePerNight)
              : undefined,
          isActive: input.isActive,
        },
      });
    };

    if (input.isActive === false) {
      return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;
        return applyBedUpdate(tx);
      });
    }

    return applyBedUpdate(prisma);
  }

  static async listBeds(hotelId: number, roomId: number) {
    const room = await prisma.room.findFirst({
      where: { id: roomId, hotelId },
    });

    if (!room) {
      const err = new Error('Room not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    return prisma.bed.findMany({
      where: { roomId },
      orderBy: { label: 'asc' },
    });
  }

  // --------------------------------------------------------------------------
  // Maintenance Blocks
  // --------------------------------------------------------------------------

  static async createMaintenanceBlock(
    hotelId: number,
    input: CreateMaintenanceBlockInput
  ) {
    // 1. Verify room belongs to hotel (enforcing composite FK guarantee)
    const room = await prisma.room.findFirst({
      where: { id: input.roomId, hotelId },
    });

    if (!room) {
      const err = new Error('Room not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    const startDate = new Date(input.startDate);
    const endDate = new Date(input.endDate);

    if (startDate >= endDate) {
      const err = new Error('Start date must be strictly before end date');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    // 2. Prevent overlapping maintenance blocks for the same room
    const overlap = await prisma.maintenanceBlock.findFirst({
      where: {
        roomId: input.roomId,
        startDate: { lt: endDate },
        endDate: { gt: startDate },
      },
    });

    if (overlap) {
      const err = new Error(
        `A maintenance block already overlaps with the requested date range (${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]})`
      );
      (err as { statusCode?: number }).statusCode = 409;
      throw err;
    }

    return prisma.maintenanceBlock.create({
      data: {
        hotelId,
        roomId: input.roomId,
        startDate,
        endDate,
        reason: input.reason || null,
      },
    });
  }

  static async listMaintenanceBlocks(hotelId: number, roomId?: number) {
    return prisma.maintenanceBlock.findMany({
      where: {
        hotelId,
        ...(roomId ? { roomId } : {}),
      },
      include: {
        room: {
          select: { id: true, roomNumber: true, roomType: true },
        },
      },
      orderBy: { startDate: 'asc' },
    });
  }

  static async deleteMaintenanceBlock(hotelId: number, blockId: number) {
    const block = await prisma.maintenanceBlock.findFirst({
      where: { id: blockId, hotelId },
    });

    if (!block) {
      const err = new Error('Maintenance block not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    await prisma.maintenanceBlock.delete({
      where: { id: blockId },
    });
  }
}
