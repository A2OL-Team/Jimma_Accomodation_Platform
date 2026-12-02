import { Request, Response, NextFunction } from 'express';
import { NotificationService } from '../services/notification.service';
import { ApiResponse } from '../utils/api-response';
import { AppError } from '../middlewares/error.middleware';
import {
  listNotificationsQuerySchema,
  smsStatusQuerySchema,
  updateSmsPreferenceSchema,
} from '../validations/notification.validation';

export class NotificationController {
  static async listMyNotifications(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const query = listNotificationsQuerySchema.parse(req.query);
      const result = await NotificationService.listMyNotifications(req.user!.id, query);
      ApiResponse.success(res, result, 'Notifications retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  static async getUnreadCount(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const unreadCount = await NotificationService.getUnreadCount(req.user!.id);
      ApiResponse.success(res, { unreadCount }, 'Unread notification count retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async markAsRead(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError('Invalid notification ID', 400);
      }
      const result = await NotificationService.markAsRead(req.user!.id, id);
      ApiResponse.success(res, result, 'Notification marked as read');
    } catch (error) {
      next(error);
    }
  }

  static async getMySmsStatuses(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const query = smsStatusQuerySchema.parse(req.query);
      const statuses = await NotificationService.getMySmsDeliveryStatuses(
        req.user!.id,
        query.reservationId
      );
      ApiResponse.success(res, { statuses }, 'SMS delivery statuses retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async getPreferences(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const result = await NotificationService.getNotificationPreferences(req.user!.id);
      ApiResponse.success(res, result, 'Notification preferences retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async updateSmsPreference(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const validated = updateSmsPreferenceSchema.parse(req.body);
      const result = await NotificationService.updateSmsPreference(
        req.user!.id,
        validated,
        req.ip,
        req.get('user-agent')
      );
      ApiResponse.success(res, result, 'Notification preferences updated');
    } catch (error) {
      next(error);
    }
  }

  static async refreshSmsStatus(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError('Invalid notification ID', 400);
      }
      const result = await NotificationService.refreshSmsStatus(req.user!.id, id);
      ApiResponse.success(res, result, 'SMS status refreshed from provider');
    } catch (error) {
      next(error);
    }
  }

  static async handleSmsHubWebhook(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
      const signatureHeader =
        req.get('x-smshub-signature') ?? req.get('x-webhook-signature');
      const result = await NotificationService.handleSmsHubWebhook({
        rawBody,
        signatureHeader,
        payload: (req.body || {}) as Record<string, unknown>,
      });
      ApiResponse.success(res, result, 'Webhook processed');
    } catch (error) {
      next(error);
    }
  }
}
