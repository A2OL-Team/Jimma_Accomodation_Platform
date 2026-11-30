-- AlterTable
ALTER TABLE `notifications` ADD COLUMN `errorMessage` VARCHAR(500) NULL,
    ADD COLUMN `idempotencyKey` VARCHAR(191) NULL,
    ADD COLUMN `providerMessageId` VARCHAR(191) NULL,
    ADD COLUMN `readAt` DATETIME(3) NULL,
    ADD COLUMN `retryCount` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `smsConsentAt` DATETIME(3) NULL,
    ADD COLUMN `smsNotificationsEnabled` BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX `notifications_idempotencyKey_key` ON `notifications`(`idempotencyKey`);

-- CreateIndex
CREATE INDEX `notifications_userId_channel_readAt_idx` ON `notifications`(`userId`, `channel`, `readAt`);
