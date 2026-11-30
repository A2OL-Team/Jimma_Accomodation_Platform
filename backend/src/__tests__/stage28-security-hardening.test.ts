import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { UserRole } from '@prisma/client';
import { env, validateEnv } from '../config/env';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import app, { createApp } from '../app';

describe('Stage 28.2 — Medium-Severity Security Hardening (M-1, M-2, M-3)', () => {
  let originalEnv: typeof env;

  beforeEach(() => {
    originalEnv = { ...env };
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // M-1: API Documentation Protection
  // -------------------------------------------------------------------------
  describe('M-1: API Documentation Protection', () => {
    it('disables /api/docs and /api/docs/openapi.json (404) in production by default', async () => {
      Object.assign(env, { NODE_ENV: 'production', ENABLE_API_DOCS: false });

      const jsonRes = await request(app).get('/api/docs/openapi.json');
      expect(jsonRes.status).toBe(404);

      const uiRes = await request(app).get('/api/docs/');
      expect(uiRes.status).toBe(404);
    });

    it('requires SUPER_ADMIN auth when ENABLE_API_DOCS=true in production', async () => {
      Object.assign(env, { NODE_ENV: 'production', ENABLE_API_DOCS: true });

      // 1. Unauthenticated -> 401
      const unauthRes = await request(app).get('/api/docs/openapi.json');
      expect(unauthRes.status).toBe(401);

      // 2. Non-SUPER_ADMIN (HOTEL_MANAGER) -> 403
      const managerToken = TokenUtil.generateAccessToken({
        userId: 50,
        uuid: 'uuid-mgr-50',
        role: UserRole.HOTEL_MANAGER,
      });
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: 50,
        uuid: 'uuid-mgr-50',
        email: 'mgr@hotel.et',
        role: UserRole.HOTEL_MANAGER,
        isActive: true,
        deletedAt: null,
        hotelUser: { hotelId: 1, permissions: [] },
      } as any);

      const mgrRes = await request(app)
        .get('/api/docs/openapi.json')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(mgrRes.status).toBe(403);

      // 3. SUPER_ADMIN -> 200
      const adminToken = TokenUtil.generateAccessToken({
        userId: 1,
        uuid: 'uuid-admin-1',
        role: UserRole.SUPER_ADMIN,
      });
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: 1,
        uuid: 'uuid-admin-1',
        email: 'admin@jimma.et',
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        deletedAt: null,
        hotelUser: null,
      } as any);

      const adminRes = await request(app)
        .get('/api/docs/openapi.json')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.openapi).toBe('3.0.3');
    });
  });

  // -------------------------------------------------------------------------
  // M-2: Reverse-Proxy Trust Configuration
  // -------------------------------------------------------------------------
  describe('M-2: Reverse-Proxy Trust Configuration', () => {
    it('defaults TRUST_PROXY to 0 (disabled) in local development', () => {
      expect(app.get('trust proxy')).toBe(0);
    });

    it('configures explicit hop count when TRUST_PROXY=1 and validates bounds', () => {
      Object.assign(env, { TRUST_PROXY: 1 });
      const proxiedApp = createApp();
      expect(proxiedApp.get('trust proxy')).toBe(1);

      const valid = validateEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'mysql://u:p@localhost:3306/db',
        TRUST_PROXY: '1',
      });
      expect(valid.success).toBe(true);

      const invalidNegative = validateEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'mysql://u:p@localhost:3306/db',
        TRUST_PROXY: '-1',
      });
      expect(invalidNegative.success).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // M-3: Dedicated Public Endpoint Rate Limits
  // -------------------------------------------------------------------------
  describe('M-3: Dedicated Public Endpoint Rate Limits', () => {
    it('enforces 30-in-15min rate limit on GET /api/reservations/lookup and returns 429', async () => {
      Object.assign(env, { NODE_ENV: 'production', TRUST_PROXY: 1 });
      const prodApp = createApp();

      // Use a distinct X-Forwarded-For IP so other tests are unaffected
      const clientIp = '203.0.113.10';
      const firstRes = await request(prodApp)
        .get('/api/reservations/lookup')
        .set('X-Forwarded-For', clientIp);

      // Controller runs (400 missing params) and dedicated limiter attaches 30-in-15min header
      expect(firstRes.status).toBe(400);
      expect(firstRes.headers['ratelimit']).toContain('30-in-15min');

      for (let i = 1; i < 30; i++) {
        await request(prodApp)
          .get('/api/reservations/lookup')
          .set('X-Forwarded-For', clientIp);
      }

      const blockedRes = await request(prodApp)
        .get('/api/reservations/lookup')
        .set('X-Forwarded-For', clientIp);
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body.success).toBe(false);
      expect(blockedRes.body.message).toMatch(/too many reservation lookup attempts/i);
    });

    it('enforces 15-in-15min rate limit on POST /api/reservations/:bookingRef/cancel and returns 429', async () => {
      Object.assign(env, { NODE_ENV: 'production', TRUST_PROXY: 1 });
      const prodApp = createApp();
      const clientIp = '203.0.113.11';

      const firstRes = await request(prodApp)
        .post('/api/reservations/JIMM-TEST1234/cancel')
        .set('X-Forwarded-For', clientIp)
        .send({});
      expect(firstRes.headers['ratelimit']).toContain('15-in-15min');

      for (let i = 1; i < 15; i++) {
        await request(prodApp)
          .post('/api/reservations/JIMM-TEST1234/cancel')
          .set('X-Forwarded-For', clientIp)
          .send({});
      }

      const blockedRes = await request(prodApp)
        .post('/api/reservations/JIMM-TEST1234/cancel')
        .set('X-Forwarded-For', clientIp)
        .send({});
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body.message).toMatch(/too many reservation cancellation attempts/i);
    });

    it('enforces 20-in-15min rate limit on POST /api/reservations/payment-proof and returns 429', async () => {
      Object.assign(env, { NODE_ENV: 'production', TRUST_PROXY: 1 });
      const prodApp = createApp();
      const clientIp = '203.0.113.12';

      const firstRes = await request(prodApp)
        .post('/api/reservations/payment-proof')
        .set('X-Forwarded-For', clientIp)
        .send({});
      expect(firstRes.headers['ratelimit']).toContain('20-in-15min');

      for (let i = 1; i < 20; i++) {
        await request(prodApp)
          .post('/api/reservations/payment-proof')
          .set('X-Forwarded-For', clientIp)
          .send({});
      }

      const blockedRes = await request(prodApp)
        .post('/api/reservations/payment-proof')
        .set('X-Forwarded-For', clientIp)
        .send({});
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body.message).toMatch(/too many payment proof submission attempts/i);
    });
  });
});

