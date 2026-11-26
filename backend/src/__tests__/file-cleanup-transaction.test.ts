import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HotelService } from '../services/hotel.service';
import { InventoryService } from '../services/inventory.service';
import { prisma } from '../lib/prisma';
import { storageProvider } from '../lib/storage';
import {
  isStorageKeyReferenced,
  safeDeleteUnreferencedFile,
  deleteOrphanedFile,
} from '../utils/file-cleanup.util';

function createMockFile(options: {
  buffer?: Buffer;
  mimetype?: string;
  originalname?: string;
  size?: number;
}): Express.Multer.File {
  const defaultJpegBuffer = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]),
    Buffer.alloc(100, 0xaa),
  ]);

  const buffer = options.buffer || defaultJpegBuffer;
  return {
    fieldname: 'image',
    originalname: options.originalname || 'test.jpg',
    encoding: '7bit',
    mimetype: options.mimetype || 'image/jpeg',
    buffer,
    size: options.size !== undefined ? options.size : buffer.length,
    destination: '',
    filename: '',
    path: '',
    stream: null as any,
  };
}

describe('Phase 3 — File Cleanup and Transaction Safety (F-03)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Reference Checking and Safe File Deletion Utility', () => {
    it('should correctly detect when a storageKey is still referenced in DB', async () => {
      vi.spyOn(prisma.hotelImage, 'count').mockResolvedValueOnce(1);
      vi.spyOn(prisma.roomImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(0);

      const isRef = await isStorageKeyReferenced('hotels/1/shared.jpg');
      expect(isRef).toBe(true);
    });

    it('should correctly detect when a storageKey is not referenced in DB', async () => {
      vi.spyOn(prisma.hotelImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.roomImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(0);

      const isRef = await isStorageKeyReferenced('hotels/1/orphan.jpg');
      expect(isRef).toBe(false);
    });

    it('should preserve files that are still referenced and not call storage delete', async () => {
      vi.spyOn(prisma.hotelImage, 'count').mockResolvedValueOnce(1);
      vi.spyOn(prisma.roomImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(0);

      const deleteSpy = vi.spyOn(storageProvider, 'delete');

      const deleted = await safeDeleteUnreferencedFile('hotels/1/shared.jpg');
      expect(deleted).toBe(false);
      expect(deleteSpy).not.toHaveBeenCalled();
    });

    it('should safely delete unreferenced file when no DB records reference it', async () => {
      vi.spyOn(prisma.hotelImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.roomImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(0);

      const deleteSpy = vi.spyOn(storageProvider, 'delete').mockResolvedValueOnce();

      const deleted = await safeDeleteUnreferencedFile('hotels/1/unreferenced.jpg');
      expect(deleted).toBe(true);
      expect(deleteSpy).toHaveBeenCalledWith('hotels/1/unreferenced.jpg');
    });

    it('should handle disk deletion failure gracefully without throwing', async () => {
      vi.spyOn(prisma.hotelImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.roomImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(0);

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(storageProvider, 'delete').mockRejectedValueOnce(new Error('Disk I/O error'));

      const result = await safeDeleteUnreferencedFile('hotels/1/err.jpg');
      expect(result).toBe(false);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[Cleanup Warning]'),
        expect.stringContaining('Disk I/O error')
      );
    });

    it('should delete orphaned files without throwing even if storage delete errors', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(storageProvider, 'delete').mockRejectedValueOnce(new Error('File locked'));

      await expect(deleteOrphanedFile('hotels/1/orphan.jpg')).resolves.not.toThrow();
      expect(warnSpy).toHaveBeenCalled();
    });
  });

  describe('2. Hotel Image Upload Transaction Cleanup', () => {
    it('should clean up the newly uploaded file if database insert fails', async () => {
      const file = createMockFile({});
      const uploadedKey = 'hotels/1/new_upload.jpg';

      vi.spyOn(storageProvider, 'upload').mockResolvedValueOnce({
        storageKey: uploadedKey,
        url: `/uploads/${uploadedKey}`,
        fileName: file.originalname,
        size: file.size,
        mimeType: file.mimetype,
      });

      // Simulate DB crash during transaction
      vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('DB Connection Timeout'));
      const deleteSpy = vi.spyOn(storageProvider, 'delete').mockResolvedValueOnce();

      await expect(HotelService.addHotelImage(1, file, 'Lobby', false, 1)).rejects.toThrow(
        'DB Connection Timeout'
      );

      // Verify the newly uploaded file was deleted
      expect(deleteSpy).toHaveBeenCalledWith(uploadedKey);
    });

    it('should keep the uploaded file when database transaction succeeds', async () => {
      const file = createMockFile({});
      const uploadedKey = 'hotels/1/success_upload.jpg';

      vi.spyOn(storageProvider, 'upload').mockResolvedValueOnce({
        storageKey: uploadedKey,
        url: `/uploads/${uploadedKey}`,
        fileName: file.originalname,
        size: file.size,
        mimeType: file.mimetype,
      });

      vi.spyOn(prisma, '$transaction').mockResolvedValueOnce({
        id: 1,
        hotelId: 1,
        storageKey: uploadedKey,
        url: `/uploads/${uploadedKey}`,
      });

      const deleteSpy = vi.spyOn(storageProvider, 'delete');

      const result = await HotelService.addHotelImage(1, file, 'Lobby', false, 1);
      expect(result).toBeDefined();
      expect(deleteSpy).not.toHaveBeenCalled();
    });
  });

  describe('3. Hotel Image Replacement Workflow', () => {
    it('should preserve old image on disk if DB replacement fails, deleting only the new file', async () => {
      const oldStorageKey = 'hotels/1/original_image.jpg';
      const newStorageKey = 'hotels/1/new_replacement.jpg';

      vi.spyOn(prisma.hotelImage, 'findFirst').mockResolvedValueOnce({
        id: 50,
        hotelId: 1,
        storageKey: oldStorageKey,
        isCover: true,
      } as any);

      const file = createMockFile({});
      vi.spyOn(storageProvider, 'upload').mockResolvedValueOnce({
        storageKey: newStorageKey,
        url: `/uploads/${newStorageKey}`,
        fileName: file.originalname,
        size: file.size,
        mimeType: file.mimetype,
      });

      // Simulate DB update failure
      vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('Deadlock detected'));
      const deleteSpy = vi.spyOn(storageProvider, 'delete').mockResolvedValueOnce();

      await expect(
        HotelService.replaceHotelImage(1, 50, file, 'Updated Alt Text', false)
      ).rejects.toThrow('Deadlock detected');

      // Verify ONLY the newly uploaded file was deleted, NOT the old one
      expect(deleteSpy).toHaveBeenCalledWith(newStorageKey);
      expect(deleteSpy).not.toHaveBeenCalledWith(oldStorageKey);
    });

    it('should delete old image only after successful DB update during replacement', async () => {
      const oldStorageKey = 'hotels/1/old_cover.jpg';
      const newStorageKey = 'hotels/1/new_cover.jpg';

      vi.spyOn(prisma.hotelImage, 'findFirst').mockResolvedValueOnce({
        id: 50,
        hotelId: 1,
        storageKey: oldStorageKey,
        isCover: true,
      } as any);

      const file = createMockFile({});
      vi.spyOn(storageProvider, 'upload').mockResolvedValueOnce({
        storageKey: newStorageKey,
        url: `/uploads/${newStorageKey}`,
        fileName: file.originalname,
        size: file.size,
        mimeType: file.mimetype,
      });

      vi.spyOn(prisma, '$transaction').mockResolvedValueOnce({
        id: 50,
        hotelId: 1,
        storageKey: newStorageKey,
      });

      // Old file is unreferenced elsewhere
      vi.spyOn(prisma.hotelImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.roomImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(0);

      const deleteSpy = vi.spyOn(storageProvider, 'delete').mockResolvedValueOnce();

      const result = await HotelService.replaceHotelImage(1, 50, file, 'New Cover', true);
      expect(result).toBeDefined();

      // Verify old file was deleted from storage
      expect(deleteSpy).toHaveBeenCalledWith(oldStorageKey);
      expect(deleteSpy).not.toHaveBeenCalledWith(newStorageKey);
    });

    it('should complete replacement successfully even if old file deletion logs a warning', async () => {
      const oldStorageKey = 'hotels/1/missing_old.jpg';
      const newStorageKey = 'hotels/1/new_valid.jpg';

      vi.spyOn(prisma.hotelImage, 'findFirst').mockResolvedValueOnce({
        id: 50,
        hotelId: 1,
        storageKey: oldStorageKey,
      } as any);

      const file = createMockFile({});
      vi.spyOn(storageProvider, 'upload').mockResolvedValueOnce({
        storageKey: newStorageKey,
        url: `/uploads/${newStorageKey}`,
        fileName: file.originalname,
        size: file.size,
        mimeType: file.mimetype,
      });

      vi.spyOn(prisma, '$transaction').mockResolvedValueOnce({
        id: 50,
        hotelId: 1,
        storageKey: newStorageKey,
      });

      vi.spyOn(prisma.hotelImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.roomImage, 'count').mockResolvedValueOnce(0);
      vi.spyOn(prisma.payment, 'count').mockResolvedValueOnce(0);

      // Simulate storage error deleting old file
      vi.spyOn(storageProvider, 'delete').mockRejectedValueOnce(new Error('ENOENT: file missing'));
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const result = await HotelService.replaceHotelImage(1, 50, file, 'New', false);
      expect(result).toBeDefined();
      expect(warnSpy).toHaveBeenCalled();
    });

    it('should enforce tenant isolation and reject replacement of another hotels image', async () => {
      // Hotel 2 trying to replace Hotel 1's image
      vi.spyOn(prisma.hotelImage, 'findFirst').mockResolvedValueOnce(null);

      const file = createMockFile({});
      await expect(
        HotelService.replaceHotelImage(2, 50, file, 'Hacked Image', false)
      ).rejects.toThrow('Image not found or does not belong to this hotel');
    });

    it('should enforce tenant isolation and reject deletion of another hotels image', async () => {
      vi.spyOn(prisma.hotelImage, 'findFirst').mockResolvedValueOnce(null);

      await expect(HotelService.deleteHotelImage(2, 50)).rejects.toThrow(
        'Image not found or does not belong to this hotel'
      );
    });
  });

  describe('4. Room Image Upload & Replacement Workflow', () => {
    it('should clean up the newly uploaded room image if database insert fails', async () => {
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 10,
        hotelId: 1,
      } as any);

      const file = createMockFile({});
      const uploadedKey = 'rooms/10/failed_upload.jpg';

      vi.spyOn(storageProvider, 'upload').mockResolvedValueOnce({
        storageKey: uploadedKey,
        url: `/uploads/${uploadedKey}`,
        fileName: file.originalname,
        size: file.size,
        mimeType: file.mimetype,
      });

      vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('DB Constraint Violation'));
      const deleteSpy = vi.spyOn(storageProvider, 'delete').mockResolvedValueOnce();

      await expect(InventoryService.addRoomImage(1, 10, file, 'Room Pic', false, 1)).rejects.toThrow(
        'DB Constraint Violation'
      );

      expect(deleteSpy).toHaveBeenCalledWith(uploadedKey);
    });

    it('should preserve old room image if DB replacement fails and delete only the new file', async () => {
      const oldKey = 'rooms/10/old_room.jpg';
      const newKey = 'rooms/10/new_room.jpg';

      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 10,
        hotelId: 1,
      } as any);

      vi.spyOn(prisma.roomImage, 'findFirst').mockResolvedValueOnce({
        id: 70,
        roomId: 10,
        storageKey: oldKey,
      } as any);

      const file = createMockFile({});
      vi.spyOn(storageProvider, 'upload').mockResolvedValueOnce({
        storageKey: newKey,
        url: `/uploads/${newKey}`,
        fileName: file.originalname,
        size: file.size,
        mimeType: file.mimetype,
      });

      vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('Prisma write failed'));
      const deleteSpy = vi.spyOn(storageProvider, 'delete').mockResolvedValueOnce();

      await expect(
        InventoryService.replaceRoomImage(1, 10, 70, file, 'Updated Room', false)
      ).rejects.toThrow('Prisma write failed');

      expect(deleteSpy).toHaveBeenCalledWith(newKey);
      expect(deleteSpy).not.toHaveBeenCalledWith(oldKey);
    });

    it('should enforce tenant isolation and reject room image deletion across hotels', async () => {
      // Room does not belong to hotel 2
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce(null);

      await expect(InventoryService.deleteRoomImage(2, 10, 70)).rejects.toThrow(
        'Room not found or does not belong to this hotel'
      );
    });
  });
});
