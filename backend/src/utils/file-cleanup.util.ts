import { prisma } from '../lib/prisma';
import { storageProvider } from '../lib/storage';

/**
 * Checks whether a given storageKey is still referenced by any record
 * across HotelImage, RoomImage, or Payment tables.
 * Includes a timeout safeguard to prevent hanging if database connections stall.
 */
export async function isStorageKeyReferenced(storageKey: string): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;

  try {
    const checkPromise = Promise.all([
      prisma.hotelImage.count({ where: { storageKey } }),
      prisma.roomImage.count({ where: { storageKey } }),
      prisma.payment.count({ where: { receiptImageKey: storageKey } }),
    ]).then(([h, r, p]) => h + r + p > 0);

    const timeoutPromise = new Promise<boolean>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Reference check query timed out')), 2000);
    });

    const result = await Promise.race([checkPromise, timeoutPromise]);
    if (timer) clearTimeout(timer);
    return result;
  } catch (error) {
    if (timer) clearTimeout(timer);
    console.warn(
      `[Cleanup Warning] Could not determine reference status for '${storageKey}':`,
      (error as Error).message
    );
    // Conservative safeguard: if reference cannot be safely determined, preserve the file
    return true;
  }
}

/**
 * Safely deletes a file from storage if it is not referenced by any database record.
 * Handles missing files and deletion errors gracefully without throwing an exception.
 */
export async function safeDeleteUnreferencedFile(
  storageKey: string | null | undefined
): Promise<boolean> {
  if (!storageKey) return false;

  try {
    const isReferenced = await isStorageKeyReferenced(storageKey);
    if (isReferenced) {
      return false; // Still referenced by another record or check unverified; preserve file
    }

    await storageProvider.delete(storageKey);
    return true;
  } catch (error) {
    console.warn(
      `[Cleanup Warning] Failed to delete unreferenced file at '${storageKey}':`,
      (error as Error).message
    );
    return false;
  }
}

/**
 * Immediately deletes a newly uploaded orphaned file (e.g. after a DB operation failure).
 * Does not check references because the file was never committed to the database.
 */
export async function deleteOrphanedFile(
  storageKey: string | null | undefined
): Promise<void> {
  if (!storageKey) return;

  try {
    await storageProvider.delete(storageKey);
  } catch (error) {
    console.warn(
      `[Cleanup Warning] Failed to delete orphaned upload at '${storageKey}':`,
      (error as Error).message
    );
  }
}