// ---------------------------------------------------------------------------
// Stage 28.3 — Low-Severity Security Hardening (L-1, L-2, L-3, L-4)
// ---------------------------------------------------------------------------
import fs from 'fs';
import os from 'os';
import path from 'path';
import { LocalStorageProvider } from '../lib/storage';
import {
  changePasswordSchema,
  createManagerSchema,
  createStaffSchema,
  loginSchema,
  registerGuestSchema,
} from '../validations/auth.validation';

describe('Stage 28.3 — Low-Severity Security Hardening (L-1 to L-4)', () => {
  let originalEnv: typeof env;

  beforeEach(() => {
    originalEnv = { ...env };
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // L-1: Auth Rate Limiting (/register and /refresh)
  // -------------------------------------------------------------------------
  describe('L-1: Auth Rate Limiting (/register and /refresh)', () => {
    it('enforces 10-in-1hour rate limit on POST /api/auth/register and returns 429', async () => {
      Object.assign(env, { NODE_ENV: 'production', TRUST_PROXY: 1 });
      const prodApp = createApp();
      const clientIp = '203.0.113.20';

      const firstRes = await request(prodApp)
        .post('/api/auth/register')
        .set('X-Forwarded-For', clientIp)
        .send({});
      expect(firstRes.status).toBe(400);
      expect(firstRes.headers['ratelimit']).toContain('10-in-1hr');

      for (let i = 1; i < 10; i++) {
        await request(prodApp)
          .post('/api/auth/register')
          .set('X-Forwarded-For', clientIp)
          .send({});
      }

      const blockedRes = await request(prodApp)
        .post('/api/auth/register')
        .set('X-Forwarded-For', clientIp)
        .send({});
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body.message).toMatch(/too many registration attempts/i);
    });

    it('enforces 30-in-15min rate limit on POST /api/auth/refresh and returns 429', async () => {
      Object.assign(env, { NODE_ENV: 'production', TRUST_PROXY: 1 });
      const prodApp = createApp();
      const clientIp = '203.0.113.21';

      const firstRes = await request(prodApp)
        .post('/api/auth/refresh')
        .set('X-Forwarded-For', clientIp)
        .send({});
      expect(firstRes.status).toBe(400);
      expect(firstRes.headers['ratelimit']).toContain('30-in-15min');

      for (let i = 1; i < 30; i++) {
        await request(prodApp)
          .post('/api/auth/refresh')
          .set('X-Forwarded-For', clientIp)
          .send({});
      }

      const blockedRes = await request(prodApp)
        .post('/api/auth/refresh')
        .set('X-Forwarded-For', clientIp)
        .send({});
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body.message).toMatch(/too many token refresh attempts/i);
    });
  });

  // -------------------------------------------------------------------------
  // L-2: Multer Upload Error Mapping
  // -------------------------------------------------------------------------
  describe('L-2: Multer Upload Error Mapping', () => {
    it('maps LIMIT_FILE_SIZE (>5 MB) to HTTP 413 without exposing stack traces', async () => {
      const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 100, 0xff);
      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .attach('receipt', oversizedBuffer, {
          filename: 'big-receipt.jpg',
          contentType: 'image/jpeg',
        });

      expect(res.status).toBe(413);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/maximum allowed size/i);
      expect(res.body.errors).toBeUndefined();
    });

    it('maps unexpected Multer field error to HTTP 400 (not 500)', async () => {
      const smallJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
      const res = await request(app)
        .post('/api/reservations/payment-proof')
        .attach('wrong_field_name', smallJpg, {
          filename: 'receipt.jpg',
          contentType: 'image/jpeg',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/invalid file upload request/i);
    });
  });

  // -------------------------------------------------------------------------
  // L-3: Secure LocalStorageProvider File Handling
  // -------------------------------------------------------------------------
  describe('L-3: Secure LocalStorageProvider File Handling', () => {
    it('derives extension from verified binary signature rather than client filename and blocks traversal', async () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jimma-storage-test-'));
      const provider = new LocalStorageProvider(tmpRoot);

      try {
        const validJpegBuffer = Buffer.from([
          0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
        ]);

        const meta = await provider.upload(
          {
            originalname: 'shell.php',
            mimetype: 'image/jpeg',
            size: validJpegBuffer.length,
            buffer: validJpegBuffer,
          } as Express.Multer.File,
          'hotels/1'
        );

        expect(meta.storageKey).toMatch(/^hotels\/1\/[0-9a-f-]+\.jpg$/);
        expect(meta.storageKey).not.toContain('.php');

        // Path traversal in folder -> rejected
        await expect(
          provider.upload(
            {
              originalname: 'ok.jpg',
              mimetype: 'image/jpeg',
              size: validJpegBuffer.length,
              buffer: validJpegBuffer,
            } as Express.Multer.File,
            '../../outside'
          )
        ).rejects.toThrow(/path traversal/i);

        // Path traversal in delete() -> never deletes outside file
        const outsideFile = path.join(path.dirname(tmpRoot), 'jimma-outside-canary.txt');
        fs.writeFileSync(outsideFile, 'canary');
        try {
          await provider.delete('../jimma-outside-canary.txt');
          expect(fs.existsSync(outsideFile)).toBe(true);
        } finally {
          if (fs.existsSync(outsideFile)) fs.unlinkSync(outsideFile);
        }
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });
  });

  // -------------------------------------------------------------------------
  // L-4: Password Policy Validation
  // -------------------------------------------------------------------------
  describe('L-4: Password Policy Validation', () => {
    it('rejects weak, common, short, and single-character passwords for new accounts and password changes', () => {
      for (const weak of ['1234567', 'password', '12345678', 'Password123', 'aaaaaaaa']) {
        expect(
          registerGuestSchema.safeParse({ email: 'g@example.com', password: weak }).success
        ).toBe(false);
        expect(
          createManagerSchema.safeParse({
            email: 'm@example.com',
            password: weak,
            hotelId: 1,
          }).success
        ).toBe(false);
        expect(
          createStaffSchema.safeParse({ email: 's@example.com', password: weak }).success
        ).toBe(false);
        expect(
          changePasswordSchema.safeParse({
            currentPassword: 'OldStrongPass!1',
            newPassword: weak,
          }).success
        ).toBe(false);
      }
    });

    it('accepts strong passwords and keeps loginSchema permissive for existing accounts', () => {
      expect(
        registerGuestSchema.safeParse({
          email: 'g@example.com',
          password: 'StrongGuestPass2026!',
        }).success
      ).toBe(true);

      // Existing users with legacy passwords can still submit login
      expect(
        loginSchema.safeParse({ email: 'legacy@example.com', password: 'password' }).success
      ).toBe(true);
    });
  });
});
