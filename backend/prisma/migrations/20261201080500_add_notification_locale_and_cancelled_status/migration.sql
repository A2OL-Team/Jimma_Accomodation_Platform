-- AlterTable: add independent notificationLocale defaulting to English ('en')
ALTER TABLE `users`
  ADD COLUMN `notificationLocale` ENUM('en', 'am', 'or') NOT NULL DEFAULT 'en' AFTER `locale`;

-- AlterTable: add CANCELLED status to notifications for opt-out/consent withdrawal protection
ALTER TABLE `notifications`
  MODIFY COLUMN `status` ENUM('PENDING', 'QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'PENDING';
