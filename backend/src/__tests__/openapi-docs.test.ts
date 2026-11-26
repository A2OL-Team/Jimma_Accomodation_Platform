import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../app';

describe('Stage 25 Task 6: OpenAPI / Swagger Documentation', () => {
  it('GET /api/docs/openapi.json returns valid OpenAPI 3.0.3 JSON', async () => {
    const res = await request(app).get('/api/docs/openapi.json');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.info?.title).toContain('Jimma Accommodation Reservation Platform');
    expect(res.body.paths).toBeDefined();
  });

  it('GET /api/docs/ serves interactive Swagger UI', async () => {
    const res = await request(app).get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('swagger-ui');
  });

  it('includes all registered API route groups and omits removed legacy verify stub', async () => {
    const res = await request(app).get('/api/docs/openapi.json');
    const paths = Object.keys(res.body.paths);

    const expectedPaths = [
      '/health',
      '/auth/login',
      '/auth/refresh',
      '/auth/logout',
      '/auth/register',
      '/auth/me',
      '/auth/password',
      '/hotels',
      '/hotels/{hotelId}',
      '/hotels/{hotelId}/rooms',
      '/hotels/{hotelId}/rooms/{roomId}/beds',
      '/hotels/{hotelId}/maintenance',
      '/availability',
      '/reservations',
      '/reservations/lookup',
      '/reservations/my',
      '/reservations/{bookingRef}/cancel',
      '/reservations/payment-proof',
      '/hotels/{hotelId}/payments',
      '/hotels/{hotelId}/payments/{id}/verify',
      '/hotels/{hotelId}/payments/{id}/reject',
      '/hotels/{hotelId}/users/staff',
      '/hotels/{hotelId}/commissions',
      '/admin/users',
      '/admin/commissions',
      '/admin/commissions/hotels/{hotelId}/settle',
      '/admin/dashboard',
      '/admin/reports/reservations',
      '/admin/reports/payments',
      '/admin/audit-logs',
      '/hotels/{hotelId}/dashboard',
      '/hotels/{hotelId}/reports/reservations',
      '/hotels/{hotelId}/audit-logs',
    ];

    for (const p of expectedPaths) {
      expect(paths).toContain(p);
    }

    // Legacy removed stub must NOT be documented
    expect(res.body.paths['/hotels/{hotelId}/payments/verify']).toBeUndefined();
  });

  it('defines JWT bearer and cookie security schemes and documents role restrictions', async () => {
    const res = await request(app).get('/api/docs/openapi.json');
    const schemes = res.body.components?.securitySchemes;

    expect(schemes?.bearerAuth).toMatchObject({ type: 'http', scheme: 'bearer' });
    expect(schemes?.cookieAuth).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'accessToken' });
    expect(schemes?.refreshCookieAuth).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'refreshToken' });

    const serialized = JSON.stringify(res.body);
    expect(serialized).toContain('SUPER_ADMIN');
    expect(serialized).toContain('HOTEL_MANAGER');
    expect(serialized).toContain('MANAGE_PAYMENTS');
    expect(serialized).toContain('VIEW_PAYMENTS');
    expect(serialized).toContain('UPDATE_AVAILABILITY');
    expect(serialized).toContain('RECORD_RESERVATION');
  });

  it('does not leak secrets, real tokens, or database credentials', async () => {
    const res = await request(app).get('/api/docs/openapi.json');
    const serialized = JSON.stringify(res.body);

    expect(serialized).not.toContain('supersecret_');
    expect(serialized).not.toContain('mysql://');
    expect(serialized).not.toContain('JWT_SECRET');
    expect(serialized).not.toContain('passwordHash');
  });
});
