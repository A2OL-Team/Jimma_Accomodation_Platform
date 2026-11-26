import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../utils/api-response';
import { parsePositiveIntId } from '../utils/params.util';
import { CommissionService } from '../services/commission.service';
import {
  listAdminCommissionsQuerySchema,
  listHotelCommissionsQuerySchema,
  settleHotelCommissionsSchema,
  waiveCommissionSchema,
} from '../validations/commission.validation';

export class CommissionController {
  // --------------------------------------------------------------------------
  // Hotel Manager Endpoints
  // --------------------------------------------------------------------------

  static async listHotelCommissions(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const query = listHotelCommissionsQuerySchema.parse(req.query);
      const result = await CommissionService.listHotelCommissions(hotelId, query);
      return ApiResponse.success(res, result, 'Hotel commission records retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getHotelCommissionById(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const feeId = parsePositiveIntId(req.params.feeId, 'feeId');
      const record = await CommissionService.getHotelCommissionById(hotelId, feeId);
      return ApiResponse.success(res, record, 'Commission record details retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Super Admin Endpoints
  // --------------------------------------------------------------------------

  static async listAdminCommissions(req: Request, res: Response, next: NextFunction) {
    try {
      const query = listAdminCommissionsQuerySchema.parse(req.query);
      const result = await CommissionService.listAdminCommissions(query);
      return ApiResponse.success(res, result, 'Platform commission records retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getAdminHotelBalances(_req: Request, res: Response, next: NextFunction) {
    try {
      const balances = await CommissionService.getAdminHotelBalances();
      return ApiResponse.success(res, balances, 'Hotel commission balances retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async listSettlementHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const query = listAdminCommissionsQuerySchema.parse(req.query);
      const result = await CommissionService.listSettlementHistory(query);
      return ApiResponse.success(res, result, 'Settlement history retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async settleHotelCommissions(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = parsePositiveIntId(req.params.hotelId, 'hotelId');
      const validated = settleHotelCommissionsSchema.parse(req.body);
      const result = await CommissionService.settleHotelCommissions(
        hotelId,
        req.user!.id,
        validated,
        req.ip,
        req.get('user-agent')
      );
      return ApiResponse.success(res, result, 'Hotel commissions settled successfully');
    } catch (error) {
      next(error);
    }
  }

  static async waiveCommission(req: Request, res: Response, next: NextFunction) {
    try {
      const feeId = parsePositiveIntId(req.params.feeId, 'feeId');
      const { reason } = waiveCommissionSchema.parse(req.body);
      const updated = await CommissionService.waiveCommission(
        feeId,
        req.user!.id,
        reason,
        req.ip,
        req.get('user-agent')
      );
      return ApiResponse.success(res, updated, 'Commission record waived successfully');
    } catch (error) {
      next(error);
    }
  }
}
