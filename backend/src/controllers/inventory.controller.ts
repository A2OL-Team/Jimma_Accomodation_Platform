import { Request, Response, NextFunction } from 'express';
import { InventoryService } from '../services/inventory.service';
import { ApiResponse } from '../utils/api-response';
import { parsePositiveIntId } from '../utils/params.util';
import {
  createRoomSchema,
  updateRoomSchema,
  roomTranslationSchema,
  createBedSchema,
  updateBedSchema,
  createMaintenanceBlockSchema,
  setRoomActiveSchema,
} from '../validations/inventory.validation';

export class InventoryController {
  // --------------------------------------------------------------------------
  // Rooms
  // --------------------------------------------------------------------------

  static async createRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const validated = createRoomSchema.parse(req.body);
      const room = await InventoryService.createRoom(hotelId, validated);
      ApiResponse.success(res, room, 'Room created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async updateRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const validated = updateRoomSchema.parse(req.body);
      const room = await InventoryService.updateRoom(hotelId, roomId, validated);
      ApiResponse.success(res, room, 'Room updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const room = await InventoryService.getRoom(hotelId, roomId);
      ApiResponse.success(res, room, 'Room details retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async listRooms(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const includeInactive = req.query.includeInactive === 'true';
      const rooms = await InventoryService.listRooms(hotelId, includeInactive);
      ApiResponse.success(res, rooms, 'Rooms list retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async setRoomActive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const { isActive } = setRoomActiveSchema.parse(req.body);
      const room = await InventoryService.setRoomActive(hotelId, roomId, isActive);
      ApiResponse.success(res, room, `Room active status set to ${isActive}`);
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Room Translations & Images
  // --------------------------------------------------------------------------

  static async upsertRoomTranslation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const validated = roomTranslationSchema.parse(req.body);
      const translation = await InventoryService.upsertRoomTranslation(hotelId, roomId, validated);
      ApiResponse.success(res, translation, 'Room translation saved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async addRoomImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const file = req.file;

      if (!file) {
        ApiResponse.error(res, 'Image file is required', 400);
        return;
      }

      const altText = req.body.altText;
      const isCover = req.body.isCover === 'true' || req.body.isCover === true;

      const image = await InventoryService.addRoomImage(
        hotelId,
        roomId,
        file,
        altText,
        isCover,
        req.user?.id
      );

      ApiResponse.success(res, image, 'Room image uploaded successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async deleteRoomImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const imageId = parsePositiveIntId(req.params.imageId, 'imageId');
      await InventoryService.deleteRoomImage(hotelId, roomId, imageId);
      ApiResponse.success(res, null, 'Room image deleted successfully');
    } catch (error) {
      next(error);
    }
  }

  static async replaceRoomImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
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

      const updated = await InventoryService.replaceRoomImage(
        hotelId,
        roomId,
        imageId,
        file,
        altText,
        isCover
      );

      ApiResponse.success(res, updated, 'Room image replaced successfully');
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Beds
  // --------------------------------------------------------------------------

  static async createBed(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const validated = createBedSchema.parse(req.body);
      const bed = await InventoryService.createBed(hotelId, roomId, validated);
      ApiResponse.success(res, bed, 'Bed created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async updateBed(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const bedId = parsePositiveIntId(req.params.bedId, 'bedId');
      const validated = updateBedSchema.parse(req.body);
      const bed = await InventoryService.updateBed(hotelId, roomId, bedId, validated);
      ApiResponse.success(res, bed, 'Bed updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async listBeds(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = parsePositiveIntId(req.params.roomId, 'roomId');
      const beds = await InventoryService.listBeds(hotelId, roomId);
      ApiResponse.success(res, beds, 'Beds list retrieved');
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Maintenance Blocks
  // --------------------------------------------------------------------------

  static async createMaintenanceBlock(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const validated = createMaintenanceBlockSchema.parse(req.body);
      const block = await InventoryService.createMaintenanceBlock(hotelId, validated);
      ApiResponse.success(res, block, 'Maintenance block created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async listMaintenanceBlocks(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const roomId = req.query.roomId
        ? parsePositiveIntId(req.query.roomId as string, 'roomId')
        : undefined;
      const blocks = await InventoryService.listMaintenanceBlocks(hotelId, roomId);
      ApiResponse.success(res, blocks, 'Maintenance blocks retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async deleteMaintenanceBlock(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const blockId = parsePositiveIntId(req.params.blockId, 'blockId');
      await InventoryService.deleteMaintenanceBlock(hotelId, blockId);
      ApiResponse.success(res, null, 'Maintenance block removed successfully');
    } catch (error) {
      next(error);
    }
  }
}
