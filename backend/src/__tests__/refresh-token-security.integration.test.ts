import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AuthService } from '../services/auth.service';
import { TokenUtil } from '../utils/token.util';

describe('Database-Backed Refresh Token Security & Concurrency Integration Suite (MySQL)', () => {
  const testEmail = `test-refresh-${Date.now()}@jimma-test.local`;
  const rawPassword = 'SecurePassword123!';
  let userId: number;
  let userUuid: string;

  beforeAll(async () => {
    // Ensure clean state for this test email
    await prisma.refreshToken.deleteMany({
      where: { user: { email: testEmail } },
    });
    await prisma.user.deleteMany({
      where: { email: testEmail },
    });

    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const createdUser = await prisma.user.create({
      data: {
        email: testEmail,
        passwordHash,
        firstName: 'Integ',
        lastName: 'Tester',
        role: UserRole.GUEST,
        isActive: true,
      },
    });

    userId = createdUser.id;
    userUuid = createdUser.uuid;
  });

  afterAll(async () => {
    // Cleanup created test records
    await prisma.refreshToken.deleteMany({
      where: { userId },
    });
    await prisma.user.deleteMany({
      where: { id: userId },
    });
  });

  // --------------------------------------------------------------------------
  // Requirement 1 & 8: Opaque tokens & SHA-256 hash persistence only
  // --------------------------------------------------------------------------
  it('1. Login persists only SHA-256 hash (64 hex characters) and never raw token in database', async () => {
    const loginResult = await AuthService.login({
      email: testEmail,
      password: rawPassword,
    });

    expect(loginResult.tokens).toBeDefined();
    const rawRefreshToken = loginResult.tokens.refreshToken;
    expect(typeof rawRefreshToken).toBe('string');
    // Raw token is 48 random bytes -> 96 hex characters
    expect(rawRefreshToken.length).toBe(96);

    const expectedHash = TokenUtil.hashToken(rawRefreshToken);
    expect(expectedHash.length).toBe(64);

    // Query database directly
    const storedRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash: expectedHash },
    });

    expect(storedRecord).not.toBeNull();
    expect(storedRecord?.userId).toBe(userId);
    expect(storedRecord?.tokenHash).toBe(expectedHash);
    expect(storedRecord?.revokedAt).toBeNull();
    expect(storedRecord?.expiresAt.getTime()).toBeGreaterThan(Date.now());

    // Verify raw token is NEVER persisted anywhere in the database table
    const allRecords = await prisma.refreshToken.findMany({
      where: { userId },
    });
    for (const record of allRecords) {
      expect(record.tokenHash).not.toBe(rawRefreshToken);
      expect(record.tokenHash.length).toBe(64);
    }
  });

  // --------------------------------------------------------------------------
  // Requirement 5 & 6: Database-backed refresh and atomic rotation
  // --------------------------------------------------------------------------
  it('2. Valid refresh succeeds, revokes the old token, and issues replacement pair', async () => {
    const loginResult = await AuthService.login({
      email: testEmail,
      password: rawPassword,
    });
    const initialRawToken = loginResult.tokens.refreshToken;
    const initialHash = TokenUtil.hashToken(initialRawToken);

    // Perform refresh
    const refreshed = await AuthService.refresh(initialRawToken);

    expect(refreshed.user.id).toBe(userId);
    expect(refreshed.tokens.accessToken).toBeDefined();
    expect(refreshed.tokens.refreshToken).toBeDefined();
    expect(refreshed.tokens.refreshToken).not.toBe(initialRawToken);

    // Verify old token is marked revoked and lastUsedAt is set
    const oldRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash: initialHash },
    });
    expect(oldRecord?.revokedAt).not.toBeNull();
    expect(oldRecord?.lastUsedAt).not.toBeNull();

    // Verify replacement token is active in database
    const newHash = TokenUtil.hashToken(refreshed.tokens.refreshToken);
    const newRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash: newHash },
    });
    expect(newRecord).not.toBeNull();
    expect(newRecord?.revokedAt).toBeNull();
  });

  it('3. Old token cannot be reused after rotation (must be rejected 401)', async () => {
    const loginResult = await AuthService.login({
      email: testEmail,
      password: rawPassword,
    });
    const oldRawToken = loginResult.tokens.refreshToken;

    // First rotation succeeds
    const refreshed = await AuthService.refresh(oldRawToken);
    expect(refreshed.tokens.refreshToken).toBeDefined();

    // Replay attempt with old token must fail
    await expect(AuthService.refresh(oldRawToken)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Refresh token has been revoked',
    });
  });

  it('4. New rotated token succeeds when used for subsequent refresh', async () => {
    const loginResult = await AuthService.login({
      email: testEmail,
      password: rawPassword,
    });

    const firstRotation = await AuthService.refresh(loginResult.tokens.refreshToken);
    const secondRotation = await AuthService.refresh(firstRotation.tokens.refreshToken);

    expect(secondRotation.user.id).toBe(userId);
    expect(secondRotation.tokens.refreshToken).not.toBe(firstRotation.tokens.refreshToken);
  });

  // --------------------------------------------------------------------------
  // Requirement 5: Rejection of invalid, expired, or revoked tokens
  // --------------------------------------------------------------------------
  it('5. Invalid or non-existent refresh token is rejected with 401', async () => {
    const bogusToken = TokenUtil.generateOpaqueRefreshToken();
    await expect(AuthService.refresh(bogusToken)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Invalid or expired refresh token',
    });
  });

  it('6. Expired refresh token is rejected with 401', async () => {
    const expiredRawToken = TokenUtil.generateOpaqueRefreshToken();
    const expiredHash = TokenUtil.hashToken(expiredRawToken);

    // Insert an already-expired record
    await prisma.refreshToken.create({
      data: {
        tokenHash: expiredHash,
        userId,
        expiresAt: new Date(Date.now() - 60000), // 1 minute in past
      },
    });

    await expect(AuthService.refresh(expiredRawToken)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Refresh token has expired',
    });
  });

  it('7. Revoked refresh token is rejected with 401', async () => {
    const revokedRawToken = TokenUtil.generateOpaqueRefreshToken();
    const revokedHash = TokenUtil.hashToken(revokedRawToken);

    // Insert a revoked record
    await prisma.refreshToken.create({
      data: {
        tokenHash: revokedHash,
        userId,
        expiresAt: new Date(Date.now() + 86400000),
        revokedAt: new Date(),
      },
    });

    await expect(AuthService.refresh(revokedRawToken)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Refresh token has been revoked',
    });
  });

  // --------------------------------------------------------------------------
  // Requirement 7: Logout token revocation
  // --------------------------------------------------------------------------
  it('8. Logout revokes the active refresh token in database', async () => {
    const loginResult = await AuthService.login({
      email: testEmail,
      password: rawPassword,
    });
    const rawToken = loginResult.tokens.refreshToken;
    const tokenHash = TokenUtil.hashToken(rawToken);

    // Confirm active before logout
    const preLogout = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    expect(preLogout?.revokedAt).toBeNull();

    // Call logout
    await AuthService.logout(rawToken);

    // Confirm revoked in DB
    const postLogout = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    expect(postLogout?.revokedAt).not.toBeNull();

    // Attempt to refresh must now fail
    await expect(AuthService.refresh(rawToken)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Refresh token has been revoked',
    });
  });

  // --------------------------------------------------------------------------
  // Requirement 6: Real MySQL Concurrency Test
  // --------------------------------------------------------------------------
  it('9. Two concurrent refresh attempts using the same token result in exactly one successful rotation', async () => {
    const loginResult = await AuthService.login({
      email: testEmail,
      password: rawPassword,
    });
    const sharedToken = loginResult.tokens.refreshToken;

    // Fire two refresh requests simultaneously against MySQL
    const results = await Promise.allSettled([
      AuthService.refresh(sharedToken),
      AuthService.refresh(sharedToken),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    // Exactly one must succeed
    expect(fulfilled.length).toBe(1);
    // Exactly one must be rejected
    expect(rejected.length).toBe(1);

    // The rejected request must be 401 (either revoked or updateMany count !== 1)
    const rejectionReason = (rejected[0] as PromiseRejectedResult).reason;
    expect(rejectionReason.statusCode).toBe(401);

    // Verify in MySQL: The shared token is revoked exactly once
    const sharedHash = TokenUtil.hashToken(sharedToken);
    const tokenInDb = await prisma.refreshToken.findUnique({
      where: { tokenHash: sharedHash },
    });
    expect(tokenInDb?.revokedAt).not.toBeNull();
  });
});
