import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { validateFileContent } from '../utils/file-validation.util';
import { AppError } from '../middlewares/error.middleware';

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

export interface UploadedFileMeta {
  storageKey: string;
  url: string;
  fileName: string;
  size: number;
  mimeType: string;
}

export interface IStorageProvider {
  upload(
    file: Express.Multer.File,
    folder: string
  ): Promise<UploadedFileMeta>;
  delete(storageKey: string): Promise<void>;
}

/**
 * Local Disk Storage Provider for development and testing.
 * Designed to be swappable with S3/GCS in production without changing application code.
 */
export class LocalStorageProvider implements IStorageProvider {
  private baseDir: string;

  constructor(baseDir = 'uploads') {
    this.baseDir = path.resolve(process.cwd(), baseDir);
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  private resolveWithinBase(relativePath: string): string {
    const cleaned = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const resolved = path.resolve(this.baseDir, cleaned);
    if (resolved !== this.baseDir && !resolved.startsWith(this.baseDir + path.sep)) {
      throw new AppError('Invalid storage path: path traversal is not permitted', 400);
    }
    return resolved;
  }

  async upload(
    file: Express.Multer.File,
    folder: string
  ): Promise<UploadedFileMeta> {
    const targetFolder = this.resolveWithinBase(folder);
    if (!fs.existsSync(targetFolder)) {
      fs.mkdirSync(targetFolder, { recursive: true });
    }

    // Derive extension strictly from verified binary signature or allowlisted MIME (never client filename)
    let ext = '';
    let verifiedMime = file.mimetype;
    if (file.buffer && file.buffer.length >= 8) {
      const sig = validateFileContent(file, { allowPdf: true });
      if (!sig.isValid) {
        throw new AppError(sig.error || 'Invalid uploaded file content', 400);
      }
      ext = sig.detectedExtension;
      verifiedMime = sig.detectedMime;
    } else if (file.mimetype && MIME_TO_EXTENSION[file.mimetype.toLowerCase()]) {
      ext = MIME_TO_EXTENSION[file.mimetype.toLowerCase()];
    } else {
      throw new AppError('Unsupported or unverifiable file type', 400);
    }

    const uniqueName = `${crypto.randomUUID()}${ext}`;
    const filePath = this.resolveWithinBase(path.posix.join(folder.replace(/\\/g, '/'), uniqueName));

    await fs.promises.writeFile(filePath, file.buffer);

    const safeFolder = folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const storageKey = `${safeFolder}/${uniqueName}`;
    const url = `/uploads/${storageKey}`;

    return {
      storageKey,
      url,
      fileName: file.originalname,
      size: file.size,
      mimeType: verifiedMime,
    };
  }

  async delete(storageKey: string): Promise<void> {
    if (!storageKey || typeof storageKey !== 'string') return;
    let filePath: string;
    try {
      filePath = this.resolveWithinBase(storageKey);
    } catch {
      console.warn('Blocked unsafe storage delete outside base directory');
      return;
    }
    if (filePath === this.baseDir) return;
    try {
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
      }
    } catch (error) {
      console.warn(`Failed to delete file at ${filePath}:`, error);
    }
  }
}

export const storageProvider: IStorageProvider = new LocalStorageProvider();
