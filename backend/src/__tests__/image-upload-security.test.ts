import { describe, it, expect, vi, beforeEach } from 'vitest';
import { validateFileContent } from '../utils/file-validation.util';
import { HotelService } from '../services/hotel.service';
import { InventoryService } from '../services/inventory.service';
import { prisma } from '../lib/prisma';
import { storageProvider } from '../lib/storage';

// Helper to construct mock Express.Multer.File
function createMockFile(options: {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
  size?: number;
}): Express.Multer.File {
  return {
    fieldname: 'image',
    originalname: options.originalname || 'test-image.jpg',
    encoding: '7bit',
    mimetype: options.mimetype,
    buffer: options.buffer,
    size: options.size !== undefined ? options.size : options.buffer.length,
    destination: '',
    filename: '',
    path: '',
    stream: null as any,
  };
}

describe('Phase 2 — Secure Image Upload Validation (F-02)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  // Authentic magic byte buffers
  const validJpegBuffer = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]),
    Buffer.alloc(100, 0xaa),
  ]);

  const validPngBuffer = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(100, 0xbb),
  ]);

  const validWebpBuffer = Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    Buffer.from([0x24, 0x00, 0x00, 0x00]), // size
    Buffer.from('WEBP', 'ascii'),
    Buffer.alloc(100, 0xcc),
  ]);

  const validPdfBuffer = Buffer.concat([
    Buffer.from('%PDF-1.4\n', 'ascii'),
    Buffer.alloc(100, 0xdd),
  ]);

  describe('1. File Signature Validation Unit Tests', () => {
    it('should validate an authentic JPEG file', () => {
      const file = createMockFile({
        buffer: validJpegBuffer,
        mimetype: 'image/jpeg',
        originalname: 'photo.jpg',
      });

      const result = validateFileContent(file);
      expect(result.isValid).toBe(true);
      expect(result.detectedMime).toBe('image/jpeg');
      expect(result.detectedExtension).toBe('.jpg');
    });

    it('should validate an authentic PNG file', () => {
      const file = createMockFile({
        buffer: validPngBuffer,
        mimetype: 'image/png',
        originalname: 'photo.png',
      });

      const result = validateFileContent(file);
      expect(result.isValid).toBe(true);
      expect(result.detectedMime).toBe('image/png');
      expect(result.detectedExtension).toBe('.png');
    });

    it('should validate an authentic WebP file', () => {
      const file = createMockFile({
        buffer: validWebpBuffer,
        mimetype: 'image/webp',
        originalname: 'photo.webp',
      });

      const result = validateFileContent(file);
      expect(result.isValid).toBe(true);
      expect(result.detectedMime).toBe('image/webp');
      expect(result.detectedExtension).toBe('.webp');
    });

    it('should reject a fake JPEG containing ASCII text or script code', () => {
      const fakeBuffer = Buffer.from('<?php echo "malicious code"; ?>', 'utf8');
      const file = createMockFile({
        buffer: fakeBuffer,
        mimetype: 'image/jpeg',
        originalname: 'innocent_look.jpg',
      });

      const result = validateFileContent(file);
      expect(result.isValid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject an executable file disguised with an image extension', () => {
      // Windows PE EXE (MZ header: 0x4D, 0x5A)
      const exeBuffer = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.alloc(50)]);
      const file = createMockFile({
        buffer: exeBuffer,
        mimetype: 'image/jpeg',
        originalname: 'setup.exe.jpg',
      });

      const result = validateFileContent(file);
      expect(result.isValid).toBe(false);
      expect(result.error).toContain('Executable files are strictly forbidden');
    });

    it('should reject a MIME type mismatch (claimed JPEG but actual content is PNG)', () => {
      const file = createMockFile({
        buffer: validPngBuffer, // Actual PNG
        mimetype: 'image/jpeg',  // Claimed JPEG
        originalname: 'mismatch.jpg',
      });

      const result = validateFileContent(file);
      expect(result.isValid).toBe(false);
      expect(result.error).toContain('MIME type mismatch');
    });

    it('should reject PDF files when validating hotel/room photos (only JPEG, PNG, WebP allowed)', () => {
      const file = createMockFile({
        buffer: validPdfBuffer,
        mimetype: 'application/pdf',
        originalname: 'document.pdf',
      });

      // Default validation rejects PDF for hotel/room images
      const result = validateFileContent(file, {
        allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
      });
      expect(result.isValid).toBe(false);
      expect(result.error).toContain('not permitted');
    });

    it('should permit PDF files when allowPdf is explicitly enabled for payment receipts', () => {
      const file = createMockFile({
        buffer: validPdfBuffer,
        mimetype: 'application/pdf',
        originalname: 'bank_receipt.pdf',
      });

      const result = validateFileContent(file, { allowPdf: true });
      expect(result.isValid).toBe(true);
      expect(result.detectedMime).toBe('application/pdf');
      expect(result.detectedExtension).toBe('.pdf');
    });
  });

  describe('2. Hotel & Room Image Service Upload Security', () => {
    it('should reject hotel image upload when file size exceeds 5 MB', async () => {
      const largeFile = createMockFile({
        buffer: validJpegBuffer,
        mimetype: 'image/jpeg',
        size: 5 * 1024 * 1024 + 1, // 5MB + 1 byte
      });

      await expect(
        HotelService.addHotelImage(1, largeFile, 'Cover Photo', true, 1)
      ).rejects.toThrow('File size exceeds maximum permitted limit of 5MB');
    });

    it('should reject room image upload when file size exceeds 5 MB', async () => {
      vi.spyOn(prisma.room, 'findFirst').mockResolvedValueOnce({
        id: 10,
        hotelId: 1,
      } as any);

      const largeFile = createMockFile({
        buffer: validPngBuffer,
        mimetype: 'image/png',
        size: 6 * 1024 * 1024,
      });

      await expect(
        InventoryService.addRoomImage(1, 10, largeFile, 'Room Photo', false, 1)
      ).rejects.toThrow('File size exceeds maximum permitted limit of 5MB');
    });

    it('should reject hotel image upload when actual bytes are corrupt or invalid', async () => {
      const corruptFile = createMockFile({
        buffer: Buffer.from('not an image at all'),
        mimetype: 'image/jpeg',
        originalname: 'fake.jpg',
      });

      await expect(
        HotelService.addHotelImage(1, corruptFile, 'Corrupt', false, 1)
      ).rejects.toThrow(/Invalid file type|Invalid or unrecognized/);
    });

    it('should successfully sanitize filename and upload authentic JPEG image for a hotel', async () => {
      const validFile = createMockFile({
        buffer: validJpegBuffer,
        mimetype: 'image/jpeg',
        originalname: '../../../unsafe_name.php.jpg',
      });

      let passedFileName = '';
      vi.spyOn(storageProvider, 'upload').mockImplementationOnce(async (file, folder) => {
        passedFileName = file.originalname;
        return {
          storageKey: `${folder}/random-key.jpg`,
          url: `/uploads/${folder}/random-key.jpg`,
          fileName: file.originalname,
          size: file.size,
          mimeType: file.mimetype,
        };
      });

      vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb: any) => {
        return cb({
          hotelImage: {
            updateMany: vi.fn(),
            create: vi.fn().mockResolvedValue({
              id: 99,
              hotelId: 1,
              storageKey: 'hotels/1/random-key.jpg',
              url: '/uploads/hotels/1/random-key.jpg',
              altText: 'Lobby',
              isCover: false,
            }),
          },
        });
      });

      const result = await HotelService.addHotelImage(1, validFile, 'Lobby', false, 1);
      expect(result).toBeDefined();
      // Ensure the original unsafe filename was completely sanitized
      expect(passedFileName).not.toContain('unsafe_name');
      expect(passedFileName).not.toContain('php');
      expect(passedFileName).toMatch(/^hotel_\d+_[a-f0-9-]+(\.jpg)$/);
    });
  });
});
