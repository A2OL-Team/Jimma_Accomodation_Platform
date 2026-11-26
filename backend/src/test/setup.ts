/**
 * Jimma Accommodation Platform — Vitest Per-File Setup
 *
 * Single authoritative per-file setup file. Referenced by vitest.config.mts `setupFiles`
 * and explicitly excluded from test discovery so it is never run as an ordinary test suite.
 *
 * Guards enforced before any test executes:
 *   1. NODE_ENV must be exactly "test".
 *   2. DATABASE_URL must resolve to jimma_accommodation_test_db.
 *      Any inherited dev/prod/unexpected URL is rejected immediately.
 *   3. A live connectivity check (SELECT 1) must succeed.
 *
 * On failure this file throws an Error — it never calls process.exit(), ensuring
 * Vitest can cleanly report the failure without crashing the runner process.
 *
 * Prisma Lifecycle:
 * We deliberately do NOT register `afterAll(() => prisma.$disconnect())` here.
 * In Vitest, `setupFiles` run per test file; disconnecting after every test file causes
 * connection churn and breaks subsequent test files sharing the Prisma instance in the worker.
 * Instead, the client remains connected for the lifetime of the worker process, and normal
 * worker process termination releases worker-owned database connections cleanly.
 */

import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { URL } from 'url';

// ── 1. Environment guard ────────────────────────────────────────────────────
if (env.NODE_ENV !== 'test') {
  throw new Error(
    `[setup] NODE_ENV is "${env.NODE_ENV}"; tests must run with NODE_ENV=test. ` +
    'Aborting to protect non-test data.'
  );
}

// ── 2. Database name guard ──────────────────────────────────────────────────
// Parse only the pathname; never log the full URL (contains credentials).
const EXPECTED_DB = 'jimma_accommodation_test_db';

let resolvedDbName: string;
try {
  const parsed = new URL(env.DATABASE_URL);
  // MySQL URL form: mysql://user:pass@host:port/<dbname>[?params]
  resolvedDbName = parsed.pathname.replace(/^\/+/, '').split('?')[0];
} catch {
  throw new Error('[setup] DATABASE_URL could not be parsed as a valid URL.');
}

if (resolvedDbName !== EXPECTED_DB) {
  throw new Error(
    `[setup] DATABASE_URL points to database "${resolvedDbName}"; ` +
    `expected exactly "${EXPECTED_DB}". ` +
    'Aborting to protect development or production data.'
  );
}

// ── 3. Live connectivity check ──────────────────────────────────────────────
// Top-level await blocks test execution until this resolves.
// If the DB is unreachable the thrown error surfaces in the test report.
try {
  await prisma.$queryRaw`SELECT 1`;
} catch (err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  throw new Error(
    `[setup] Cannot connect to test database "${EXPECTED_DB}": ${msg}`
  );
}
