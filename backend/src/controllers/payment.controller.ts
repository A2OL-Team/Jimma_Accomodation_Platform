import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../utils/api-response';
import { parsePositiveIntId } from '../utils/params.util';
import { PaymentService } from '../services/payment.service';
import {
  submitPaymentProofSchema,
  verifyPaymentSchema,
  rejectPaymentSchema,
  listPaymentsQuerySchema,
} from '../validations/payment.validation';

export class PaymentController {
  /**
   * POST /api/reservations/payment-proof
   * Public guest payment proof submission
   */
  static async submitPaymentProof(req: Request, res: Response, next: NextFunction) {
    try {
      const validated = submitPaymentProofSchema.parse(req.body);
      const result = await PaymentService.submitPaymentProof(
        validated,
        req.file,
        req.ip,
        req.get('user-agent')
      );
      return ApiResponse.success(
        res,
        result,
        'Payment proof submitted successfully. Awaiting hotel verification.',
        201
      );
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/hotels/:hotelId/payments/awaiting
   * Staff view payments awaiting verification
   */
  static async listAwaitingPayments(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const query = listPaymentsQuerySchema.parse(req.query);
      const result = await PaymentService.listAwaitingPayments(hotelId, query);
      return ApiResponse.success(res, result, 'Payments retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/hotels/:hotelId/payments/:id
   * Staff view single payment details
   */
  static async getPaymentDetails(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const paymentId = parsePositiveIntId(req.params.id, 'paymentId');
      const result = await PaymentService.getPaymentDetails(hotelId, paymentId);
      return ApiResponse.success(res, result, 'Payment details retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /api/hotels/:hotelId/payments/:id/verify
   * Staff verify payment
   */
  static async verifyPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const paymentId = parsePositiveIntId(req.params.id, 'paymentId');
      const staffUserId = req.user!.id;
      const validated = verifyPaymentSchema.parse(req.body);

      const result = await PaymentService.verifyPayment(
        hotelId,
        paymentId,
        staffUserId,
        validated,
        req.ip,
        req.get('user-agent')
      );

      return ApiResponse.success(res, result, 'Payment verified and reservation confirmed successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /api/hotels/:hotelId/payments/:id/reject
   * Staff reject payment
   */
  static async rejectPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const paymentId = parsePositiveIntId(req.params.id, 'paymentId');
      const staffUserId = req.user!.id;
      const validated = rejectPaymentSchema.parse(req.body);

      const result = await PaymentService.rejectPayment(
        hotelId,
        paymentId,
        staffUserId,
        validated,
        req.ip,
        req.get('user-agent')
      );

      return ApiResponse.success(res, result, 'Payment rejected and reservation updated successfully');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/hotels/:hotelId/payments/:id/receipt
   * Secure receipt download/stream (tenant-isolated)
   */
  static async getReceiptFile(req: Request, res: Response, next: NextFunction) {
    try {
      const hotelId = req.hotelId!;
      const paymentId = parsePositiveIntId(req.params.id, 'paymentId');

      const fileInfo = await PaymentService.getReceiptFile(hotelId, paymentId);

      res.setHeader('Content-Type', fileInfo.mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${fileInfo.fileName}"`);
      return res.sendFile(fileInfo.filePath);
    } catch (error) {
      next(error);
    }
  }
}
