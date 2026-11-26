import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../utils/api-response';
import { parsePositiveIntId } from '../utils/params.util';
import { ReportingService } from '../services/reporting.service';
import {
  auditLogQuerySchema,
  hotelDashboardQuerySchema,
  paymentReportQuerySchema,
  reservationReportQuerySchema,
} from '../validations/reporting.validation';

export class ReportingController {
  // --------------------------------------------------------------------------
  // Dashboards
  // --------------------------------------------------------------------------

  static async getAdminDashboard(_req: Request, res: Response, next: NextFunction) {
    try {
      const stats = await ReportingService.getAdminDashboardStats();
      return ApiResponse.success(res, stats, 'Admin dashboard statistics retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getHotelDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const query = hotelDashboardQuerySchema.parse(req.query);
      const stats = await ReportingService.getHotelDashboardStats(hotelId, query);
      return ApiResponse.success(res, stats, 'Hotel dashboard statistics retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Reports
  // --------------------------------------------------------------------------

  static async getAdminReservationReport(req: Request, res: Response, next: NextFunction) {
    try {
      const query = reservationReportQuerySchema.parse(req.query);
      const report = await ReportingService.getReservationReport(query);
      return ApiResponse.success(res, report, 'Platform reservation report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getHotelReservationReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const query = reservationReportQuerySchema.parse(req.query);
      const report = await ReportingService.getReservationReport(query, hotelId);
      return ApiResponse.success(res, report, 'Hotel reservation report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getAdminPaymentReport(req: Request, res: Response, next: NextFunction) {
    try {
      const query = paymentReportQuerySchema.parse(req.query);
      const report = await ReportingService.getPaymentReport(query);
      return ApiResponse.success(res, report, 'Platform payment report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getHotelPaymentReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const query = paymentReportQuerySchema.parse(req.query);
      const report = await ReportingService.getPaymentReport(query, hotelId);
      return ApiResponse.success(res, report, 'Hotel payment report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  // --------------------------------------------------------------------------
  // Audit Logs
  // --------------------------------------------------------------------------

  static async listAdminAuditLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const query = auditLogQuerySchema.parse(req.query);
      const logs = await ReportingService.listAdminAuditLogs(query);
      return ApiResponse.success(res, logs, 'Platform audit logs retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getAdminAuditLogById(req: Request, res: Response, next: NextFunction) {
    try {
      const logId = parsePositiveIntId(req.params.id, 'auditLogId');
      const log = await ReportingService.getAdminAuditLogById(logId);
      return ApiResponse.success(res, log, 'Audit log entry retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async listHotelAuditLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const query = auditLogQuerySchema.parse(req.query);
      const logs = await ReportingService.listHotelAuditLogs(hotelId, query);
      return ApiResponse.success(res, logs, 'Hotel audit logs retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getHotelAuditLogById(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const logId = parsePositiveIntId(req.params.id, 'auditLogId');
      const log = await ReportingService.getHotelAuditLogById(hotelId, logId);
      return ApiResponse.success(res, log, 'Hotel audit log entry retrieved successfully');
    } catch (error) {
      next(error);
    }
  }
}
