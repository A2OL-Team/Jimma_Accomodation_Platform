import { Router } from 'express';
import multer from 'multer';
import { UserRole, StaffPermission } from '@prisma/client';
import { HotelManagementController } from '../controllers/hotel-management.controller';
import { InventoryController } from '../controllers/inventory.controller';
import { HotelStaffController } from '../controllers/tenant-user.controller';
import { PaymentController } from '../controllers/payment.controller';
import { authenticate, optionalAuthenticate } from '../middlewares/auth.middleware';
import { requireRole, requirePermission } from '../middlewares/role.middleware';
import { requireHotelTenant } from '../middlewares/tenant.middleware';
import { AppError } from '../middlewares/error.middleware';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max file size
  fileFilter: (_req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new AppError('Invalid file type. Only JPEG, PNG, and WebP are allowed.', 400));
    }
  },
});

// ============================================================================
// 1. PUBLIC HOTEL ROUTES
// ============================================================================
router.get('/', optionalAuthenticate, HotelManagementController.listHotels);
router.get('/:hotelId', optionalAuthenticate, HotelManagementController.getHotel);
router.get('/:hotelId/translations', optionalAuthenticate, HotelManagementController.getTranslations);

// ============================================================================
// 2. SUPER ADMIN ROUTES
// ============================================================================
router.post(
  '/',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  HotelManagementController.createHotel
);

router.patch(
  '/:hotelId/approval',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  HotelManagementController.setApproval
);

router.patch(
  '/:hotelId/status',
  authenticate,
  requireRole(UserRole.SUPER_ADMIN),
  HotelManagementController.setActive
);

// ============================================================================
// 3. HOTEL TENANT - PROFILE, IMAGES & TRANSLATIONS
// ============================================================================
router.put(
  '/:hotelId',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelManagementController.updateHotel
);

router.post(
  '/:hotelId/images',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  upload.single('image'),
  HotelManagementController.addHotelImage
);

router.put(
  '/:hotelId/images/:imageId',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  upload.single('image'),
  HotelManagementController.replaceHotelImage
);

router.delete(
  '/:hotelId/images/:imageId',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelManagementController.deleteHotelImage
);

router.patch(
  '/:hotelId/images/:imageId/cover',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelManagementController.setCoverImage
);

router.put(
  '/:hotelId/translations',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelManagementController.upsertTranslation
);

// ============================================================================
// 4. HOTEL TENANT - STAFF PROVISIONING & PAYMENTS
// ============================================================================
router.post(
  '/:hotelId/users/staff',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER),
  requireHotelTenant,
  HotelStaffController.createStaff
);

router.get(
  '/:hotelId/users/staff',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelStaffController.listStaff
);

router.get(
  '/:hotelId/users/staff/:userId',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelStaffController.getStaffById
);

router.patch(
  '/:hotelId/users/staff/:userId',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelStaffController.updateStaff
);

router.patch(
  '/:hotelId/users/staff/:userId/status',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelStaffController.setStaffActive
);

router.patch(
  '/:hotelId/users/staff/:userId/permissions',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelStaffController.updateStaffPermissions
);

router.get(
  '/:hotelId/payments',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.VIEW_PAYMENTS),
  PaymentController.listAwaitingPayments
);

// ============================================================================
// 5. HOTEL TENANT - PAYMENT ACCOUNTS
// ============================================================================
router.post(
  '/:hotelId/payment-accounts',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelManagementController.createPaymentAccount
);

router.patch(
  '/:hotelId/payment-accounts/:accountId',
  authenticate,
  requireRole(UserRole.HOTEL_MANAGER, UserRole.SUPER_ADMIN),
  requireHotelTenant,
  HotelManagementController.updatePaymentAccount
);

router.get(
  '/:hotelId/payment-accounts',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.VIEW_PAYMENTS),
  HotelManagementController.getPaymentAccounts
);

// ============================================================================
// 5. INVENTORY - ROOMS
// ============================================================================
router.post(
  '/:hotelId/rooms',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.createRoom
);

router.get(
  '/:hotelId/rooms',
  authenticate,
  requireHotelTenant,
  InventoryController.listRooms
);

router.get(
  '/:hotelId/rooms/:roomId',
  authenticate,
  requireHotelTenant,
  InventoryController.getRoom
);

router.put(
  '/:hotelId/rooms/:roomId',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.updateRoom
);

router.patch(
  '/:hotelId/rooms/:roomId/status',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.setRoomActive
);

router.put(
  '/:hotelId/rooms/:roomId/translations',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.upsertRoomTranslation
);

router.post(
  '/:hotelId/rooms/:roomId/images',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  upload.single('image'),
  InventoryController.addRoomImage
);

router.put(
  '/:hotelId/rooms/:roomId/images/:imageId',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  upload.single('image'),
  InventoryController.replaceRoomImage
);

router.delete(
  '/:hotelId/rooms/:roomId/images/:imageId',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.deleteRoomImage
);

// ============================================================================
// 6. INVENTORY - BEDS
// ============================================================================
router.post(
  '/:hotelId/rooms/:roomId/beds',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.createBed
);

router.get(
  '/:hotelId/rooms/:roomId/beds',
  authenticate,
  requireHotelTenant,
  InventoryController.listBeds
);

router.put(
  '/:hotelId/rooms/:roomId/beds/:bedId',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.updateBed
);

// ============================================================================
// 7. INVENTORY - MAINTENANCE BLOCKS
// ============================================================================
router.post(
  '/:hotelId/maintenance',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.createMaintenanceBlock
);

router.get(
  '/:hotelId/maintenance',
  authenticate,
  requireHotelTenant,
  InventoryController.listMaintenanceBlocks
);

router.delete(
  '/:hotelId/maintenance/:blockId',
  authenticate,
  requireHotelTenant,
  requirePermission(StaffPermission.UPDATE_AVAILABILITY),
  InventoryController.deleteMaintenanceBlock
);

export default router;
