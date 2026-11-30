import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { ApiResponse } from '../utils/api-response';

export class AppError extends Error {
  statusCode: number;
  errors?: unknown;

  constructor(message: string, statusCode: number = 400, errors?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Handle Zod Validation Errors
  if (err instanceof ZodError) {
    const formattedErrors = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));

    ApiResponse.error(
      res,
      'Validation failed',
      400,
      formattedErrors
    );
    return;
  }

  // Handle Multer File Upload Errors (never leak internal paths/stack traces)
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      ApiResponse.error(
        res,
        'Uploaded file exceeds the maximum allowed size limit (5 MB)',
        413
      );
      return;
    }
    ApiResponse.error(res, 'Invalid file upload request', 400);
    return;
  }

  // Handle Known Application Errors
  if (err instanceof Error) {
    const appErr = err as AppError;
    const statusCode = appErr.statusCode || 500;
    const message =
      statusCode === 500 && env.NODE_ENV === 'production'
        ? 'Internal Server Error'
        : err.message || 'An unexpected error occurred';

    // Log internal 500 errors
    if (statusCode === 500) {
      console.error('Unhandled Server Error:', err);
    }

    ApiResponse.error(
      res,
      message,
      statusCode,
      env.NODE_ENV === 'development' ? appErr.errors || appErr.stack : undefined
    );
    return;
  }

  // Handle Unknown Errors
  console.error('Unknown Non-Error Object Caught:', err);
  ApiResponse.error(res, 'Internal Server Error', 500);
};
