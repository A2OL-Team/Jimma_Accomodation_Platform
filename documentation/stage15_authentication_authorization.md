# Stage 15: Authentication & Authorization Architecture and Verification Report
## Jimma Accommodation Reservation Platform

> **Stage:** Day 1 — Stage 15: Implement Authentication and Authorization  
> **Date:** 2026-11-21  
> **Repository:** `C:\Users\Amaye\Desktop\Jimma_Accommodation_Platform`  
> **Working Directory:** `backend/`  
> **Status:** Fully Implemented & Tested (18/18 Tests Passing)  

---

## 1. Overview

Stage 15 implements an enterprise-grade, multi-tenant authentication and role-based access control (RBAC) architecture for the Jimma Accommodation Reservation Platform.

The architecture enforces:
1. **Stateless JWT + HTTP-Only Cookie Authentication**: Short-lived access tokens (15m) paired with rotatable refresh tokens (7d) transmitted in secure, SameSite cookies.
2. **Current Account Verification**: Access tokens are validated against live database records on every authenticated request, immediately rejecting disabled, revoked, or deleted accounts.
3. **Role & Permission Enforcements**: Granular differentiation between `SUPER_ADMIN`, `HOTEL_MANAGER`, `HOTEL_STAFF`, and `GUEST`.
4. **Hotel Multi-Tenant Isolation**: Strict isolation preventing staff and managers of one hotel from reading or mutating another hotel's data (IDOR mitigation).
5. **Staff Permission Guardrails**: Explicit enforcement distinguishing read-only payment access (`VIEW_PAYMENTS`) from payment confirmation/rejection authorization (`MANAGE_PAYMENTS`).
6. **Secure Account Provisioning**: Public users can self-register only as `GUEST`; `HOTEL_MANAGER` accounts are provisioned exclusively by `SUPER_ADMIN`; `HOTEL_STAFF` accounts are provisioned exclusively by their authorized `HOTEL_MANAGER`.

No database migrations were created; the validated Prisma schema was strictly preserved.

---

## 2. Authentication Flow & Token Architecture

```mermaid
sequenceDiagram
    autonumber
    actor Client as Web Browser / Mobile App
    participant API as Express API (/api/auth)
    participant Auth as Auth & Token Services
    participant DB as MySQL (via Prisma)

    Note over Client,DB: 1. Login Phase
    Client->>API: POST /api/auth/login { email, password }
    API->>DB: Query user by email (include hotelUser)
    DB-->>API: Return User record
    API->>Auth: Verify bcrypt hash & check active/non-deleted status
    Auth->>Auth: Sign accessToken (15m) & refreshToken (7d)
    API-->>Client: Set HTTP-Only Cookies (accessToken, refreshToken) + Safe Profile (200 OK)

    Note over Client,DB: 2. Authenticated Request Phase
    Client->>API: GET /api/hotels/:hotelId/payments (sends accessToken cookie)
    API->>Auth: Verify JWT signature & expiration
    API->>DB: Re-verify user active status & fetch hotelUser permissions
    DB-->>API: User valid, role: HOTEL_STAFF, hotelId: 10, perms: [VIEW_PAYMENTS]
    API->>API: Tenant Check: route hotelId (10) === user hotelId (10)? (PASS)
    API->>API: Permission Check: has VIEW_PAYMENTS? (PASS)
    API-->>Client: Return payment history (200 OK)

    Note over Client,DB: 3. Token Rotation Phase
    Client->>API: POST /api/auth/refresh (sends refreshToken cookie)
    API->>Auth: Verify refreshToken signature & type
    API->>DB: Verify user still active & not deleted
    Auth->>Auth: Issue new accessToken & refreshToken pair
    API-->>Client: Update HTTP-Only Cookies + Return new accessToken
```

### 2.1 Token Specifications

| Token Type | Lifetime | Secret Key | Storage Mechanism | Purpose |
|---|---|---|---|---|
| **Access Token** | 15 minutes | `JWT_SECRET` | HTTP-only cookie (`accessToken`) or `Bearer` header | Authorizes stateless API requests |
| **Refresh Token** | 7 days | `JWT_REFRESH_SECRET` | HTTP-only cookie (`refreshToken`) or JSON body | Issues new access tokens upon expiry |

