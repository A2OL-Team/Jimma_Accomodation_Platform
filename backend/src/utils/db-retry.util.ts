import { Prisma } from '@prisma/client';

/**
 * Checks whether an error is a recognized transient database error
 * (deadlock, lock wait timeout, or Prisma transaction write conflict).
 * Explicitly excludes unique constraint violations (P2002), validation errors, and auth errors.
 */
export function isTransientDbError(error: unknown): boolean {
  if (!error) return false;

  // Prisma Client Known Request Errors
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // P2034: Transaction failed due to a write conflict or a deadlock.
    if (error.code === 'P2034') {
      return true;
    }
    // P2002: Unique constraint failed - NEVER retry
    if (error.code === 'P2002') {
      return false;
    }
  }

  const err = error as Record<string, any>;

  // Check MySQL numeric error codes: 1213 (ER_LOCK_DEADLOCK), 1205 (ER_LOCK_WAIT_TIMEOUT)
  if (err.code === 1213 || err.code === '1213' || err.errno === 1213) return true;
  if (err.code === 1205 || err.code === '1205' || err.errno === 1205) return true;

  // Check Prisma error meta
  if (err.meta) {
    const metaCode = err.meta.code;
    if (metaCode === 1213 || metaCode === '1213' || metaCode === 1205 || metaCode === '1205') {
      return true;
    }
  }

  // Check error message strings for standard MySQL deadlock/lock wait messages
  const message = typeof err.message === 'string' ? err.message : '';
  if (
    message.includes('1213') ||
    message.includes('Deadlock found when trying to get lock') ||
    message.includes('1205') ||
    message.includes('Lock wait timeout exceeded')
  ) {
    return true;
  }

  return false;
}

/**
 * Executes a database operation with bounded retry on transient errors.
 * Never retries non-transient errors (such as P2002 unique constraint violations).
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  maxAttempts: number = 3,
  baseDelayMs: number = 50
): Promise<T> {
  let attempt = 0;
  while (true) {
    attempt++;
    try {
      return await operation();
    } catch (error) {
      if (attempt >= maxAttempts || !isTransientDbError(error)) {
        throw error;
      }
      // Exponential backoff with jitter
      const jitter = Math.random() * baseDelayMs;
      const delay = Math.pow(2, attempt - 1) * baseDelayMs + jitter;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
