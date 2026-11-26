import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { UserManagementService } from '../services/user-management.service';
import { ApiResponse } from '../utils/api-response';
import { parsePositiveIntId } from '../utils/params.util';
import {
  createManagerSchema,
  createStaffSchema,
  updateStaffSchema,
  setUserActiveSchema,
  updateStaffPermissionsSchema,
  updateManagerSchema,
  listAdminUsersQuerySchema,
} from '../validations/auth.validation';

export class AdminController {
  /**
   * Provisions a hotel manager account linked to a hotel.
   * Accessible only to SUPER_ADMIN.
   */
  static async createHotelManager(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const validated = createManagerSchema.parse(req.body);
      const manager = await AuthService.createHotelManager(validated);

      ApiResponse.success(
        res,
        manager,
        'Hotel manager account created successfully',
        201
      );
    } catch (error) {
      next(error);
    }
  }

  static async listUsers(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const query = listAdminUsersQuerySchema.parse(req.query);
      const result = await UserManagementService.listAdminUsers(query);
      ApiResponse.success(res, result, 'Users retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getUserById(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = parsePositiveIntId(req.params.userId, 'userId');
      const user = await UserManagementService.getAdminUserById(userId);
      ApiResponse.success(res, user, 'User details retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async updateHotelManager(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const managerUserId = parsePositiveIntId(req.params.userId, 'userId');
      const validated = updateManagerSchema.parse(req.body);
      const updated = await UserManagementService.updateHotelManager(
        managerUserId,
        req.user!.id,
        validated,
        req.ip,
        req.get('user-agent')
      );
      ApiResponse.success(res, updated, 'Hotel manager account updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async setUserActive(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const targetUserId = parsePositiveIntId(req.params.userId, 'userId');
      const { isActive } = setUserActiveSchema.parse(req.body);
      const updated = await UserManagementService.setAdminUserActive(
        targetUserId,
        req.user!.id,
        isActive,
        req.ip,
        req.get('user-agent')
      );
      ApiResponse.success(res, updated, `User active status set to ${isActive}`);
    } catch (error) {
      next(error);
    }
  }
}

export class HotelStaffController {
  /**
   * Provisions a hotel staff account linked to the manager's hotel.
   * Accessible only to HOTEL_MANAGER.
   */
  static async createStaff(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const validated = createStaffSchema.parse(req.body);
      const hotelId = req.hotelId!;

      const staff = await AuthService.createHotelStaff(hotelId, validated);

      ApiResponse.success(
        res,
        staff,
        'Hotel staff account created successfully',
        201
      );
    } catch (error) {
      next(error);
    }
  }

  static async listStaff(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const staff = await UserManagementService.listHotelStaff(hotelId);
      ApiResponse.success(res, staff, 'Hotel staff list retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async getStaffById(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const staffUserId = parsePositiveIntId(req.params.userId, 'userId');
      const staff = await UserManagementService.getHotelStaffById(hotelId, staffUserId);
      ApiResponse.success(res, staff, 'Hotel staff details retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async updateStaff(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const staffUserId = parsePositiveIntId(req.params.userId, 'userId');
      const validated = updateStaffSchema.parse(req.body);
      const updated = await UserManagementService.updateHotelStaff(
        hotelId,
        staffUserId,
        req.user!.id,
        validated,
        req.ip,
        req.get('user-agent')
      );
      ApiResponse.success(res, updated, 'Hotel staff updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async setStaffActive(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const staffUserId = parsePositiveIntId(req.params.userId, 'userId');
      const { isActive } = setUserActiveSchema.parse(req.body);
      const updated = await UserManagementService.setHotelStaffActive(
        hotelId,
        staffUserId,
        req.user!.id,
        isActive,
        req.ip,
        req.get('user-agent')
      );
      ApiResponse.success(res, updated, `Staff active status set to ${isActive}`);
    } catch (error) {
      next(error);
    }
  }

  static async updateStaffPermissions(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const hotelId = req.hotelId!;
      const staffUserId = parsePositiveIntId(req.params.userId, 'userId');
      const { permissions } = updateStaffPermissionsSchema.parse(req.body);
      const updated = await UserManagementService.updateHotelStaffPermissions(
        hotelId,
        staffUserId,
        req.user!.id,
        permissions,
        req.ip,
        req.get('user-agent')
      );
      ApiResponse.success(res, updated, 'Staff permissions updated successfully');
    } catch (error) {
      next(error);
    }
  }
}