### 2.2 Cookie Configuration
All authentication cookies are configured with security flags:
```typescript
{
  httpOnly: true,                               // Prevents XSS script access
  secure: env.NODE_ENV === 'production',        // HTTPS transmission only in production
  sameSite: 'lax',                              // Prevents CSRF while allowing top-level navigations
  path: '/'                                     // Accessible across all platform endpoints
}
```

---

## 3. Role & Permission Architecture

### 3.1 Role Hierarchy

| Role | Tenant Scope | Capabilities |
|---|---|---|
| `SUPER_ADMIN` | Platform-Wide | Manages hotels, approves properties, provisions hotel managers, monitors platform fee settlements. Bypasses hotel-specific tenant restrictions. |
| `HOTEL_MANAGER` | Single Hotel | Unrestricted access within their assigned hotel (`hotelId`). Can provision staff, update inventory, manage check-in/out, and verify/reject payments. |
| `HOTEL_STAFF` | Single Hotel | Restricted operational access strictly governed by their assigned `StaffPermission` array. |
| `GUEST` | Self Only | Can search inventory, create bookings, and submit payment proof. Strictly barred from staff and tenant operations. |

### 3.2 Granular Staff Permissions (`StaffPermission`)

| Permission Enum | Operational Scope | Explicit Guard Invariant |
|---|---|---|
| `RECORD_RESERVATION` | Create Walk-in & Phone Bookings | Allows entering direct reservations for front-desk guests. |
| `UPDATE_AVAILABILITY` | Manage Maintenance Blocks | Authorizes creating/cancelling out-of-order blocks. |
| `VIEW_RESERVATIONS` | Read Bookings | Read-only view of reservation rosters and guest details. |
| `MANAGE_CHECKIN` | Guest Check-in & Check-out | Authorizes updating `checkedInAt`/`checkedInById` and `checkedOutAt`/`checkedOutById`. |
| `VIEW_PAYMENTS` | Read-Only Payment Auditing | View guest payment submissions, transaction reference numbers, and uploaded bank receipts. **Cannot verify or reject payments.** |
| `MANAGE_PAYMENTS` | Payment Verification & Rejection | Review payment proof and execute status changes to `VERIFIED` or `REJECTED`. |

> [!IMPORTANT]
> **Separation of Payment Duties**: As tested in test suite item #11 and #12, a staff user possessing only `VIEW_PAYMENTS` receives `HTTP 403 Forbidden` if attempting to call payment verification endpoints. Only `MANAGE_PAYMENTS` authorizes payment verification or rejection.

---

## 4. Multi-Tenant Hotel Isolation (Anti-IDOR)

