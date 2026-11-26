import { AppError } from '../middlewares/error.middleware';

/**
 * Parses and validates a route/query ID parameter as a strictly positive integer.
 */
export function parsePositiveIntId(
  raw: string | string[] | undefined,
  paramName = 'id'
): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !/^\d+$/.test(value)) {
    throw new AppError(`Invalid ${paramName}: must be a positive integer`, 400);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new AppError(`Invalid ${paramName}: must be a positive integer`, 400);
  }
  return parsed;
}
