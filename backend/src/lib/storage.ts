import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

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

  async upload(
    file: Express.Multer.File,
    folder: string
  ): Promise<UploadedFileMeta> {
    const targetFolder = path.join(this.baseDir, folder);
    if (!fs.existsSync(targetFolder)) {
      fs.mkdirSync(targetFolder, { recursive: true });
    }

    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `${crypto.randomUUID()}${ext}`;
    const filePath = path.join(targetFolder, uniqueName);

    await fs.promises.writeFile(filePath, file.buffer);

    const storageKey = `${folder}/${uniqueName}`.replace(/\\/g, '/');
    const url = `/uploads/${storageKey}`;

    return {
      storageKey,
      url,
      fileName: file.originalname,
      size: file.size,
      mimeType: file.mimetype,
    };
  }

  async delete(storageKey: string): Promise<void> {
    const filePath = path.join(this.baseDir, storageKey);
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