Tenant isolation is enforced in [`src/middlewares/tenant.middleware.ts`](file:///c:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend/src/middlewares/tenant.middleware.ts):

1. **Session Extraction**: The target hotel context is derived strictly from the authenticated database record (`req.user.hotelId`), which is bound to `HotelUser.hotelId`.
2. **Payload Protection**: Request body or query parameters cannot supply or override the hotel ID.
3. **Route Parameter Invariant**: When a route includes `/:hotelId`, the middleware verifies:
   ```typescript
   if (routeHotelId !== req.user.hotelId) {
     return ApiResponse.error(res, 'Access denied: cannot access another hotel property data', 403);
   }
   ```
4. **Tested Tenant Boundary**: As verified in test suite item #10, Hotel Manager of Hotel 10 is blocked with `403 Forbidden` when attempting to access or provision staff for Hotel 20.

---

## 5. Account Provisioning Rules

To protect against privilege escalation:

1. **Public Guest Registration (`POST /api/auth/register`)**:
   - Only assigns `role: UserRole.GUEST`.
   - Never creates or binds a `HotelUser` record.
   - Rejects existing emails with `409 Conflict`.
2. **Hotel Manager Provisioning (`POST /api/admin/users/manager`)**:
   - Restricted to `SUPER_ADMIN` via `requireRole(UserRole.SUPER_ADMIN)`.
   - Binds new user to an existing, non-deleted hotel with `permissions: null` (full manager access).
3. **Hotel Staff Provisioning (`POST /api/hotels/:hotelId/users/staff`)**:
   - Restricted to `HOTEL_MANAGER` via `requireRole(UserRole.HOTEL_MANAGER)`.
   - Bound strictly to the manager's authenticated `hotelId` via `requireHotelTenant`.
   - Enforces valid array of `StaffPermission` enums.

---

## 6. Endpoints Implemented

| Method | Endpoint | Access Control | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public (Rate-Limited: 10/15min) | Authenticates credentials, sets cookies, returns safe profile |
| `POST` | `/api/auth/refresh` | Public (Requires Refresh Cookie) | Issues rotated access & refresh token pair |
| `POST` | `/api/auth/logout` | Public | Clears authentication cookies |
| `POST` | `/api/auth/register` | Public | Self-registration for `GUEST` users only |
| `GET` | `/api/auth/me` | Authenticated | Returns current user profile with hotel/permission metadata |
| `POST` | `/api/admin/users/manager` | `SUPER_ADMIN` | Provisions manager account linked to a hotel |
| `POST` | `/api/hotels/:hotelId/users/staff` | `HOTEL_MANAGER` (Tenant Isolated) | Provisions staff account with specific permissions |
| `POST` | `/api/hotels/:hotelId/payments/verify` | Staff with `MANAGE_PAYMENTS` | Payment verification endpoint |
| `GET` | `/api/hotels/:hotelId/payments` | Staff with `VIEW_PAYMENTS` | Payment read-only viewing endpoint |

---

## 7. Automated Test Suite Results

All 18 automated tests across the test suites passed:

```
 RUN  v5.1.1 C:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend

 ✓ src/__tests__/app.test.ts (4 tests) 141ms
 ✓ src/__tests__/auth.test.ts (14 tests) 908ms
   ✓ Stage 15: Authentication & Authorization Suite (14)
     ✓ 1. Valid login should succeed, set secure HTTP-only cookies, and return safe profile
     ✓ 2. Invalid password should return generic 401 error
     ✓ 3. Unknown account should return generic 401 without revealing non-existence
     ✓ 4. Disabled account should be rejected with 401
     ✓ 5. Protected endpoint should reject request when access token is missing
     ✓ 6. Protected endpoint should reject invalid/malformed access token
     ✓ 7. Expired access token should be rejected with 401
     ✓ 8. SUPER_ADMIN should access admin routes, while HOTEL_MANAGER is rejected
     ✓ 9. GUEST user attempting hotel staff/manager route should be strictly rejected with 403
     ✓ 10. Hotel Manager of Hotel 10 cannot access or provision staff for Hotel 20
     ✓ 11. Staff with only VIEW_PAYMENTS cannot verify payments (must be rejected 403)
     ✓ 12. Staff with MANAGE_PAYMENTS can verify payments successfully
     ✓ 13a. Logout should clear cookies and return 200
     ✓ 13b. Refresh token rotation should issue new token pair and safe profile

 Test Files  2 passed (2)
      Tests  18 passed (18)
   Start at  09:33:30
   Duration  6.29s
```

---

## 8. Verification Results

All commands executed cleanly using `npm.cmd` in PowerShell:

| Verification Target | Command | Result | Verification Notes |
|---|---|---|---|
| **TypeScript Build** | `npm.cmd run build` | ✅ **PASS (Exit 0)** | Zero type errors; compiled all modules into `dist/`. |
| **Vitest Tests** | `npm.cmd test` | ✅ **PASS (Exit 0)** | 18/18 tests passed across `app.test.ts` and `auth.test.ts`. |
| **Prisma Validate** | `npx.cmd prisma validate` | ✅ **PASS (Exit 0)** | "The schema at prisma\schema.prisma is valid 🚀" |
| **Prisma Generate** | `npx.cmd prisma generate` | ✅ **PASS (Exit 0)** | Prisma Client v6.19.3 regenerated in 434ms. |

---

## 9. Remaining Limitations & Next Steps

1. **CSRF Tokens for Single-Page Application (SPA)**: Currently, cross-site protection relies on `SameSite=Lax` cookies and origin checking in CORS. For client-rendered React/Next.js frontends, standard double-submit cookie patterns or Authorization headers can be paired with the existing cookie fallback.
2. **Server-Side Token Revocation Blocklist**: The current schema does not have a `RefreshToken` or `TokenBlocklist` table. Token invalidation is handled by short access token lifetimes (15m), account active status checks on every request, and cookie clearance on logout.
3. **Next Stage**: Proceed to Stage 16 (Inventory Concurrency, Reservation Engine & Platform Fee Workflow).
