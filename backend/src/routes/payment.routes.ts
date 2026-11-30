import { Router } from 'express';
import multer from 'multer';
import { StaffPermission } from '@prisma/client';
import { PaymentController } from '../controllers/payment.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { requireHotelTenant } from '../middlewares/tenant.middleware';
import { requirePermission } from '../middlewares/role.middleware';
import { createRateLimiter } from '../middlewares/rate-limit.middleware';
import { AppError } from '../middlewares/error.middleware';

const paymentProofRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: 'Too many payment proof submission attempts. Please try again after 15 minutes.',
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new AppError('Invalid file type. Only JPEG, PNG, WEBP, and PDF are allowed.', 400));
    }
  },
});

export const paymentPublicRouter = Router();

// POST /api/reservations/payment-proof - Public guest proof submission
paymentPublicRouter.post(
  '/payment-proof',
  paymentProofRateLimiter,
  upload.single('receipt'),
  PaymentController.submitPaymentProof
);

export const hotelPaymentRouter = Router();

// GET /api/hotels/:hotelId/payments/awaiting - Staff list awaiting verification
hotelPaymentRouter.get(
  '/:hotelId/payments/awaiting',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.VIEW_PAYMENTS),
  PaymentController.listAwaitingPayments
);

// GET /api/hotels/:hotelId/payments/:id/receipt - Staff secure receipt download
hotelPaymentRouter.get(
  '/:hotelId/payments/:id/receipt',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.VIEW_PAYMENTS),
  PaymentController.getReceiptFile
);

// GET /api/hotels/:hotelId/payments/:id - Staff single payment details
hotelPaymentRouter.get(
  '/:hotelId/payments/:id',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.VIEW_PAYMENTS),
  PaymentController.getPaymentDetails
);

// PATCH /api/hotels/:hotelId/payments/:id/verify - Staff verify payment
hotelPaymentRouter.patch(
  '/:hotelId/payments/:id/verify',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.MANAGE_PAYMENTS),
  PaymentController.verifyPayment
);

// PATCH /api/hotels/:hotelId/payments/:id/reject - Staff reject payment
hotelPaymentRouter.patch(
  '/:hotelId/payments/:id/reject',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.MANAGE_PAYMENTS),
  PaymentController.rejectPayment
);
