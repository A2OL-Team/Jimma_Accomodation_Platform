import { describe, it, expect } from 'vitest';
import { validateEnv } from '../config/env';

describe('Phase 1 — Production Security Configuration (F-01)', () => {
  const validDbUrl = 'mysql://app_user:strong_password@localhost:3306/jimma_db';
  const validProductionAccessSecret = 'a_very_strong_production_access_jwt_secret_key_12345';
  const validProductionRefreshSecret = 'a_very_strong_production_refresh_jwt_secret_key_67890';

  describe('Production Environment Validation', () => {
    it('should fail validation when JWT_SECRET is missing in production', () => {
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_REFRESH_SECRET: validProductionRefreshSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const error = result.error.issues.find((i) => i.path.includes('JWT_SECRET'));
        expect(error).toBeDefined();
        expect(error?.message).toContain('JWT_SECRET is mandatory in production');
      }
    });

    it('should fail validation when JWT_REFRESH_SECRET is missing in production', () => {
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: validProductionAccessSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const error = result.error.issues.find((i) => i.path.includes('JWT_REFRESH_SECRET'));
        expect(error).toBeDefined();
        expect(error?.message).toContain('JWT_REFRESH_SECRET is mandatory in production');
      }
    });

    it('should fail validation when production secrets are under 32 characters', () => {
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: 'short_secret_under_32_chars',
        JWT_REFRESH_SECRET: validProductionRefreshSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const error = result.error.issues.find((i) => i.path.includes('JWT_SECRET'));
        expect(error?.message).toContain('at least 32 characters long in production');
      }
    });

    it('should reject known fallback and placeholder secrets in production', () => {
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: 'supersecret_jwt_access_key_jimma_dev_2026',
        JWT_REFRESH_SECRET: validProductionRefreshSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const error = result.error.issues.find((i) => i.path.includes('JWT_SECRET'));
        expect(error?.message).toContain('cannot use default, placeholder, or predictable values');
      }
    });

    it('should reject identical JWT_SECRET and JWT_REFRESH_SECRET in production', () => {
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: validProductionAccessSecret,
        JWT_REFRESH_SECRET: validProductionAccessSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const error = result.error.issues.find((i) => i.path.includes('JWT_REFRESH_SECRET'));
        expect(error?.message).toContain('must be distinct from JWT_SECRET');
      }
    });

    it('should succeed in production with valid, distinct 32+ char secrets', () => {
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: validProductionAccessSecret,
        JWT_REFRESH_SECRET: validProductionRefreshSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.NODE_ENV).toBe('production');
        expect(result.data.JWT_SECRET).toBe(validProductionAccessSecret);
        expect(result.data.JWT_REFRESH_SECRET).toBe(validProductionRefreshSecret);
      }
    });
  });

  describe('Development and Test Environment Validation', () => {
    it('should allow local development fallback secrets when secrets are omitted', () => {
      const result = validateEnv({
        NODE_ENV: 'development',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        FRONTEND_URL: 'http://localhost:3000',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.JWT_SECRET).toBeDefined();
        expect(result.data.JWT_REFRESH_SECRET).toBeDefined();
      }
    });

    it('should accept custom development secrets if they meet minimum length', () => {
      const result = validateEnv({
        NODE_ENV: 'development',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: 'custom_local_dev_secret_16c',
        JWT_REFRESH_SECRET: 'custom_local_refresh_16c',
        FRONTEND_URL: 'http://localhost:3000',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.JWT_SECRET).toBe('custom_local_dev_secret_16c');
      }
    });

    it('should reject development secrets if shorter than 16 characters', () => {
      const result = validateEnv({
        NODE_ENV: 'development',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: 'too_short',
        FRONTEND_URL: 'http://localhost:3000',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const error = result.error.issues.find((i) => i.path.includes('JWT_SECRET'));
        expect(error?.message).toContain('at least 16 characters long');
      }
    });
  });

  describe('Log Sanitation and Security', () => {
    it('should not contain the secret string in validation error messages', () => {
      const badSecret = 'too_short_secret_for_prod'; // 25 chars (< 32)
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: badSecret,
        JWT_REFRESH_SECRET: validProductionRefreshSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const errorMessages = result.error.issues.map((i) => i.message).join(' ');
        expect(errorMessages).not.toContain(badSecret);
      }
    });
  });

  describe('Stage 27.3: SMSHUB_WEBHOOK_SECRET Validation', () => {
    it('allows SMSHUB_WEBHOOK_SECRET to be omitted in development and test when SMS_PROVIDER=smshub', () => {
      for (const nodeEnv of ['development', 'test'] as const) {
        const result = validateEnv({
          NODE_ENV: nodeEnv,
          PORT: '5000',
          DATABASE_URL: validDbUrl,
          FRONTEND_URL: 'http://localhost:3000',
          SMS_PROVIDER: 'smshub',
          SMSHUB_API_KEY: 'sk_test_123',
        });
        expect(result.success).toBe(true);
      }
    });

    it('fails in production when SMS_PROVIDER=smshub and SMSHUB_WEBHOOK_SECRET is missing or blank', () => {
      for (const secret of [undefined, '', '   ']) {
        const result = validateEnv({
          NODE_ENV: 'production',
          PORT: '5000',
          DATABASE_URL: validDbUrl,
          JWT_SECRET: validProductionAccessSecret,
          JWT_REFRESH_SECRET: validProductionRefreshSecret,
          FRONTEND_URL: 'https://jimma-platform.et',
          SMS_PROVIDER: 'smshub',
          SMSHUB_API_KEY: 'sk_live_123',
          ...(secret !== undefined ? { SMSHUB_WEBHOOK_SECRET: secret } : {}),
        });

        expect(result.success).toBe(false);
        if (!result.success) {
          const error = result.error.issues.find((i) =>
            i.path.includes('SMSHUB_WEBHOOK_SECRET')
          );
          expect(error).toBeDefined();
          expect(error?.message).toContain(
            'SMSHUB_WEBHOOK_SECRET is mandatory in production when SMS_PROVIDER is smshub'
          );
        }
      }
    });

    it('does not require SMSHUB_WEBHOOK_SECRET in production when SMS_PROVIDER is mock', () => {
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: validProductionAccessSecret,
        JWT_REFRESH_SECRET: validProductionRefreshSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
        SMS_PROVIDER: 'mock',
      });
      expect(result.success).toBe(true);
    });

    it('succeeds in production when SMS_PROVIDER=smshub and SMSHUB_WEBHOOK_SECRET is set', () => {
      const result = validateEnv({
        NODE_ENV: 'production',
        PORT: '5000',
        DATABASE_URL: validDbUrl,
        JWT_SECRET: validProductionAccessSecret,
        JWT_REFRESH_SECRET: validProductionRefreshSecret,
        FRONTEND_URL: 'https://jimma-platform.et',
        SMS_PROVIDER: 'smshub',
        SMSHUB_API_KEY: 'sk_live_123',
        SMSHUB_WEBHOOK_SECRET: 'whsec_prod_secret_xyz',
      });
      expect(result.success).toBe(true);
    });
  });
});
