import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserRole, StaffPermission } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { TokenUtil } from '../utils/token.util';

describe('Stage 15: Authentication & Authorization Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const mockPassword = 'SecurePassword123!';
  const hashedPassword = bcrypt.hashSync(mockPassword, 10);

  const createMockUser = (overrides = {}) => ({
    id: 101,
    uuid: 'user-uuid-101',
    email: 'test@example.com',
    passwordHash: hashedPassword,
    role: UserRole.GUEST,
    firstName: 'Abebe',
    lastName: 'Kebede',
    phone: '+251911223344',
    locale: 'en',
    isActive: true,
    emailVerifiedAt: new Date(),
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    hotelUser: null,
    ...overrides,
  });

  // --------------------------------------------------------------------------
  // 1. Valid Login
  // --------------------------------------------------------------------------
  it('1. Valid login should succeed, set secure HTTP-only cookies, and return safe profile', async () => {
    const user = createMockUser();
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(user as any);
    vi.spyOn(prisma.refreshToken, 'create').mockResolvedValueOnce({} as any);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@example.com', password: mockPassword });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toBeDefined();
    expect(res.body.data.user.email).toBe('test@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined(); // Never expose hash!
    expect(res.body.data.accessToken).toBeDefined();

    // Verify Set-Cookie headers
    const rawCookies = res.headers['set-cookie'];
    const cookies: string[] = Array.isArray(rawCookies)
      ? rawCookies
      : rawCookies
      ? [rawCookies]
      : [];
    expect(cookies.some((c: string) => c.includes('accessToken='))).toBe(true);
    expect(cookies.some((c: string) => c.includes('refreshToken='))).toBe(true);
    expect(cookies.some((c: string) => c.includes('HttpOnly'))).toBe(true);
  });

  // --------------------------------------------------------------------------
  // 2. Invalid Password
  // --------------------------------------------------------------------------
  it('2. Invalid password should return generic 401 error', async () => {
    const user = createMockUser();
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(user as any);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@example.com', password: 'WrongPassword999!' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid email or password');
  });

  // --------------------------------------------------------------------------
  // 3. Unknown Account
  // --------------------------------------------------------------------------
  it('3. Unknown account should return generic 401 without revealing non-existence', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'unknown@example.com', password: mockPassword });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid email or password');
  });

  // --------------------------------------------------------------------------
  // 4. Disabled Account
  // --------------------------------------------------------------------------
  it('4. Disabled account should be rejected with 401', async () => {
    const user = createMockUser({ isActive: false });
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(user as any);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@example.com', password: mockPassword });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('disabled');
  });

  // --------------------------------------------------------------------------
  // 5. Missing Access Token
  // --------------------------------------------------------------------------
  it('5. Protected endpoint should reject request when access token is missing', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('missing access token');
  });

  // --------------------------------------------------------------------------
  // 6. Invalid Access Token
  // --------------------------------------------------------------------------
  it('6. Protected endpoint should reject invalid/malformed access token', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.token.payload');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('invalid access token');
  });

  // --------------------------------------------------------------------------
  // 7. Expired Access Token
  // --------------------------------------------------------------------------
  it('7. Protected endpoint should reject expired access token', async () => {
    const expiredToken = jwt.sign(
      { userId: 101, uuid: 'u101', role: UserRole.GUEST },
      env.JWT_SECRET,
      { expiresIn: '-10s' }
    );

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('expired');
  });

  // --------------------------------------------------------------------------
  // 8. Role Authorization
  // --------------------------------------------------------------------------
  it('8. SUPER_ADMIN should access admin routes, while HOTEL_MANAGER is rejected', async () => {
    // 8a: HOTEL_MANAGER attempts admin endpoint -> 403
    const managerUser = createMockUser({
      id: 201,
      role: UserRole.HOTEL_MANAGER,
      hotelUser: { id: 1, userId: 201, hotelId: 10, permissions: null },
    });
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(managerUser as any);

    const managerTokens = TokenUtil.generateTokens({
      userId: 201,
      uuid: 'm-201',
      role: UserRole.HOTEL_MANAGER,
    });

    const forbiddenRes = await request(app)
      .post('/api/admin/users/manager')
      .set('Authorization', `Bearer ${managerTokens.accessToken}`)
      .send({
        email: 'newmanager@example.com',
        password: 'Password123!',
        hotelId: 10,
      });

    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.message).toContain('insufficient role privileges');

    // 8b: SUPER_ADMIN accesses admin endpoint -> succeeds
    const adminUser = createMockUser({
      id: 301,
      role: UserRole.SUPER_ADMIN,
    });
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(adminUser as any);
    vi.spyOn(prisma.hotel, 'findUnique').mockResolvedValueOnce({
      id: 10,
      deletedAt: null,
    } as any);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null); // email not taken
    vi.spyOn(prisma, '$transaction').mockResolvedValueOnce({
      id: 401,
      uuid: 'u-401',
      email: 'newmanager@example.com',
      role: UserRole.HOTEL_MANAGER,
      firstName: null,
      lastName: null,
      phone: null,
      locale: 'en',
      createdAt: new Date(),
      hotelUser: { hotelId: 10, permissions: null },
    } as any);

    const adminTokens = TokenUtil.generateTokens({
      userId: 301,
      uuid: 'a-301',
      role: UserRole.SUPER_ADMIN,
    });

    const adminRes = await request(app)
      .post('/api/admin/users/manager')
      .set('Authorization', `Bearer ${adminTokens.accessToken}`)
      .send({
        email: 'newmanager@example.com',
        password: 'Password123!',
        hotelId: 10,
      });

    expect(adminRes.status).toBe(201);
    expect(adminRes.body.success).toBe(true);
  });

  // --------------------------------------------------------------------------
  // 9. GUEST Privilege Escalation Rejection
  // --------------------------------------------------------------------------
  it('9. GUEST user attempting hotel staff/manager route should be strictly rejected with 403', async () => {
    const guestUser = createMockUser({ role: UserRole.GUEST });
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(guestUser as any);

    const guestTokens = TokenUtil.generateTokens({
      userId: 101,
      uuid: 'g-101',
      role: UserRole.GUEST,
    });

    const res = await request(app)
      .post('/api/hotels/10/users/staff')
      .set('Authorization', `Bearer ${guestTokens.accessToken}`)
      .send({
        email: 'staff@example.com',
        password: 'Password123!',
        permissions: [StaffPermission.VIEW_RESERVATIONS],
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  // --------------------------------------------------------------------------
  // 10. Hotel Manager Tenant Isolation (IDOR Protection)
  // --------------------------------------------------------------------------
  it('10. Hotel Manager of Hotel 10 cannot access or provision staff for Hotel 20', async () => {
    const managerOfHotel10 = createMockUser({
      id: 201,
      role: UserRole.HOTEL_MANAGER,
      hotelUser: { id: 1, userId: 201, hotelId: 10, permissions: null },
    });
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(managerOfHotel10 as any);

    const tokens = TokenUtil.generateTokens({
      userId: 201,
      uuid: 'm-201',
      role: UserRole.HOTEL_MANAGER,
    });

    // Attempting to act on Hotel 20
    const res = await request(app)
      .post('/api/hotels/20/users/staff')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({
        email: 'staff@example.com',
        password: 'Password123!',
        permissions: [StaffPermission.VIEW_RESERVATIONS],
      });

    expect(res.status).toBe(403);
    expect(res.body.message).toContain('cannot access another hotel property');
  });

  // --------------------------------------------------------------------------
  // 11. VIEW_PAYMENTS Cannot Verify Payments
  // --------------------------------------------------------------------------
  it('11. Staff with only VIEW_PAYMENTS cannot verify payments (must be rejected 403)', async () => {
    const staffReadOnly = createMockUser({
      id: 501,
      role: UserRole.HOTEL_STAFF,
      hotelUser: {
        id: 5,
        userId: 501,
        hotelId: 10,
        permissions: [StaffPermission.VIEW_PAYMENTS], // Only VIEW_PAYMENTS!
      },
    });
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(staffReadOnly as any);

    const tokens = TokenUtil.generateTokens({
      userId: 501,
      uuid: 's-501',
      role: UserRole.HOTEL_STAFF,
    });

    const res = await request(app)
      .patch('/api/hotels/10/payments/1/verify')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.message).toContain('missing required staff permission(s): MANAGE_PAYMENTS');
  });

  // --------------------------------------------------------------------------
  // 12. MANAGE_PAYMENTS Can Verify Payments
  // --------------------------------------------------------------------------
  it('12. Staff with MANAGE_PAYMENTS can verify payments successfully', async () => {
    const staffManager = createMockUser({
      id: 502,
      role: UserRole.HOTEL_STAFF,
      hotelUser: {
        id: 6,
        userId: 502,
        hotelId: 10,
        permissions: [StaffPermission.MANAGE_PAYMENTS],
      },
    });
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(staffManager as any);
    const { PaymentService } = await import('../services/payment.service');
    vi.spyOn(PaymentService, 'verifyPayment').mockResolvedValueOnce({
      payment: { id: 1, status: 'VERIFIED' },
      reservation: { id: 100, status: 'CONFIRMED' },
      platformFeeRecord: null,
    } as any);

    const tokens = TokenUtil.generateTokens({
      userId: 502,
      uuid: 's-502',
      role: UserRole.HOTEL_STAFF,
    });

    const res = await request(app)
      .patch('/api/hotels/10/payments/1/verify')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.payment.status).toBe('VERIFIED');
  });

  // --------------------------------------------------------------------------
  // 13. Logout and Refresh-Token Behavior
  // --------------------------------------------------------------------------
  it('13a. Logout should clear cookies and return 200', async () => {
    vi.spyOn(prisma.refreshToken, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', ['refreshToken=mock-opaque-token']);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const rawCookies = res.headers['set-cookie'];
    const cookies: string[] = Array.isArray(rawCookies)
      ? rawCookies
      : rawCookies
      ? [rawCookies]
      : [];
    // Verify cleared cookie expires in past or is empty
    expect(cookies.some((c: string) => c.includes('accessToken=;') || c.includes('Max-Age=0'))).toBe(true);
  });

  it('13b. Refresh token rotation should issue new token pair and safe profile', async () => {
    const user = createMockUser({ id: 101 });
    const initialTokens = TokenUtil.generateTokens({
      userId: 101,
      uuid: 'u-101',
      role: UserRole.GUEST,
    });

    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (callback: any) => {
      return callback({
        refreshToken: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            tokenHash: TokenUtil.hashToken(initialTokens.refreshToken),
            userId: 101,
            revokedAt: null,
            expiresAt: new Date(Date.now() + 1000000),
            user,
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          create: vi.fn().mockResolvedValue({}),
        },
      });
    });

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refreshToken=${initialTokens.refreshToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.user.id).toBe(101);
  });
});
