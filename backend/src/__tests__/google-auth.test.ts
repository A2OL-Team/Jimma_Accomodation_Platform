import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { OAuth2Client } from 'google-auth-library';
import { Prisma, UserRole } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';

describe('Google OAuth Authentication Suite (POST /api/auth/google)', () => {
  const originalGoogleClientId = env.GOOGLE_CLIENT_ID;

  beforeEach(() => {
    vi.restoreAllMocks();
    (env as { GOOGLE_CLIENT_ID?: string }).GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
  });

  afterEach(() => {
    (env as { GOOGLE_CLIENT_ID?: string }).GOOGLE_CLIENT_ID = originalGoogleClientId;
  });

  const makeMockTicket = (payloadOverrides: Record<string, unknown> = {}) => ({
    getPayload: () => ({
      sub: 'google-sub-12345',
      email: 'guest.google@example.com',
      email_verified: true,
      given_name: 'Hanna',
      family_name: 'Tadesse',
      iss: 'https://accounts.google.com',
      aud: 'test-google-client-id.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...payloadOverrides,
    }),
  });

  const makeDbUser = (overrides: Record<string, unknown> = {}) => ({
    id: 201,
    uuid: 'user-uuid-201',
    email: 'guest.google@example.com',
    googleId: 'google-sub-12345',
    passwordHash: null,
    role: UserRole.GUEST,
    firstName: 'Hanna',
    lastName: 'Tadesse',
    phone: null,
    locale: 'en',
    smsNotificationsEnabled: false,
    smsConsentAt: null,
    isActive: true,
    emailVerifiedAt: new Date(),
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    hotelUser: null,
    ...overrides,
  });

  it('creates a new GUEST user with null passwordHash and issues auth cookies on valid Google token', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
      makeMockTicket() as never
    );
    vi.spyOn(prisma.user, 'findUnique')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    const createSpy = vi
      .spyOn(prisma.user, 'create')
      .mockResolvedValueOnce(makeDbUser() as never);
    vi.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({} as never);

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'valid-mock-google-id-token' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe(UserRole.GUEST);
    expect(res.body.data.user.email).toBe('guest.google@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.accessToken).toBeDefined();

    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'guest.google@example.com',
          googleId: 'google-sub-12345',
          passwordHash: null,
          role: UserRole.GUEST,
          isActive: true,
        }),
      })
    );

    const rawCookies = res.headers['set-cookie'];
    const cookies = Array.isArray(rawCookies) ? rawCookies : rawCookies ? [rawCookies] : [];
    expect(cookies.some((c) => c.startsWith('accessToken='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('refreshToken='))).toBe(true);
  });

  it('rejects invalid or expired Google ID tokens with 401', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockRejectedValueOnce(
      new Error('Token used too late')
    );

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'expired-or-tampered-token' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Invalid or expired Google ID token');
  });

  it('rejects Google tokens when email_verified is false', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
      makeMockTicket({ email_verified: false }) as never
    );

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'unverified-email-token' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('not verified');
  });

  it('rejects duplicate email already linked to a different Google account with 409', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
      makeMockTicket({ sub: 'different-google-sub' }) as never
    );
    vi.spyOn(prisma.user, 'findUnique')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeDbUser({ googleId: 'original-google-sub' }) as never);

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'valid-mock-google-id-token' });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('already linked');
  });

  it('does not auto-link or duplicate an existing verified GUEST account with googleId: null', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
      makeMockTicket() as never
    );
    vi.spyOn(prisma.user, 'findUnique')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(
        makeDbUser({
          googleId: null,
          emailVerifiedAt: new Date('2026-11-25T10:00:00Z'),
          passwordHash: 'hashed-password',
        }) as never
      );
    const updateSpy = vi.spyOn(prisma.user, 'update');
    const createSpy = vi.spyOn(prisma.user, 'create');

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'valid-mock-google-id-token' });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('sign in with your password');
    expect(updateSpy).not.toHaveBeenCalled();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('authenticates an existing GUEST user whose googleId matches', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
      makeMockTicket() as never
    );
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(
      makeDbUser({ googleId: 'google-sub-12345' }) as never
    );
    vi.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({} as never);

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'valid-mock-google-id-token' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe(UserRole.GUEST);
  });

  it('rejects inactive guest accounts with 401', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
      makeMockTicket() as never
    );
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(
      makeDbUser({ isActive: false }) as never
    );

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'valid-mock-google-id-token' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('disabled');
  });

  it('rejects deleted guest accounts with 401', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
      makeMockTicket() as never
    );
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(
      makeDbUser({ deletedAt: new Date() }) as never
    );

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'valid-mock-google-id-token' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('deactivated');
  });

  it.each([UserRole.SUPER_ADMIN, UserRole.HOTEL_MANAGER, UserRole.HOTEL_STAFF])(
    'blocks Google Sign-In for privileged role %s with 403 and does not link googleId',
    async (role) => {
      vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
        makeMockTicket() as never
      );
      vi.spyOn(prisma.user, 'findUnique')
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makeDbUser({ role, googleId: null }) as never);
      const updateSpy = vi.spyOn(prisma.user, 'update');

      const res = await request(app)
        .post('/api/auth/google')
        .send({ idToken: 'valid-mock-google-id-token' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('guest accounts');
      expect(updateSpy).not.toHaveBeenCalled();
    }
  );

  it('handles concurrent registration P2002 race safely by loading the existing guest user', async () => {
    const existingGuest = makeDbUser();
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValueOnce(
      makeMockTicket() as never
    );
    vi.spyOn(prisma.user, 'findUnique')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingGuest as never);
    vi.spyOn(prisma.user, 'create').mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
      })
    );
    vi.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({} as never);

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'valid-mock-google-id-token' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe(UserRole.GUEST);
  });
});
