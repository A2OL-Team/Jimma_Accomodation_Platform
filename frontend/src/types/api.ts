export interface ApiValidationIssue {
  field: string;
  message: string;
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  message?: string;
  data: T;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  errors?: ApiValidationIssue[];
  timestamp: string;
}

export interface PaginatedResult {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
