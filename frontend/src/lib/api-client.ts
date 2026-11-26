import type { ApiErrorResponse, ApiSuccessResponse, ApiValidationIssue } from '@/types/api';

export class ApiClientError extends Error {
  status: number;
  errors?: ApiValidationIssue[];
  isNetworkError: boolean;

  constructor(
    message: string,
    status: number,
    errors?: ApiValidationIssue[],
    isNetworkError = false
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.errors = errors;
    this.isNetworkError = isNetworkError;
  }
}

export type QueryParamValue = string | number | boolean | null | undefined;

export interface RequestOptions extends Omit<RequestInit, 'body' | 'method'> {
  params?: Record<string, QueryParamValue>;
  skipAuthRefresh?: boolean;
}

const API_BASE = '/api';
const NON_REFRESHABLE_PATHS = new Set(['/auth/refresh', '/auth/login', '/auth/register', '/auth/logout']);

let activeRefreshPromise: Promise<boolean> | null = null;
const sessionExpiredListeners = new Set<() => void>();

export function onSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired(): void {
  for (const listener of sessionExpiredListeners) {
    listener();
  }
}

function buildUrl(path: string, params?: Record<string, QueryParamValue>): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = `${API_BASE}${normalizedPath}`;
  if (!params) return base;

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `${base}?${qs}` : base;
}

async function parseJsonSafely(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function runSingleFlightRefresh(): Promise<boolean> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        notifySessionExpired();
        return false;
      }
      return true;
    } catch {
      notifySessionExpired();
      return false;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

async function executeRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  options: RequestOptions = {},
  hasRetried = false
): Promise<T> {
  const { params, skipAuthRefresh = false, headers: customHeaders, ...restInit } = options;
  const url = buildUrl(path, params);
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const headers = new Headers(customHeaders);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (body !== undefined && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...restInit,
      method,
      credentials: 'include',
      headers,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network request failed';
    throw new ApiClientError(message, 0, undefined, true);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  // Handle 401 with single-flight refresh; never refresh on 403 or auth endpoints
  if (
    response.status === 401 &&
    !hasRetried &&
    !skipAuthRefresh &&
    !NON_REFRESHABLE_PATHS.has(normalizedPath)
  ) {
    const refreshed = await runSingleFlightRefresh();
    if (refreshed) {
      return executeRequest<T>(method, path, body, options, true);
    }
  }

  const payload = await parseJsonSafely(response);

  if (!response.ok) {
    const errPayload = payload as Partial<ApiErrorResponse> | null;
    const message =
      errPayload?.message || `Request failed with status ${response.status}`;
    throw new ApiClientError(message, response.status, errPayload?.errors);
  }

  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as ApiSuccessResponse<T>).data;
  }

  return payload as T;
}

async function executeBlobRequest(
  path: string,
  options: RequestOptions = {},
  hasRetried = false
): Promise<Blob> {
  const { params, skipAuthRefresh = false, headers: customHeaders, ...restInit } = options;
  const url = buildUrl(path, params);
  const headers = new Headers(customHeaders);

  let response: Response;
  try {
    response = await fetch(url, {
      ...restInit,
      method: 'GET',
      credentials: 'include',
      headers,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network request failed';
    throw new ApiClientError(message, 0, undefined, true);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (
    response.status === 401 &&
    !hasRetried &&
    !skipAuthRefresh &&
    !NON_REFRESHABLE_PATHS.has(normalizedPath)
  ) {
    const refreshed = await runSingleFlightRefresh();
    if (refreshed) {
      return executeBlobRequest(path, options, true);
    }
  }

  if (!response.ok) {
    const payload = await parseJsonSafely(response);
    const errPayload = payload as Partial<ApiErrorResponse> | null;
    const message =
      errPayload?.message || `Request failed with status ${response.status}`;
    throw new ApiClientError(message, response.status, errPayload?.errors);
  }

  return response.blob();
}

export const apiClient = {
  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return executeRequest<T>('GET', path, undefined, options);
  },
  getBlob(path: string, options?: RequestOptions): Promise<Blob> {
    return executeBlobRequest(path, options);
  },
  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return executeRequest<T>('POST', path, body, options);
  },
  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return executeRequest<T>('PUT', path, body, options);
  },
  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return executeRequest<T>('PATCH', path, body, options);
  },
  delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return executeRequest<T>('DELETE', path, undefined, options);
  },
};
