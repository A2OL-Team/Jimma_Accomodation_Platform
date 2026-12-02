import { UserRole, HotelPaymentProvider, Prisma } from '@prisma/client';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { storageProvider } from '../lib/storage';
import { RequestUser } from '../types/express';
import { validateFileContent } from '../utils/file-validation.util';
import {
  deleteOrphanedFile,
  safeDeleteUnreferencedFile,
} from '../utils/file-cleanup.util';
import {
  CreateHotelInput,
  UpdateHotelProfileInput,
  HotelTranslationInput,
  HotelPaymentAccountInput,
} from '../validations/hotel.validation';

export class HotelService {
  /**
   * Registers a new hotel property.
   * Access: SUPER_ADMIN only.
   */
  static async createHotel(input: CreateHotelInput) {
    const existingSlug = await prisma.hotel.findUnique({
      where: { slug: input.slug },
    });

    if (existingSlug) {
      const err = new Error('A hotel with this URL slug already exists');
      (err as { statusCode?: number }).statusCode = 409;
      throw err;
    }

    return prisma.hotel.create({
      data: {
        name: input.name,
        slug: input.slug,
        city: input.city,
        subCity: input.subCity,
        woreda: input.woreda,
        latitude: input.latitude ? new Prisma.Decimal(input.latitude) : null,
        longitude: input.longitude ? new Prisma.Decimal(input.longitude) : null,
        starRating: input.starRating,
        contactPhone: input.contactPhone,
        contactEmail: input.contactEmail,
        isApproved: false, // Must be explicitly approved
        isActive: true,
      },
    });
  }

