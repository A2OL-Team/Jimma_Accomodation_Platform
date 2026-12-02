import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware';
import { NotificationController } from '../controllers/notification.controller';

const router = Router();

// Inbound provider webhook (authenticated via HMAC-SHA256 signature, not user JWT)
router.post('/webhooks/smshub', NotificationController.handleSmsHubWebhook);

// All other notification routes require an authenticated user.
// Ownership is always derived from req.user.id.
router.use(authenticate);

router.get('/', NotificationController.listMyNotifications);
router.get('/unread-count', NotificationController.getUnreadCount);
router.get('/sms-status', NotificationController.getMySmsStatuses);
router.get('/preferences', NotificationController.getPreferences);
router.patch('/preferences', NotificationController.updateSmsPreference);
router.get('/:id/sms-status', NotificationController.refreshSmsStatus);
router.patch('/preferences/sms', NotificationController.updateSmsPreference);
router.patch('/:id/read', NotificationController.markAsRead);

export default router;
