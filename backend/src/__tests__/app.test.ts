import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../lib/prisma';

describe('Backend Foundation Test Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('GET /api/health', () => {
    it('should return 200 and healthy status when database is connected', async () => {
      // Mock successful DB connectivity
      vi.spyOn(prisma, '$queryRaw').mockResolvedValueOnce([{ 1: 1 }]);

      const response = await request(app).get('/api/health');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('success', true);
      expect(response.body.data).toMatchObject({
        status: 'healthy',
        version: '1.0.0',
        database: 'connected',
      });
      expect(response.body.data).toHaveProperty('uptime');
      expect(response.body).toHaveProperty('timestamp');
    });

    it('should return 503 and degraded status when database is disconnected', async () => {
      // Mock DB failure
      vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(
        new Error('Database connection failed')
      );

      const response = await request(app).get('/api/health');

      expect(response.status).toBe(503);
      expect(response.body).toHaveProperty('success', true);
      expect(response.body.data).toMatchObject({
        status: 'degraded',
        version: '1.0.0',
        database: 'disconnected',
      });
      // Ensure no raw SQL error or stack trace is exposed in the response
      expect(response.body.message).toContain('degraded');
      expect(JSON.stringify(response.body)).not.toContain('Database connection failed');
    });
  });

  describe('404 Not Found Middleware', () => {
    it('should return 404 with standardized error response for unknown routes', async () => {
      const response = await request(app).get('/api/non-existent-route-path');

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({
        success: false,
        message: 'Route not found: GET /api/non-existent-route-path',
      });
      expect(response.body).toHaveProperty('timestamp');
    });
  });

  describe('Centralized Error Handling', () => {
    it('should format errors using standardized ApiResponse error structure', async () => {
      // Test error handling by requesting an invalid route method or triggered error
      const response = await request(app).post('/api/health');

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('success', false);
    });
  });
});
