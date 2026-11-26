import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient, ApiClientError, onSessionExpired } from '@/lib/api-client';

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('apiClient', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('performs GET request with query parameters and credentials: include', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({ success: true, data: [{ id: 1 }], timestamp: '2026-11-25T00:00:00Z' })
    );

    const data = await apiClient.get<Array<{ id: number }>>('/hotels', {
      params: { city: 'Jimma', page: 1, unused: undefined },
    });

    expect(data).toEqual([{ id: 1 }]);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/hotels?city=Jimma&page=1',
      expect.objectContaining({
        method: 'GET',
        credentials: 'include',
      })
    );
  });

  it('performs POST JSON request', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({ success: true, data: { id: 42 }, timestamp: '2026-11-25T00:00:00Z' }, 201)
    );

    const result = await apiClient.post<{ id: number }>('/reservations', { hotelId: 10 });
    expect(result).toEqual({ id: 42 });

    const [, init] = fetchMock.mock.calls[0];
    const headers = init?.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify({ hotelId: 10 }));
  });

  it('supports multipart/form-data without setting Content-Type header manually', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({ success: true, data: { uploaded: true }, timestamp: '2026-11-25T00:00:00Z' })
    );

    const form = new FormData();
    form.append('bookingRef', 'JIMM-1234');
    await apiClient.post('/reservations/payment-proof', form);

    const [, init] = fetchMock.mock.calls[0];
    const headers = init?.headers as Headers;
    expect(headers.has('Content-Type')).toBe(false);
    expect(init?.body).toBe(form);
  });

  it('parses ApiError responses into ApiClientError', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse(
        {
          success: false,
          message: 'Validation failed',
          errors: [{ field: 'email', message: 'Invalid email' }],
          timestamp: '2026-11-25T00:00:00Z',
        },
        400
      )
    );

    await expect(apiClient.post('/auth/login', {})).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 400,
      message: 'Validation failed',
      errors: [{ field: 'email', message: 'Invalid email' }],
      isNetworkError: false,
    });
  });

  it('handles network errors safely', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Failed to fetch'));

    await expect(apiClient.get('/health')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 0,
      isNetworkError: true,
    });
  });

  it('performs single-flight refresh on concurrent 401 responses and retries each request once', async () => {
    let meCalls = 0;
    let hotelCalls = 0;
    let refreshCalls = 0;

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/refresh') {
        refreshCalls++;
        return mockJsonResponse({ success: true, data: { accessToken: 'new' }, timestamp: '' });
      }
      if (url === '/api/auth/me') {
        meCalls++;
        if (meCalls === 1) {
          return mockJsonResponse({ success: false, message: 'Expired', timestamp: '' }, 401);
        }
        return mockJsonResponse({ success: true, data: { id: 1, role: 'GUEST' }, timestamp: '' });
      }
      if (url === '/api/hotels') {
        hotelCalls++;
        if (hotelCalls === 1) {
          return mockJsonResponse({ success: false, message: 'Expired', timestamp: '' }, 401);
        }
        return mockJsonResponse({ success: true, data: [{ id: 10 }], timestamp: '' });
      }
      return mockJsonResponse({}, 404);
    });

    const [me, hotels] = await Promise.all([
      apiClient.get('/auth/me'),
      apiClient.get('/hotels'),
    ]);

    expect(me).toEqual({ id: 1, role: 'GUEST' });
    expect(hotels).toEqual([{ id: 10 }]);
    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(2);
    expect(hotelCalls).toBe(2);
  });

  it('notifies session expiration and does not retry infinitely when refresh fails', async () => {
    const expiredSpy = vi.fn();
    const unsub = onSessionExpired(expiredSpy);

    fetchMock
      .mockResolvedValueOnce(mockJsonResponse({ success: false, message: 'Expired', timestamp: '' }, 401))
      .mockResolvedValueOnce(mockJsonResponse({ success: false, message: 'Invalid refresh', timestamp: '' }, 401));

    await expect(apiClient.get('/auth/me')).rejects.toBeInstanceOf(ApiClientError);
    expect(expiredSpy).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    unsub();
  });

  it('never refreshes on 403 Forbidden or on /auth/refresh itself', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({ success: false, message: 'Forbidden', timestamp: '' }, 403)
    );
    await expect(apiClient.get('/admin/dashboard')).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({ success: false, message: 'Revoked', timestamp: '' }, 401)
    );
    await expect(apiClient.post('/auth/refresh')).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
