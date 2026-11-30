import { Router } from 'express';
import healthRoutes from './health.routes';
import authRoutes from './auth.routes';
import { adminRouter } from './tenant.routes';
import hotelRoutes from './hotel-management.routes';
import {
  availabilityRouter,
  reservationPublicRouter,
  hotelReservationRouter,
  adminReservationRouter,
} from './reservation.routes';
import { paymentPublicRouter, hotelPaymentRouter } from './payment.routes';
import { hotelCommissionRouter, adminCommissionRouter } from './commission.routes';
import { adminReportingRouter, hotelReportingRouter } from './reporting.routes';
import notificationRoutes from './notification.routes';
import docsRoutes from './docs.routes';

const router = Router();

// Mount public and protected modules
router.use('/', healthRoutes);
router.use('/docs', docsRoutes);
router.use('/auth', authRoutes);
router.use('/admin', adminRouter);
router.use('/admin', adminReportingRouter);
router.use('/admin/reservations', adminReservationRouter);
router.use('/admin/commissions', adminCommissionRouter);
router.use('/hotels', hotelRoutes);
router.use('/hotels', hotelReservationRouter);
router.use('/hotels', hotelPaymentRouter);
router.use('/hotels', hotelCommissionRouter);
router.use('/hotels', hotelReportingRouter);
router.use('/availability', availabilityRouter);
router.use('/reservations', reservationPublicRouter);
router.use('/reservations', paymentPublicRouter);
router.use('/notifications', notificationRoutes);

export default router;
