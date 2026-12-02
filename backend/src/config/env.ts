import { join } from 'path';
import dotenv from 'dotenv';

// Load the appropriate .env file based on the execution mode.
// When NODE_ENV is "test" we explicitly load ".env.test" to ensure isolation.
// Otherwise the regular development ".env" is used.
// The path is resolved relative to this file's directory, ensuring it works
// regardless of the current working directory (repo root or backend folder).
const envPath = process.env.NODE_ENV === 'test'
  ? join(__dirname, '..', '..', '.env.test')
  : join(__dirname, '..', '..', '.env');
// dotenv.config does NOT overwrite variables already set in process.env,
// so an inherited DATABASE_URL from the shell cannot silently override the file.
dotenv.config({ path: envPath, override: false });
import { z } from 'zod';



const INSECURE_FALLBACK_ACCESS = 'supersecret_jwt_access_key_jimma_dev_2026';
const INSECURE_FALLBACK_REFRESH = 'supersecret_jwt_refresh_key_jimma_dev_2026';

const KNOWN_INSECURE_VALUES = new Set([
  'supersecret_jwt_access_key_jimma_dev_2026',
  'supersecret_jwt_refresh_key_jimma_dev_2026',
  'your_jwt_access_secret_minimum_32_characters_long',
  'your_jwt_refresh_secret_minimum_32_characters_long',
  'your_secure_random_jwt_access_secret_minimum_32_chars',
  'your_secure_random_jwt_refresh_secret_different_from_access',
  'changeme',
  'secret',
  'password',
  '12345678',
  'jwt_secret',
  'admin',
]);

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z
      .string()
      .default('5000')
      .transform((val) => parseInt(val, 10))
      .pipe(z.number().positive()),
    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL is required'),
    SHADOW_DATABASE_URL: z
      .string()
      .optional(),
    JWT_SECRET: z
      .string()
      .optional(),
    JWT_REFRESH_SECRET: z
      .string()
      .optional(),
    FRONTEND_URL: z
      .string()
      .url('FRONTEND_URL must be a valid URL')
      .default('http://localhost:3000'),
    SMS_PROVIDER: z
      .enum(['mock', 'custom_http', 'smshub'])
      .default('mock'),
    SMS_API_URL: z
      .string()
      .url('SMS_API_URL must be a valid URL')
      .optional(),
    SMS_API_KEY: z
      .string()
      .optional(),
    SMS_SENDER_ID: z
      .string()
      .optional(),
    SMSHUB_API_KEY: z
      .string()
      .optional(),
    SMSHUB_BASE_URL: z
      .string()
      .url('SMSHUB_BASE_URL must be a valid URL')
      .default('https://smshub.et'),
    SMSHUB_TEST_MODE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    SMSHUB_WEBHOOK_SECRET: z
      .string()
      .optional(),
    TRUST_PROXY: z.coerce
      .number()
      .int()
      .min(0, 'TRUST_PROXY must be >= 0')
      .max(5, 'TRUST_PROXY must be <= 5')
      .default(0),
    ENABLE_API_DOCS: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .optional(),
  })
  .transform((data) => {
    // In development or test, allow local-only defaults if not explicitly set
    if (data.NODE_ENV !== 'production') {
      return {
        ...data,
        JWT_SECRET: data.JWT_SECRET || INSECURE_FALLBACK_ACCESS,
        JWT_REFRESH_SECRET: data.JWT_REFRESH_SECRET || INSECURE_FALLBACK_REFRESH,
      };
    }
    return data;
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      // 1. Mandatory in production
      if (!data.JWT_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET is mandatory in production and must be provided via environment variables',
        });
      } else {
        // 2. Minimum length 32 chars
        if (data.JWT_SECRET.length < 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['JWT_SECRET'],
            message: 'JWT_SECRET must be at least 32 characters long in production',
          });
        }
        // 3. Reject known placeholders and insecure values
        if (KNOWN_INSECURE_VALUES.has(data.JWT_SECRET.toLowerCase())) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['JWT_SECRET'],
            message: 'JWT_SECRET cannot use default, placeholder, or predictable values in production',
          });
        }
      }

      if (!data.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET is mandatory in production and must be provided via environment variables',
        });
      } else {
        if (data.JWT_REFRESH_SECRET.length < 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['JWT_REFRESH_SECRET'],
            message: 'JWT_REFRESH_SECRET must be at least 32 characters long in production',
          });
        }
        if (KNOWN_INSECURE_VALUES.has(data.JWT_REFRESH_SECRET.toLowerCase())) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['JWT_REFRESH_SECRET'],
            message: 'JWT_REFRESH_SECRET cannot use default, placeholder, or predictable values in production',
          });
        }
      }

      // 4. Ensure access and refresh secrets are distinct
      if (
        data.JWT_SECRET &&
        data.JWT_REFRESH_SECRET &&
        data.JWT_SECRET === data.JWT_REFRESH_SECRET
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be distinct from JWT_SECRET to prevent token confusion',
        });
      }

      // 5. Require SMSHUB_WEBHOOK_SECRET in production when SMS_PROVIDER=smshub
      if (
        data.SMS_PROVIDER === 'smshub' &&
        (!data.SMSHUB_WEBHOOK_SECRET || data.SMSHUB_WEBHOOK_SECRET.trim().length === 0)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMSHUB_WEBHOOK_SECRET'],
          message:
            'SMSHUB_WEBHOOK_SECRET is mandatory in production when SMS_PROVIDER is smshub',
        });
      }
    } else {
      // In development / test mode: if provided, validate minimum 16 chars
      if (data.JWT_SECRET && data.JWT_SECRET.length < 16) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET must be at least 16 characters long',
        });
      }
      if (data.JWT_REFRESH_SECRET && data.JWT_REFRESH_SECRET.length < 16) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be at least 16 characters long',
        });
      }
    }
  });

export const validateEnv = (raw: unknown) => {
  return envSchema.safeParse(raw);
};

export const parseEnv = () => {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    // Format issues cleanly without exposing secret values
    const errorDetails = result.error.issues
      .map((issue) => ` - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    console.error(
      `❌ Environment validation error:\n${errorDetails}\nExiting process.`
    );
    process.exit(1);
  }

  // Type assertion since Zod superRefine guarantees JWT_SECRET and JWT_REFRESH_SECRET are present
  return result.data as {
    NODE_ENV: 'development' | 'test' | 'production';
    PORT: number;
    DATABASE_URL: string;
    SHADOW_DATABASE_URL?: string;
    JWT_SECRET: string;
    JWT_REFRESH_SECRET: string;
    FRONTEND_URL: string;
    SMS_PROVIDER: 'mock' | 'custom_http' | 'smshub';
    SMS_API_URL?: string;
    SMS_API_KEY?: string;
    SMS_SENDER_ID?: string;
    SMSHUB_API_KEY?: string;
    SMSHUB_BASE_URL: string;
    SMSHUB_TEST_MODE: boolean;
    SMSHUB_WEBHOOK_SECRET?: string;
    TRUST_PROXY: number;
    ENABLE_API_DOCS: boolean;
    GOOGLE_CLIENT_ID?: string;
  };
};

export const env = parseEnv();
export type Env = ReturnType<typeof parseEnv>;
