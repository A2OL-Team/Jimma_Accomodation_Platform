# Stage 22 — Database-Backed Refresh Token Security & Concurrency Verification Report

**Project**: Jimma Accommodation Reservation Platform  
**Environment**: Node.js v20+, TypeScript 5+, Prisma 6.19.3, MySQL (`jimma_accommodation_db`)  
**Status**: COMPLETE & VERIFIED

---

## 1. Executive Summary

Stage 22 successfully transitioned the authentication system from vulnerable JWT-based refresh tokens to cryptographically secure, database-backed, opaque refresh tokens with atomic rotation and concurrency protection.

All requirements have been implemented and independently verified:
- **Opaque Tokens**: Generated via `crypto.randomBytes(48).toString('hex')` (96 hexadecimal characters).
- **One-Way Storage**: Only SHA-256 digests (64 hexadecimal characters) are stored in the database `refresh_tokens.tokenHash` column. Raw refresh tokens are never written to the database or logged.
- **Atomic Rotation**: Refresh requests execute within a Prisma `$transaction`, revoking the presented token with `updateMany` (guaranteeing `count === 1`) and creating a new token record before issuing new credentials.
- **Race Condition & Reuse Protection**: Concurrent refresh requests attempting to reuse the same active token are serialized and rejected at the database level. Exactly one request succeeds while all others receive HTTP 401.
- **Revocation Lifecycle**: Expired, revoked, invalid, or deactivated user tokens are rejected. Logout permanently revokes active tokens.
- **Test Suite**: 127 total tests across 10 test suites pass with zero failures, including 9 live MySQL integration tests covering rotation, invalidation, expiration, revocation, and concurrency.

---

## 2. Architecture & Security Specifications

### Token Lifecycle

```
[ Client ]                        [ Backend / AuthService ]                     [ MySQL Database ]
    |                                        |                                          |
    |---- 1. POST /api/auth/login ---------->|                                          |
    |                                        |-- Verify credentials (bcrypt)            |
    |                                        |-- Generate 15m JWT Access Token          |
    |                                        |-- Generate 96-char Opaque Refresh Token  |
    |                                        |-- Compute SHA-256 Hash (64-char)         |
    |                                        |-- INSERT INTO refresh_tokens ----------->|
    |<--- 2. HTTP-only Cookies (Set-Cookie) -|                                          |
    |                                        |                                          |
    |==== 3. POST /api/auth/refresh =========>|                                          |
    |     (Cookie: refreshToken=rawHex)      |-- Hash presented token (SHA-256)         |
    |                                        |-- BEGIN TRANSACTION -------------------->|
    |                                        |-- SELECT * FROM refresh_tokens --------->|
    |                                        |-- Check unrevoked, unexpired, user active|
    |                                        |-- UPDATE refresh_tokens SET revokedAt=NOW|
    |                                        |   WHERE id=X AND revokedAt IS NULL ----->|
    |                                        |   (assert affected rows === 1)           |
    |                                        |-- INSERT replacement token ------------->|
    |                                        |-- COMMIT ------------------------------->|
    |<--- 4. Replacement Cookies (Rotated) --|                                          |
    |                                        |                                          |
    |==== 5. POST /api/auth/logout =========>|                                          |
    |     (Cookie: refreshToken=rawHex)      |-- Hash presented token (SHA-256)         |
    |                                        |-- UPDATE refresh_tokens SET revokedAt=NOW|
    |                                        |   WHERE tokenHash=H AND revokedAt IS NULL|
    |<--- 6. Clear-Cookie (Max-Age=0) -------|                                          |
```

### Cookie Security Attributes
- **Access Token Cookie**: `accessToken`, `httpOnly: true`, `secure: isProduction`, `sameSite: 'lax'`, `maxAge: 15m`, `path: '/'`.
- **Refresh Token Cookie**: `refreshToken`, `httpOnly: true`, `secure: isProduction`, `sameSite: 'lax'`, `maxAge: 7d`, `path: '/'`.

---

## 3. Files Inspected & Modified

| File | Status | Description |
|---|---|---|
| `backend/src/utils/token.util.ts` | Cleaned / Hardened | Removed old JWT `verifyRefreshToken`. Provides `generateAccessToken`, `generateOpaqueRefreshToken`, `hashToken`, `generateTokens`, `verifyAccessToken`, `setAuthCookies`, `clearAuthCookies`. |
| `backend/src/services/auth.service.ts` | Updated | Implemented database-backed `login`, atomic `refresh` with `$transaction` + `updateMany`, `logout` token revocation, and `registerGuest` refresh token persistence. |
| `backend/src/controllers/auth.controller.ts` | Updated | `logout` extracts `refreshToken` from cookie/body and calls `AuthService.logout` before clearing cookies. |
| `backend/src/__tests__/auth.test.ts` | Updated | Mocked `prisma.refreshToken` and transaction calls; all 14 unit tests pass. |
| `backend/src/__tests__/refresh-token-security.integration.test.ts` | Created | 9 live integration tests executed directly against MySQL `jimma_accommodation_db`. |

---

## 4. Verification & Test Execution Results

### A. Live MySQL Integration Tests (`refresh-token-security.integration.test.ts`)
```
✓ Database-Backed Refresh Token Security & Concurrency Integration Suite (MySQL) (9)
  ✓ 1. Login persists only SHA-256 hash (64 hex characters) and never raw token in database
  ✓ 2. Valid refresh succeeds, revokes the old token, and issues replacement pair
  ✓ 3. Old token cannot be reused after rotation (must be rejected 401)
  ✓ 4. New rotated token succeeds when used for subsequent refresh
  ✓ 5. Invalid or non-existent refresh token is rejected with 401
  ✓ 6. Expired refresh token is rejected with 401
  ✓ 7. Revoked refresh token is rejected with 401
  ✓ 8. Logout revokes the active refresh token in database
  ✓ 9. Two concurrent refresh attempts using the same token result in exactly one successful rotation

Test Files  1 passed (1)
Tests       9 passed (9)
```

### B. Full Test Suite (`vitest run`)
```
Test Files  10 passed (10)
Tests       127 passed (127)
Duration    55.31s
```

### C. Build & Integrity Checks
- `prisma validate`: Schema is valid 🚀 (Exit code 0)
- `prisma generate`: Client generated successfully (Exit code 0)
- `tsc --noEmit`: Zero compilation errors (Exit code 0)
- `prisma migrate status`: Database schema is up to date (2 migrations applied, 0 pending, 0 drift)

---

## 5. Security Gap Audit: Password Change & Account Deactivation

In accordance with requirement 9, an audit was conducted for password-change and account-deactivation flows:
- **Current State**: The system does not yet expose dedicated `/api/auth/change-password` or `/api/users/:id/deactivate` endpoints.
- **Implemented Protection**: The `AuthService.refresh` method already validates user status (`!user || user.deletedAt !== null || !user.isActive`). Any future deactivation or soft-deletion immediately invalidates all active sessions during refresh attempts.
- **Recommendation for Future Stage**: When implementing the user profile/admin management stage, add bulk refresh token revocation:
  ```ts
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  ```
