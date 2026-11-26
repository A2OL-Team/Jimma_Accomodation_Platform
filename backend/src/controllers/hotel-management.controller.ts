import { Request, Response, NextFunction } from 'express';
import { HotelService } from '../services/hotel.service';
import { ApiResponse } from '../utils/api-response';
import { parsePositiveIntId } from '../utils/params.util';
import {
  createHotelSchema,
  updateHotelProfileSchema,
  hotelTranslationSchema,
  hotelPaymentAccountSchema,
  setHotelApprovalSchema,
  setHotelActiveSchema,
} from '../validations/hotel.validation';

export class HotelManagementController {
  static async createHotel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createHotelSchema.parse(req.body);
      const hotel = await HotelService.createHotel(validated);
      ApiResponse.success(res, hotel, 'Hotel registered successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async updateHotel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const validated = updateHotelProfileSchema.parse(req.body);
      const updated = await HotelService.updateHotel(hotelId, validated, req.user!);
      ApiResponse.success(res, updated, 'Hotel profile updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async setApproval(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = parsePositiveIntId(req.params.hotelId, 'hotelId');
      const { isApproved } = setHotelApprovalSchema.parse(req.body);
      const updated = await HotelService.setApproval(hotelId, isApproved);
      ApiResponse.success(res, updated, `Hotel approval status set to ${isApproved}`);
    } catch (error) {
      next(error);
    }
  }

  static async setActive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = parsePositiveIntId(req.params.hotelId, 'hotelId');
      const { isActive } = setHotelActiveSchema.parse(req.body);
      const updated = await HotelService.setActive(hotelId, isActive);
      ApiResponse.success(res, updated, `Hotel active status set to ${isActive}`);
    } catch (error) {
      next(error);
    }
  }

  static async getHotel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = parsePositiveIntId(req.params.hotelId, 'hotelId');
      // Only SUPER_ADMIN or this hotel's HOTEL_MANAGER may view unapproved/inactive state and payment accounts
      const canViewManagementDetails =
        req.user?.role === 'SUPER_ADMIN' ||
        (req.user?.role === 'HOTEL_MANAGER' && req.user.hotelId === hotelId);

      const hotel = await HotelService.getHotel(
        hotelId,
        !canViewManagementDetails,
        canViewManagementDetails
      );
      ApiResponse.success(res, hotel, 'Hotel details retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async listHotels(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotels = await HotelService.listHotels(req.user);
      ApiResponse.success(res, hotels, 'Hotels list retrieved');
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Images
  // --------------------------------------------------------------------------

  static async addHotelImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const file = req.file;

      if (!file) {
        ApiResponse.error(res, 'Image file is required', 400);
        return;
      }

      const altText = req.body.altText;
      const isCover = req.body.isCover === 'true' || req.body.isCover === true;

      const image = await HotelService.addHotelImage(
        hotelId,
        file,
        altText,
        isCover,
        req.user?.id
      );

      ApiResponse.success(res, image, 'Hotel image uploaded successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async deleteHotelImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const imageId = parsePositiveIntId(req.params.imageId, 'imageId');
      await HotelService.deleteHotelImage(hotelId, imageId);
      ApiResponse.success(res, null, 'Hotel image deleted successfully');
    } catch (error) {
      next(error);
    }
  }

  static async replaceHotelImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const imageId = parsePositiveIntId(req.params.imageId, 'imageId');
      const file = req.file;

      if (!file) {
        ApiResponse.error(res, 'Replacement image file is required', 400);
        return;
      }

      const altText = req.body.altText;
      const isCover =
        req.body.isCover !== undefined
          ? req.body.isCover === 'true' || req.body.isCover === true
          : undefined;

      const updated = await HotelService.replaceHotelImage(
        hotelId,
        imageId,
        file,
        altText,
        isCover
      );

      ApiResponse.success(res, updated, 'Hotel image replaced successfully');
    } catch (error) {
      next(error);
    }
  }

  static async setCoverImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const imageId = parsePositiveIntId(req.params.imageId, 'imageId');
      const image = await HotelService.setCoverImage(hotelId, imageId);
      ApiResponse.success(res, image, 'Cover image updated successfully');
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Translations
  // --------------------------------------------------------------------------

  static async upsertTranslation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const validated = hotelTranslationSchema.parse(req.body);
      const translation = await HotelService.upsertHotelTranslation(hotelId, validated);
      ApiResponse.success(res, translation, 'Hotel translation saved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getTranslations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = parsePositiveIntId(req.params.hotelId, 'hotelId');
      const translations = await HotelService.getHotelTranslations(hotelId);
      ApiResponse.success(res, translations, 'Hotel translations retrieved');
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Payment Accounts
  // --------------------------------------------------------------------------

  static async createPaymentAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const validated = hotelPaymentAccountSchema.parse(req.body);
      const account = await HotelService.createPaymentAccount(hotelId, validated);
      ApiResponse.success(res, account, 'Payment account created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async updatePaymentAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const accountId = parsePositiveIntId(req.params.accountId, 'accountId');
      const validated = hotelPaymentAccountSchema.partial().parse(req.body);
      const account = await HotelService.updatePaymentAccount(hotelId, accountId, validated);
      ApiResponse.success(res, account, 'Payment account updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getPaymentAccounts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const accounts = await HotelService.getPaymentAccounts(hotelId);
      ApiResponse.success(res, accounts, 'Payment accounts retrieved');
    } catch (error) {
      next(error);
    }
  }
}
