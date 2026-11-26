import { Response } from 'express';

export interface StandardApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: unknown;
  timestamp: string;
}

export class ApiResponse {
  static success<T>(
    res: Response,
    data?: T,
    message = 'Operation successful',
    statusCode = 200
  ): Response<StandardApiResponse<T>> {
    const payload: StandardApiResponse<T> = {
      success: true,
      message,
      data,
      timestamp: new Date().toISOString(),
    };
    return res.status(statusCode).json(payload);
  }

  static error(
    res: Response,
    message = 'An error occurred',
    statusCode = 500,
    errors?: unknown
  ): Response<StandardApiResponse> {
    const payload: StandardApiResponse = {
      success: false,
      message,
      errors,
      timestamp: new Date().toISOString(),
    };
    return res.status(statusCode).json(payload);
  }
}