  /**
   * Updates permitted hotel profile fields.
   * Access: SUPER_ADMIN (any hotel) or HOTEL_MANAGER (own hotel only).
   */
  static async updateHotel(
    hotelId: number,
    input: UpdateHotelProfileInput,
    actingUser: RequestUser
  ) {
    // Tenant check
    if (
      actingUser.role !== UserRole.SUPER_ADMIN &&
      actingUser.hotelId !== hotelId
    ) {
      const err = new Error('Access denied: cannot modify another hotel property');
      (err as { statusCode?: number }).statusCode = 403;
      throw err;
    }

    const hotel = await prisma.hotel.findUnique({
      where: { id: hotelId },
    });

    if (!hotel || hotel.deletedAt !== null) {
      const err = new Error('Hotel not found');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    if (input.slug && input.slug !== hotel.slug) {
      const existingSlug = await prisma.hotel.findUnique({
        where: { slug: input.slug },
      });
      if (existingSlug) {
        const err = new Error('A hotel with this URL slug already exists');
        (err as { statusCode?: number }).statusCode = 409;
        throw err;
      }
    }

    return prisma.hotel.update({
      where: { id: hotelId },
      data: {
        name: input.name,
        slug: input.slug,
        city: input.city,
        subCity: input.subCity,
        woreda: input.woreda,
        latitude: input.latitude !== undefined ? new Prisma.Decimal(input.latitude) : undefined,
        longitude: input.longitude !== undefined ? new Prisma.Decimal(input.longitude) : undefined,
        starRating: input.starRating,
        contactPhone: input.contactPhone,
        contactEmail: input.contactEmail,
      },
    });
  }

  /**
   * Sets hotel approval status.
   * Access: SUPER_ADMIN only.
   */
  static async setApproval(hotelId: number, isApproved: boolean) {
    const hotel = await prisma.hotel.findUnique({ where: { id: hotelId } });
    if (!hotel || hotel.deletedAt !== null) {
      const err = new Error('Hotel not found');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    return prisma.hotel.update({
      where: { id: hotelId },
      data: { isApproved },
    });
  }

  /**
   * Activates or deactivates a hotel.
   * Access: SUPER_ADMIN only.
   */
  static async setActive(hotelId: number, isActive: boolean) {
    const hotel = await prisma.hotel.findUnique({ where: { id: hotelId } });
    if (!hotel || hotel.deletedAt !== null) {
      const err = new Error('Hotel not found');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    return prisma.hotel.update({
      where: { id: hotelId },
      data: { isActive },
    });
  }

  /**
   * Retrieves single hotel profile with translations and cover image.
   */
  static async getHotel(
    hotelId: number,
    requireApproved = true,
    includePaymentAccounts = false
  ) {
    const hotel = await prisma.hotel.findUnique({
      where: { id: hotelId },
      include: {
        translations: true,
        images: {
          orderBy: { sortOrder: 'asc' },
        },
        ...(includePaymentAccounts
          ? {
              paymentAccounts: {
                where: { isActive: true },
              },
            }
          : {}),
      },
    });

    if (!hotel || hotel.deletedAt !== null) {
      const err = new Error('Hotel not found');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    if (requireApproved && (!hotel.isApproved || !hotel.isActive)) {
      const err = new Error('Hotel is not publicly available');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    return hotel;
  }

  /**
   * Lists hotels.
   * Super Admins see all hotels; public/guests see only approved and active hotels.
   */
  static async listHotels(actingUser?: RequestUser) {
    const isSuperAdmin = actingUser?.role === UserRole.SUPER_ADMIN;

    return prisma.hotel.findMany({
      where: isSuperAdmin
        ? { deletedAt: null }
        : { isApproved: true, isActive: true, deletedAt: null },
      include: {
        translations: true,
        images: {
          where: { isCover: true },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // --------------------------------------------------------------------------
  // Hotel Images
  // --------------------------------------------------------------------------

  static async addHotelImage(
    hotelId: number,
    file: Express.Multer.File,
    altText?: string,
    isCover = false,
    uploadedById?: number
  ) {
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
      originalname: `hotel_${Date.now()}_${randomSuffix}${validation.detectedExtension}`,
      mimetype: validation.detectedMime,
    };

    let uploadMeta: { storageKey: string; url: string } | null = null;
    try {
      uploadMeta = await storageProvider.upload(sanitizedFile, `hotels/${hotelId}`);

      return await prisma.$transaction(async (tx) => {
        if (isCover) {
          await tx.hotelImage.updateMany({
            where: { hotelId, isCover: true },
            data: { isCover: false },
          });
        }

        return tx.hotelImage.create({
          data: {
            hotelId,
            storageKey: uploadMeta!.storageKey,
            url: uploadMeta!.url,
            altText: altText || null,
            isCover,
            uploadedById: uploadedById || null,
          },
        });
      });
    } catch (dbError) {
      // Transaction failed: Clean up newly uploaded orphaned file
      if (uploadMeta) {
        await deleteOrphanedFile(uploadMeta.storageKey);
      }
      throw dbError;
    }
  }

  static async replaceHotelImage(
    hotelId: number,
    imageId: number,
    file: Express.Multer.File,
    altText?: string,
    isCover?: boolean
  ) {
    const existing = await prisma.hotelImage.findFirst({
      where: { id: imageId, hotelId },
    });

    if (!existing) {
      const err = new Error('Image not found or does not belong to this hotel');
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
      originalname: `hotel_${Date.now()}_${randomSuffix}${validation.detectedExtension}`,
      mimetype: validation.detectedMime,
    };

    const oldStorageKey = existing.storageKey;
    let newUploadMeta: { storageKey: string; url: string } | null = null;

    try {
      newUploadMeta = await storageProvider.upload(sanitizedFile, `hotels/${hotelId}`);

      const updated = await prisma.$transaction(async (tx) => {
        if (isCover) {
          await tx.hotelImage.updateMany({
            where: { hotelId, isCover: true, id: { not: imageId } },
            data: { isCover: false },
          });
        }

        return tx.hotelImage.update({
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

  static async deleteHotelImage(hotelId: number, imageId: number) {
    const image = await prisma.hotelImage.findFirst({
      where: { id: imageId, hotelId },
    });

    if (!image) {
      const err = new Error('Image not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    await prisma.hotelImage.delete({
      where: { id: imageId },
    });

    // Safely delete unreferenced file from storage; does not throw if file is missing or shared
    await safeDeleteUnreferencedFile(image.storageKey);
  }

  static async setCoverImage(hotelId: number, imageId: number) {
    const image = await prisma.hotelImage.findFirst({
      where: { id: imageId, hotelId },
    });

    if (!image) {
      const err = new Error('Image not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    return prisma.$transaction(async (tx) => {
      await tx.hotelImage.updateMany({
        where: { hotelId, isCover: true },
        data: { isCover: false },
      });

      return tx.hotelImage.update({
        where: { id: imageId },
        data: { isCover: true },
      });
    });
  }

  // --------------------------------------------------------------------------
  // Multilingual Translations
  // --------------------------------------------------------------------------

  static async upsertHotelTranslation(
    hotelId: number,
    input: HotelTranslationInput
  ) {
    const amenitiesJson = input.amenities ? JSON.stringify(input.amenities) : null;

    return prisma.hotelTranslation.upsert({
      where: {
        hotelId_locale: {
          hotelId,
          locale: input.locale,
        },
      },
      update: {
        name: input.name,
        description: input.description,
        addressText: input.addressText,
        amenities: amenitiesJson,
      },
      create: {
        hotelId,
        locale: input.locale,
        name: input.name,
        description: input.description,
        addressText: input.addressText,
        amenities: amenitiesJson,
      },
    });
  }

  static async getHotelTranslations(hotelId: number) {
    return prisma.hotelTranslation.findMany({
      where: { hotelId },
    });
  }

  // --------------------------------------------------------------------------
  // Payment Accounts
  // --------------------------------------------------------------------------

  static async createPaymentAccount(
    hotelId: number,
    input: HotelPaymentAccountInput
  ) {
    return prisma.hotelPaymentAccount.create({
      data: {
        hotelId,
        provider: input.provider,
        accountName: input.accountName.trim(),
        accountNumber: input.accountNumber.trim(),
        bankName:
          input.provider === HotelPaymentProvider.BANK_TRANSFER
            ? input.bankName?.trim() || null
            : null,
        isActive: input.isActive ?? true,
      },
    });
  }

  static async updatePaymentAccount(
    hotelId: number,
    accountId: number,
    input: Partial<HotelPaymentAccountInput>
  ) {
    const existing = await prisma.hotelPaymentAccount.findFirst({
      where: { id: accountId, hotelId },
    });

    if (!existing) {
      const err = new Error('Payment account not found or does not belong to this hotel');
      (err as { statusCode?: number }).statusCode = 404;
      throw err;
    }

    const nextProvider = input.provider ?? existing.provider;
    const nextBankName =
      nextProvider === HotelPaymentProvider.BANK_TRANSFER
        ? input.bankName !== undefined
          ? input.bankName.trim()
          : existing.bankName
        : null;

    if (
      nextProvider === HotelPaymentProvider.BANK_TRANSFER &&
      (!nextBankName || nextBankName.trim().length === 0)
    ) {
      const err = new Error('Bank name is required when provider is BANK_TRANSFER');
      (err as { statusCode?: number }).statusCode = 400;
      throw err;
    }

    return prisma.hotelPaymentAccount.update({
      where: { id: accountId },
      data: {
        accountName: input.accountName?.trim(),
        accountNumber: input.accountNumber?.trim(),
        bankName: nextBankName,
        isActive: input.isActive,
      },
    });
  }

  static async getPaymentAccounts(hotelId: number) {
    return prisma.hotelPaymentAccount.findMany({
      where: { hotelId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
