-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `uuid` CHAR(36) NOT NULL,
    `role` ENUM('SUPER_ADMIN', 'HOTEL_MANAGER', 'HOTEL_STAFF', 'GUEST') NOT NULL DEFAULT 'GUEST',
    `email` VARCHAR(191) NULL,
    `phone` VARCHAR(32) NULL,
    `passwordHash` VARCHAR(255) NULL,
    `firstName` VARCHAR(100) NULL,
    `lastName` VARCHAR(100) NULL,
    `locale` ENUM('en', 'am', 'or') NOT NULL DEFAULT 'en',
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `emailVerifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `users_uuid_key`(`uuid`),
    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `users_email_idx`(`email`),
    INDEX `users_phone_idx`(`phone`),
    INDEX `users_role_idx`(`role`),
    INDEX `users_deletedAt_idx`(`deletedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hotel_users` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `userId` INTEGER UNSIGNED NOT NULL,
    `hotelId` INTEGER UNSIGNED NOT NULL,
    `permissions` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `hotel_users_userId_key`(`userId`),
    INDEX `hotel_users_hotelId_idx`(`hotelId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hotels` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `uuid` CHAR(36) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `slug` VARCHAR(255) NOT NULL,
    `city` VARCHAR(100) NOT NULL,
    `subCity` VARCHAR(100) NULL,
    `woreda` VARCHAR(100) NULL,
    `latitude` DECIMAL(10, 8) NULL,
    `longitude` DECIMAL(11, 8) NULL,
    `starRating` TINYINT NULL,
    `contactPhone` VARCHAR(32) NULL,
    `contactEmail` VARCHAR(191) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `isApproved` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `hotels_uuid_key`(`uuid`),
    UNIQUE INDEX `hotels_slug_key`(`slug`),
    INDEX `hotels_slug_idx`(`slug`),
    INDEX `hotels_city_idx`(`city`),
    INDEX `hotels_isActive_idx`(`isActive`),
    INDEX `hotels_deletedAt_idx`(`deletedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hotel_translations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `hotelId` INTEGER UNSIGNED NOT NULL,
    `locale` ENUM('en', 'am', 'or') NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `description` TEXT NULL,
    `addressText` VARCHAR(500) NULL,
    `amenities` TEXT NULL,

    INDEX `hotel_translations_hotelId_idx`(`hotelId`),
    UNIQUE INDEX `hotel_translations_hotelId_locale_key`(`hotelId`, `locale`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hotel_images` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `hotelId` INTEGER UNSIGNED NOT NULL,
    `storageKey` VARCHAR(500) NOT NULL,
    `url` VARCHAR(1000) NOT NULL,
    `altText` VARCHAR(255) NULL,
    `sortOrder` SMALLINT NOT NULL DEFAULT 0,
    `isCover` BOOLEAN NOT NULL DEFAULT false,
    `uploadedById` INTEGER UNSIGNED NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `hotel_images_hotelId_idx`(`hotelId`),
    INDEX `hotel_images_hotelId_isCover_idx`(`hotelId`, `isCover`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `hotel_payment_accounts` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `hotelId` INTEGER UNSIGNED NOT NULL,
    `provider` ENUM('TELEBIRR', 'CBE_BIRR', 'BANK_TRANSFER', 'CASH') NOT NULL,
    `accountName` VARCHAR(255) NOT NULL,
    `accountNumber` VARCHAR(100) NOT NULL,
    `bankName` VARCHAR(100) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `hotel_payment_accounts_hotelId_idx`(`hotelId`),
    INDEX `hotel_payment_accounts_hotelId_isActive_idx`(`hotelId`, `isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rooms` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `uuid` CHAR(36) NOT NULL,
    `hotelId` INTEGER UNSIGNED NOT NULL,
    `roomNumber` VARCHAR(20) NULL,
    `roomType` ENUM('SINGLE', 'DOUBLE', 'TWIN', 'TRIPLE', 'SUITE', 'DORMITORY') NOT NULL,
    `floor` SMALLINT NULL,
    `maxOccupancy` TINYINT NOT NULL DEFAULT 2,
    `basePricePerNight` DECIMAL(12, 2) NOT NULL,
    `allowBedBooking` BOOLEAN NOT NULL DEFAULT false,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `amenitiesJson` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `rooms_uuid_key`(`uuid`),
    INDEX `rooms_hotelId_idx`(`hotelId`),
    INDEX `rooms_hotelId_isActive_idx`(`hotelId`, `isActive`),
    INDEX `rooms_deletedAt_idx`(`deletedAt`),
    UNIQUE INDEX `rooms_id_hotelId_key`(`id`, `hotelId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `room_translations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `roomId` INTEGER UNSIGNED NOT NULL,
    `locale` ENUM('en', 'am', 'or') NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `description` TEXT NULL,

    INDEX `room_translations_roomId_idx`(`roomId`),
    UNIQUE INDEX `room_translations_roomId_locale_key`(`roomId`, `locale`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `beds` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `roomId` INTEGER UNSIGNED NOT NULL,
    `label` VARCHAR(50) NOT NULL,
    `bedType` ENUM('SINGLE', 'DOUBLE', 'BUNK_TOP', 'BUNK_BOTTOM', 'SOFA_BED') NOT NULL,
    `pricePerNight` DECIMAL(10, 2) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `beds_roomId_idx`(`roomId`),
    UNIQUE INDEX `beds_id_roomId_key`(`id`, `roomId`),
    UNIQUE INDEX `beds_roomId_label_key`(`roomId`, `label`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `room_images` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `roomId` INTEGER UNSIGNED NOT NULL,
    `storageKey` VARCHAR(500) NOT NULL,
    `url` VARCHAR(1000) NOT NULL,
    `altText` VARCHAR(255) NULL,
    `sortOrder` SMALLINT NOT NULL DEFAULT 0,
    `isCover` BOOLEAN NOT NULL DEFAULT false,
    `uploadedById` INTEGER UNSIGNED NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `room_images_roomId_idx`(`roomId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_blocks` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `hotelId` INTEGER UNSIGNED NOT NULL,
    `roomId` INTEGER UNSIGNED NOT NULL,
    `startDate` DATE NOT NULL,
    `endDate` DATE NOT NULL,
    `reason` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `maintenance_blocks_roomId_startDate_endDate_idx`(`roomId`, `startDate`, `endDate`),
    INDEX `maintenance_blocks_hotelId_idx`(`hotelId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reservations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `uuid` CHAR(36) NOT NULL,
    `hotelId` INTEGER UNSIGNED NOT NULL,
    `userId` INTEGER UNSIGNED NULL,
    `bookingRef` VARCHAR(20) NOT NULL,
    `bookingType` ENUM('ONLINE', 'WALK_IN', 'PHONE') NOT NULL,
    `checkInDate` DATE NOT NULL,
    `checkOutDate` DATE NOT NULL,
    `nights` TINYINT NOT NULL,
    `adultCount` TINYINT NOT NULL DEFAULT 1,
    `childCount` TINYINT NOT NULL DEFAULT 0,
    `status` ENUM('PENDING_PAYMENT', 'PENDING_VERIFICATION', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'CHECKED_IN', 'CHECKED_OUT', 'NO_SHOW') NOT NULL DEFAULT 'PENDING_PAYMENT',
    `accommodationSubtotal` DECIMAL(14, 2) NOT NULL,
    `platformFeeAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `totalAmount` DECIMAL(14, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'ETB',
    `specialRequests` TEXT NULL,
    `expiresAt` DATETIME(3) NULL,
    `paymentSubmittedAt` DATETIME(3) NULL,
    `paymentVerifiedAt` DATETIME(3) NULL,
    `confirmedAt` DATETIME(3) NULL,
    `rejectedAt` DATETIME(3) NULL,
    `rejectionReason` VARCHAR(500) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `cancellationReason` VARCHAR(500) NULL,
    `checkedInAt` DATETIME(3) NULL,
    `checkedInById` INTEGER UNSIGNED NULL,
    `checkedOutAt` DATETIME(3) NULL,
    `checkedOutById` INTEGER UNSIGNED NULL,
    `createdById` INTEGER UNSIGNED NULL,
    `confirmedById` INTEGER UNSIGNED NULL,
    `rejectedById` INTEGER UNSIGNED NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reservations_uuid_key`(`uuid`),
    UNIQUE INDEX `reservations_bookingRef_key`(`bookingRef`),
    INDEX `reservations_hotelId_idx`(`hotelId`),
    INDEX `reservations_userId_idx`(`userId`),
    INDEX `reservations_bookingRef_idx`(`bookingRef`),
    INDEX `reservations_status_idx`(`status`),
    INDEX `reservations_status_expiresAt_idx`(`status`, `expiresAt`),
    INDEX `reservations_checkInDate_checkOutDate_idx`(`checkInDate`, `checkOutDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reservation_guests` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `reservationId` INTEGER UNSIGNED NOT NULL,
    `firstName` VARCHAR(100) NOT NULL,
    `lastName` VARCHAR(100) NOT NULL,
    `email` VARCHAR(191) NULL,
    `phone` VARCHAR(32) NULL,
    `idType` ENUM('PASSPORT', 'NATIONAL_ID', 'DRIVING_LICENCE') NULL,
    `idNumber` VARCHAR(100) NULL,
    `isPrimary` BOOLEAN NOT NULL DEFAULT false,

    INDEX `reservation_guests_reservationId_idx`(`reservationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reservation_allocations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `reservationId` INTEGER UNSIGNED NOT NULL,
    `allocationMode` ENUM('ENTIRE_ROOM', 'BED') NOT NULL,
    `roomId` INTEGER UNSIGNED NOT NULL,
    `bedId` INTEGER UNSIGNED NULL,
    `checkInDate` DATE NOT NULL,
    `checkOutDate` DATE NOT NULL,
    `nights` TINYINT NOT NULL,
    `unitPrice` DECIMAL(12, 2) NOT NULL,
    `lineTotal` DECIMAL(14, 2) NOT NULL,

    INDEX `reservation_allocations_roomId_checkInDate_checkOutDate_idx`(`roomId`, `checkInDate`, `checkOutDate`),
    INDEX `reservation_allocations_bedId_checkInDate_checkOutDate_idx`(`bedId`, `checkInDate`, `checkOutDate`),
    INDEX `reservation_allocations_reservationId_idx`(`reservationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `uuid` CHAR(36) NOT NULL,
    `reservationId` INTEGER UNSIGNED NOT NULL,
    `paymentAccountId` INTEGER UNSIGNED NULL,
    `snapshotProvider` ENUM('TELEBIRR', 'CBE_BIRR', 'BANK_TRANSFER', 'CASH') NULL,
    `snapshotAccountName` VARCHAR(255) NULL,
    `snapshotAccountNumber` VARCHAR(100) NULL,
    `snapshotBankName` VARCHAR(100) NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'ETB',
    `method` ENUM('TELEBIRR', 'CBE_BIRR', 'BANK_TRANSFER', 'CASH', 'OTHER') NOT NULL,
    `status` ENUM('PENDING', 'SUBMITTED', 'VERIFIED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `referenceNumber` VARCHAR(255) NULL,
    `receiptImageKey` VARCHAR(500) NULL,
    `verifiedById` INTEGER UNSIGNED NULL,
    `verifiedAt` DATETIME(3) NULL,
    `rejectionReason` VARCHAR(500) NULL,
    `paidAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payments_uuid_key`(`uuid`),
    INDEX `payments_reservationId_idx`(`reservationId`),
    INDEX `payments_status_idx`(`status`),
    INDEX `payments_uuid_idx`(`uuid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_attempts` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `paymentId` INTEGER UNSIGNED NOT NULL,
    `attemptNumber` TINYINT NOT NULL DEFAULT 1,
    `referenceNumber` VARCHAR(255) NULL,
    `receiptImageKey` VARCHAR(500) NULL,
    `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `result` ENUM('PENDING', 'ACCEPTED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `notes` TEXT NULL,

    INDEX `payment_attempts_paymentId_idx`(`paymentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `platform_fee_records` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `reservationId` INTEGER UNSIGNED NOT NULL,
    `hotelId` INTEGER UNSIGNED NOT NULL,
    `feeAmount` DECIMAL(14, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'ETB',
    `status` ENUM('PENDING', 'PAID', 'WAIVED') NOT NULL DEFAULT 'PENDING',
    `settlementRef` VARCHAR(255) NULL,
    `settledAt` DATETIME(3) NULL,
    `settledById` INTEGER UNSIGNED NULL,
    `notes` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `platform_fee_records_reservationId_key`(`reservationId`),
    INDEX `platform_fee_records_hotelId_idx`(`hotelId`),
    INDEX `platform_fee_records_status_idx`(`status`),
    INDEX `platform_fee_records_hotelId_status_idx`(`hotelId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `userId` INTEGER UNSIGNED NULL,
    `reservationId` INTEGER UNSIGNED NULL,
    `type` VARCHAR(100) NOT NULL,
    `channel` ENUM('EMAIL', 'SMS', 'IN_APP') NOT NULL,
    `recipient` VARCHAR(255) NOT NULL,
    `subject` VARCHAR(255) NULL,
    `body` TEXT NOT NULL,
    `status` ENUM('PENDING', 'SENT', 'DELIVERED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `sentAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_userId_idx`(`userId`),
    INDEX `notifications_reservationId_idx`(`reservationId`),
    INDEX `notifications_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `userId` INTEGER UNSIGNED NULL,
    `action` VARCHAR(100) NOT NULL,
    `entityType` VARCHAR(100) NOT NULL,
    `entityId` INTEGER UNSIGNED NOT NULL,
    `oldValues` JSON NULL,
    `newValues` JSON NULL,
    `ipAddress` VARCHAR(45) NULL,
    `userAgent` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_entityType_entityId_idx`(`entityType`, `entityId`),
    INDEX `audit_logs_userId_idx`(`userId`),
    INDEX `audit_logs_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `hotel_users` ADD CONSTRAINT `hotel_users_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hotel_users` ADD CONSTRAINT `hotel_users_hotelId_fkey` FOREIGN KEY (`hotelId`) REFERENCES `hotels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hotel_translations` ADD CONSTRAINT `hotel_translations_hotelId_fkey` FOREIGN KEY (`hotelId`) REFERENCES `hotels`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hotel_images` ADD CONSTRAINT `hotel_images_hotelId_fkey` FOREIGN KEY (`hotelId`) REFERENCES `hotels`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hotel_images` ADD CONSTRAINT `hotel_images_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hotel_payment_accounts` ADD CONSTRAINT `hotel_payment_accounts_hotelId_fkey` FOREIGN KEY (`hotelId`) REFERENCES `hotels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rooms` ADD CONSTRAINT `rooms_hotelId_fkey` FOREIGN KEY (`hotelId`) REFERENCES `hotels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `room_translations` ADD CONSTRAINT `room_translations_roomId_fkey` FOREIGN KEY (`roomId`) REFERENCES `rooms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `beds` ADD CONSTRAINT `beds_roomId_fkey` FOREIGN KEY (`roomId`) REFERENCES `rooms`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `room_images` ADD CONSTRAINT `room_images_roomId_fkey` FOREIGN KEY (`roomId`) REFERENCES `rooms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `room_images` ADD CONSTRAINT `room_images_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_blocks` ADD CONSTRAINT `maintenance_blocks_hotelId_fkey` FOREIGN KEY (`hotelId`) REFERENCES `hotels`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_blocks` ADD CONSTRAINT `maintenance_blocks_roomId_hotelId_fkey` FOREIGN KEY (`roomId`, `hotelId`) REFERENCES `rooms`(`id`, `hotelId`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_hotelId_fkey` FOREIGN KEY (`hotelId`) REFERENCES `hotels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_confirmedById_fkey` FOREIGN KEY (`confirmedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_rejectedById_fkey` FOREIGN KEY (`rejectedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_checkedInById_fkey` FOREIGN KEY (`checkedInById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_checkedOutById_fkey` FOREIGN KEY (`checkedOutById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservation_guests` ADD CONSTRAINT `reservation_guests_reservationId_fkey` FOREIGN KEY (`reservationId`) REFERENCES `reservations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservation_allocations` ADD CONSTRAINT `reservation_allocations_reservationId_fkey` FOREIGN KEY (`reservationId`) REFERENCES `reservations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservation_allocations` ADD CONSTRAINT `reservation_allocations_roomId_fkey` FOREIGN KEY (`roomId`) REFERENCES `rooms`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reservation_allocations` ADD CONSTRAINT `reservation_allocations_bedId_roomId_fkey` FOREIGN KEY (`bedId`, `roomId`) REFERENCES `beds`(`id`, `roomId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_reservationId_fkey` FOREIGN KEY (`reservationId`) REFERENCES `reservations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_paymentAccountId_fkey` FOREIGN KEY (`paymentAccountId`) REFERENCES `hotel_payment_accounts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_verifiedById_fkey` FOREIGN KEY (`verifiedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_attempts` ADD CONSTRAINT `payment_attempts_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_fee_records` ADD CONSTRAINT `platform_fee_records_reservationId_fkey` FOREIGN KEY (`reservationId`) REFERENCES `reservations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_fee_records` ADD CONSTRAINT `platform_fee_records_hotelId_fkey` FOREIGN KEY (`hotelId`) REFERENCES `hotels`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_reservationId_fkey` FOREIGN KEY (`reservationId`) REFERENCES `reservations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
