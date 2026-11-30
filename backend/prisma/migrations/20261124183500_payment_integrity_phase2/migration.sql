-- DropForeignKey
ALTER TABLE `payments` DROP FOREIGN KEY `payments_paymentAccountId_fkey`;

-- DropIndex
DROP INDEX `payments_paymentAccountId_fkey` ON `payments`;

-- CreateTable
CREATE TABLE `payment_decision_events` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `paymentId` INTEGER UNSIGNED NOT NULL,
    `actorUserId` INTEGER UNSIGNED NOT NULL,
    `decision` ENUM('VERIFIED', 'REJECTED') NOT NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payment_decision_events_paymentId_key`(`paymentId`),
    INDEX `payment_decision_events_actorUserId_idx`(`actorUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `payments_paymentAccountId_referenceNumber_key` ON `payments`(`paymentAccountId`, `referenceNumber`);

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_paymentAccountId_fkey` FOREIGN KEY (`paymentAccountId`) REFERENCES `hotel_payment_accounts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_decision_events` ADD CONSTRAINT `payment_decision_events_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_decision_events` ADD CONSTRAINT `payment_decision_events_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
