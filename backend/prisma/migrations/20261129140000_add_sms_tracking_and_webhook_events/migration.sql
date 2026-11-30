-- AlterTable: add QUEUED to NotificationStatus and SMSHub tracking columns to notifications
ALTER TABLE `notifications`
  MODIFY COLUMN `status` ENUM('PENDING', 'QUEUED', 'SENT', 'DELIVERED', 'FAILED') NOT NULL DEFAULT 'PENDING',
  ADD COLUMN `providerRequestId` VARCHAR(191) NULL AFTER `providerMessageId`,
  ADD COLUMN `providerStatus` VARCHAR(64) NULL AFTER `providerRequestId`,
  ADD COLUMN `deliveredAt` DATETIME(3) NULL AFTER `sentAt`;

-- CreateIndex
CREATE INDEX `notifications_providerMessageId_idx` ON `notifications`(`providerMessageId`);

-- CreateTable: idempotent webhook event log
CREATE TABLE `sms_webhook_events` (
  `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
  `provider` VARCHAR(64) NOT NULL,
  `eventId` VARCHAR(191) NOT NULL,
  `eventType` VARCHAR(100) NOT NULL,
  `messageId` VARCHAR(191) NULL,
  `payload` JSON NULL,
  `processedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `sms_webhook_events_eventId_key`(`eventId`),
  INDEX `sms_webhook_events_messageId_idx`(`messageId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
