# Stage 20.1 — Independent Verification of Application Logic, Reservation Integrity & Security

## Executive Summary

An independent, evidence-based, strictly read-only audit of the Jimma Accommodation Reservation Platform backend was conducted to verify application logic, concurrency control, reservation integrity, payment handling, file upload security, authentication/authorization, and environment configuration.

Crucially, this audit re-evaluated the assertions made during Stage 20 against the actual codebase, live tests, and Git metadata. Several claims from Stage 20 were confirmed as genuine defects (such as the absence of server-side refresh token revocation, missing binary signature validation on hotel/room images, hardcoded fallback secrets in configuration, and the lack of a Super Admin fee settlement endpoint). However, multiple high-severity findings reported in Stage 20—specifically regarding `.env` being tracked in Git, public exposure of payment receipts, an alleged bug in entire-room availability calculation, missing hotel validation on payment accounts, and alleged failure of the test runner—were found to be **factually incorrect or unsupported by the actual code**.

---

## 1. Verification of Reservation and Inventory Logic

### 1.1 Availability Search (`searchAvailability`)
- **File**: `backend/src/services/reservation.service.ts` (lines 29–191)
- **Date-Overlap Condition**:
  - Maintenance blocks: `startDate: { lt: checkOut }, endDate: { gt: checkIn }` (lines 66–67).
  - Allocations: `checkInDate: { lt: checkOut }, checkOutDate: { gt: checkIn }` (lines 72–73).
  - Check-in is inclusive and check-out is strictly exclusive. For instance, an existing stay checking out on Day 3 does not overlap with a requested check-in on Day 3 (`3 > 3` evaluates to false).
- **Maintenance Filtering**:
  - If `room.maintenanceBlocks.length > 0`, the room is skipped entirely (`continue`, line 110–112).
- **Entire-Room vs. Bed Availability Rule Analysis**:
  - In Stage 20, Finding #4 asserted that `!hasEntireRoomBooking && roomAllocations.length === 0` (line 124) was a bug that prevented room booking when individual beds were present.
  - **Re-evaluation**: The business rule explicitly mandates: *"An entire-room reservation must not be available when any overlapping bed allocation exists."*
  - If any bed in a room is reserved, `roomAllocations` will contain at least one allocation entry, meaning `roomAllocations.length > 0`.
  - Therefore, `!hasEntireRoomBooking && roomAllocations.length === 0` is **mathematically and logically correct**: an entire room is available if and only if there are zero overlapping allocations (neither full-room holds nor individual bed holds).
  - Conversely, for individual bed booking (`availableBeds`, lines 126–128):
    `room.beds.filter((bed) => !hasEntireRoomBooking && !bookedBedIds.has(bed.id))`
    If a room has an entire-room booking, `!hasEntireRoomBooking` evaluates to false, making all beds unavailable. If not, only specifically booked bed IDs (`bookedBedIds`) are excluded.
- **AllocationMode Filtering**:
  - Respected at lines 131–136: filters rooms based on whether `ENTIRE_ROOM` or `BED` was requested.

### 1.2 Concurrency & Transactional Booking (`executeReservationTransaction`)
- **File**: `backend/src/services/reservation.service.ts` (lines 197–576)
- **Pessimistic Locking**:
  - At lines 254–255, room IDs are sorted deterministically (`sortedRoomIds = Array.from(new Set(allocations.map(a => a.roomId))).sort((a, b) => a - b)`).
  - At line 291: `await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${rId} FOR UPDATE``.
  - This guarantees serializable locking order across concurrent transactions and prevents MySQL deadlocks.
- **Conflict Evaluation**:
  - Overlapping allocations queried within the transaction at lines 340–368 using `checkInDate < checkOut AND checkOutDate > checkIn` and active blocking statuses (`CONFIRMED`, `PENDING_VERIFICATION`, `CHECKED_IN`, or `PENDING_PAYMENT` where `expiresAt > now()`).
  - **ENTIRE_ROOM conflicts**: Lines 374–382 check `overlappingAllocations.some(a => a.roomId === reqAlloc.roomId)`. Conflicts with any existing reservation in that room (full room or bed). Throws HTTP 409.
  - **BED conflicts**: Lines 383–420 check:
    1. Room supports bed booking (`room.allowBedBooking`).
    2. Bed exists in room.
    3. Room is not reserved as an entire unit (`entireRoomConflict`, lines 400–408).
    4. Target bed is not reserved (`bedConflict`: `overlappingAllocations.some(a => a.bedId === reqAlloc.bedId)`, lines 411–419). Throws HTTP 409.
- **Atomicity**:
  - Reservation record creation (`tx.reservation.create`, line 472), guest records creation (lines 493–514), allocation inserts (lines 515–526), and audit logging (`AuditService.record`, lines 553–573) all execute inside the same `prisma.$transaction(async (tx) => ...)`.
- **Channel Parity**:
  - Both `createOnlineReservation` (lines 583–604) and `createManualReservation` (lines 610–632) invoke `this.executeReservationTransaction`, ensuring identical inventory constraints, locking, and conflict rules.

---

## 2. Verification of Reservation Lifecycle & Status Transitions

- **File**: `backend/src/services/reservation.service.ts` (lines 783–916)
- **Allowed Transitions Map**:
  - Implemented strictly via `validTransitions` dictionary (lines 806–828):
    - `PENDING_PAYMENT` -> `PENDING_VERIFICATION`, `EXPIRED`, `CANCELLED`
    - `PENDING_VERIFICATION` -> `CONFIRMED`, `REJECTED`, `CANCELLED`
    - `CONFIRMED` -> `CHECKED_IN`, `CANCELLED`, `NO_SHOW`
    - `CHECKED_IN` -> `CHECKED_OUT`
    - Terminal states (`CHECKED_OUT`, `REJECTED`, `EXPIRED`, `CANCELLED`, `NO_SHOW`) have empty arrays and cannot transition to any other status.
  - Invalid transitions throw HTTP 400 (`Invalid reservation transition from ... to ...`).
- **Authorization**:
  - Enforced in `backend/src/routes/reservation.routes.ts` (lines 56–103) via `checkStatusPermission`:
    - `CHECKED_IN` and `CHECKED_OUT` require `MANAGE_CHECKIN` permission.
    - Other status updates require `RECORD_RESERVATION` or `VIEW_RESERVATIONS`.
    - `HOTEL_MANAGER` and `SUPER_ADMIN` have full operational rights.
- **Audit Logging**:
  - Every status change logs to `AuditLog` via `AuditService.record` within the transaction (lines 892–910).
- **Hold Expiration Sweeper**:
  - Implemented in `sweepExpiredReservations` (lines 983–1031).
  - Selects `PENDING_PAYMENT` reservations where `expiresAt <= now()`, atomically batch-updates them to `EXPIRED`, and creates audit log records.

---

## 3. Verification of Payment and Platform Fee Integrity

### 3.1 Payment Processing (`payment.service.ts`)
- **Hotel Tenant Matching**:
  - Stage 20 claimed: *"No explicit check that paymentAccount.hotelId matches reservation.hotelId."*
  - **Code Reality**: In `backend/src/services/payment.service.ts` line 200:
    ```typescript
    if (!account || account.hotelId !== reservation.hotelId) {
      throw new AppError('Selected payment account does not belong to this hotel', 400);
    }
    ```
    If `paymentAccountId` is not specified, auto-lookup filters strictly by `hotelId: reservation.hotelId` (line 236).
  - In `verifyPayment` (line 402), `rejectPayment` (line 549), `getPaymentDetails` (line 735), and `getReceiptFile` (line 775), the code explicitly asserts:
    ```typescript
    if (payment.reservation.hotelId !== hotelId) {
      throw new AppError('Access denied: cannot verify payment for another hotel property', 403);
    }
    ```
- **Duplicate Payment Prevention**:
  - Line 161 checks for existing active payments (`PENDING` or `VERIFIED`) for the reservation.
  - Line 173 enforces global reference number uniqueness across payment submissions.
- **Verification Idempotency & Inventory Release**:
  - Re-verifying a `VERIFIED` payment is blocked (line 406: `Payment has already been verified`, 400).
  - Verifying a `REJECTED` payment is blocked (line 410).
  - Payment rejection updates reservation to `REJECTED` (line 595), which releases inventory immediately because overlapping availability checks only block on `CONFIRMED`, `PENDING_VERIFICATION`, `CHECKED_IN`, and active `PENDING_PAYMENT`.

### 3.2 Platform Fee Enforcement
- **Fee Calculation**:
  - In `reservation.service.ts` (line 451): `const platformFeeAmount = bookingType === BookingType.ONLINE ? 100.0 : 0.0;`
  - Online reservations are snapshotted with exactly 100.00 ETB. Manual (`WALK_IN`, `PHONE`) reservations have 0.00 ETB fee.
- **Creation Condition**:
  - In `payment.service.ts` (lines 461–481) and `reservation.service.ts` (lines 871–890), `PlatformFeeRecord` is created **only** when an `ONLINE` reservation reaches `CONFIRMED`.
  - Idempotency is enforced both in application code (`if (!existingFee)`) and at the database schema level (`@unique([reservationId])`).
- **Fee Settlement Endpoint**:
  - **Defect confirmed**: There is currently no controller, service method, or route for Super Admin to record hotel fee settlements or transition `PlatformFeeRecord.status` from `PENDING` to `PAID` / `WAIVED`.

---

## 4. Verification of File Upload Security

### 4.1 Payment Receipts Privacy
- **Stage 20 Claim**: *"Public access – static files served via express.static('uploads') in index.ts. All uploaded files are publicly reachable."*
- **Code Reality**: In `backend/src/app.ts` (lines 41–50):
  ```typescript
  // Protect private payment receipts from unrestricted static exposure
  app.use('/uploads/receipts', (_req, res) => {
    res.status(403).json({
      success: false,
      message: 'Access denied: receipt files are private and require authorization',
    });
  });

  // Static files for public uploaded images (hotel and room photos)
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));
  ```
  Direct HTTP access to `/uploads/receipts/*` is explicitly blocked with a 403 Forbidden handler mounted before `express.static`.
- Private receipt files are accessible **only** via `GET /api/hotels/:hotelId/payments/:id/receipt` (in `payment.routes.ts` line 46), which requires:
  1. `authenticate` middleware.
  2. `requireHotelTenant` middleware.
  3. `requirePermission(StaffPermission.VIEW_PAYMENTS)`.
  4. Database check verifying payment belongs to the manager/staff member's assigned hotel.

### 4.2 File Validation and Sanitization
- **Payment Receipts (`PaymentService.submitPaymentProof`)**:
  - Max size: 5 MB (Multer and code check at line 264).
  - Magic bytes binary signature validation: `validateUploadedFileSignature` (lines 24–74) checks initial byte headers for JPEG (`FF D8 FF`), PNG (`89 50 4E 47 0D 0A 1A 0A`), PDF (`%PDF-`), and WEBP (`RIFF....WEBP`).
  - Filename sanitized using `crypto.randomUUID()` with detected extension.
  - Orphan cleanup: Lines 369–373 catch database transaction errors and unlink the uploaded file from disk.
- **Hotel & Room Images (`HotelService.addHotelImage`, `InventoryService.addRoomImage`)**:
  - **Defect confirmed**: Unlike payment receipts, hotel and room image upload methods only validate `file.mimetype` (client-provided header string) and do **not** run `validateUploadedFileSignature`.
  - **Defect confirmed**: Neither hotel image nor room image creation cleans up disk files if the database insert fails.

---

## 5. Verification of Authentication, RBAC, and Tenant Isolation

- **Password Security**:
  - Hashed with `bcryptjs` with 10 salt rounds (`AuthService.registerGuest` line 147; `AuthService.createHotelManager` line 178).
  - Comparison via `bcrypt.compare` (line 79).
- **JWT & Cookies**:
  - Access token expires in 15 minutes (`TokenUtil.generateTokens` line 33).
  - Refresh token expires in 7 days (line 43).
  - Cookies set with `httpOnly: true`, `path: '/'`, `sameSite: 'lax'`, and `secure: isProduction` (`TokenUtil.setAuthCookies` lines 62–81). In production, cookies are HTTPS-only.
- **Refresh Token Revocation**:
  - **Defect confirmed**: JWT refresh tokens are stateless. `AuthService.refresh` (lines 99–130) verifies cryptographic signature and user active status, but does not check a token revocation list or database token store. A stolen refresh token cannot be revoked before 7 days without disabling the user account.
- **Tenant Isolation**:
  - `requireHotelTenant` (`tenant.middleware.ts` lines 16–77):
    - Rejects `GUEST` users (line 39).
    - Checks `req.user.hotelId` exists (line 49).
    - Prevents IDOR by verifying route `:hotelId` strictly matches `req.user.hotelId` (lines 59–72).
    - Sets `req.hotelId = req.user.hotelId` as trusted source of truth.
- **Login Rate Limiting**:
  - Stage 20 claimed: *"No rate limiting on login endpoint beyond global limiter."*
  - **Code Reality**: In `backend/src/routes/auth.routes.ts` (lines 9–26), a dedicated `loginRateLimiter` restricts login attempts to **10 requests per 15 minutes per IP**.
- **CSRF Protection**:
  - **Defect confirmed**: While `sameSite: 'lax'` cookies mitigate basic cross-site POST attacks in modern browsers, no CSRF token validation middleware is implemented for state-changing endpoints.

---

## 6. Git and Environment Security Audit

- **Git Tracking of `.env`**:
  - Stage 20 claimed: *".env file is tracked in the repo (contains DB URL, JWT secrets). backend/.env CRITICAL"*
  - **Evidence check**:
    1. `git ls-files backend/.env`: **Returned empty** (file is NOT tracked).
    2. `.gitignore`: Explicitly contains `backend/.env` on line 18.
    3. `git log --all --full-history -- "backend/.env"`: **Returned 0 commits**. The file was never committed to repository history.
- **Environment Example (`backend/.env.example`)**:
  - Verified: contains only standard placeholders (`db_user`, `db_password`, `your_jwt_access_secret...`). No secrets exposed.
- **Fallback Secrets in Configuration**:
  - **Defect confirmed**: In `backend/src/config/env.ts` (lines 18–25), `JWT_SECRET` and `JWT_REFRESH_SECRET` specify fallback defaults:
    `default('supersecret_jwt_access_key_jimma_dev_2026')`
    If environment variables are omitted in production, the application starts with predictable default secrets instead of failing validation.

---

## 7. Verification of the Test Environment

### 7.1 Why Stage 20's Test Command Failed
- Stage 20 ran `npm test --silent` from the workspace root directory (`C:\Users\Amaye\Desktop\Jimma_Accommodation_Platform`), where **no `package.json` exists**.
- `npm` immediately exited with code 1.
- Stage 20 mistakenly concluded that Vitest was missing from PATH or that the build was broken.

### 7.2 Actual Test Execution Output
Executing `npm test` inside `backend/` runs `vitest run` and completes with **0 failures**:

```
 RUN  v5.1.1 C:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend

 ✓ src/__tests__/payment.test.ts (16 tests)
 ✓ src/__tests__/reservation-audit-additional.test.ts (10 tests)
 ✓ src/__tests__/auth.test.ts (14 tests)
 ✓ src/__tests__/hotel-inventory.test.ts (20 tests)
 ✓ src/__tests__/reservation-engine.test.ts (16 tests)
 ✓ src/__tests__/app.test.ts (4 tests)

 Test Files  6 passed (6)
      Tests  80 passed (80)
   Duration  8.90s
```

- **Nature of Tests**:
  - Stage 20 claimed tests run against the shadow MySQL database.
  - **Code Reality**: All 6 test files use Vitest mocks (`vi.spyOn(prisma..., ...)`). They test application routing, controller validation, middleware, error handling, and business logic against mocked Prisma client methods.
  - **Integration Gap**: There are currently no automated concurrency stress tests running against a live MySQL database testing simultaneous lock contention.

---

## 8. Detailed Matrix of Findings

| Finding ID | File & Line Range | Observed Implementation | Expected Implementation | Result | Risk | Evidence / Verification Method | Recommended Correction |
|---|---|---|---|---|---|---|---|
| **F-01** | `config/env.ts` (L18–25) | `JWT_SECRET` and `JWT_REFRESH_SECRET` have default dev fallback strings. | Production should refuse to start without explicitly provided secrets. | **NEEDS CORRECTION** | **HIGH** | Static inspection of Zod schema. | Require secrets without default when `NODE_ENV === 'production'`. |
| **F-02** | `hotel.service.ts` (L190–195), `inventory.service.ts` (L183–195) | Only client-provided `file.mimetype` is checked. Magic bytes not inspected. | Image binary content signatures should be validated. | **NEEDS CORRECTION** | **MEDIUM** | Code inspection; comparison with `payment.service.ts`. | Use `validateUploadedFileSignature` for hotel/room images. |
| **F-03** | `hotel.service.ts` (L204–215), `inventory.service.ts` (L214–225) | Uploaded image is not deleted if DB transaction fails. | Orphan files should be unlinked on failure. | **NEEDS CORRECTION** | **LOW** | Code inspection; missing `try/catch` around transaction. | Add `try/catch` around transaction to delete uploaded file on error. |
| **F-04** | `services/auth.service.ts` (L99–130) | Refresh tokens are verified purely cryptographically without revocation check. | Ability to revoke refresh tokens before 7-day expiry. | **NOT IMPLEMENTED** | **MEDIUM** | Code inspection of `refresh` method. | Store active refresh token hashes or token versions in DB. |
| **F-05** | Platform Fee Settlement | No route or controller exists to settle `PlatformFeeRecord` entries. | Super Admin fee settlement API (`PATCH /api/admin/platform-fees/:id/settle`). | **NOT IMPLEMENTED** | **MEDIUM** | Search across routes and controllers. | Implement Super Admin settlement endpoint. |
| **F-06** | `app.ts` | CSRF protection relies solely on `sameSite: 'lax'`. | Explicit CSRF protection for cookie-based state-changing requests. | **NOT IMPLEMENTED** | **LOW** | Code inspection of Express middleware chain. | Implement double-submit CSRF cookie or token middleware. |
| **F-07** | `reservation.service.ts` (L124) | Entire-room availability: `!hasEntireRoomBooking && roomAllocations.length === 0`. | Entire room must not be available if any bed or room booking exists. | **VERIFIED** | **NONE** | Business rule and logic analysis. | No correction needed. Stage 20 finding was invalid. |
| **F-08** | `payment.service.ts` (L200) | `account.hotelId !== reservation.hotelId` check. | Payment account must belong to reservation's hotel. | **VERIFIED** | **NONE** | Line 200 in `payment.service.ts`. | No correction needed. Stage 20 finding was invalid. |
| **F-09** | `app.ts` (L42–47) | `/uploads/receipts` explicitly blocked with 403 Forbidden handler. | Receipts must not be statically accessible. | **VERIFIED** | **NONE** | Lines 42–47 in `app.ts`. | No correction needed. Stage 20 finding was invalid. |
| **F-10** | `backend/.env` | File is untracked and in `.gitignore`. | `.env` must not be tracked in Git. | **VERIFIED** | **NONE** | `git ls-files backend/.env` returned empty; 0 commits in git history. | No correction needed. Stage 20 finding was invalid. |
| **F-11** | Test Suite | 80 tests passing in 6 test files. | Test suite should run and pass. | **VERIFIED** | **NONE** | `npm test` exit code 0, 80 passed. | No correction needed. Stage 20 finding was invalid. |

---

## 9. Final Status

### 1. Confirmed Defects
1. **Fallback JWT Secrets**: `backend/src/config/env.ts` allows fallback defaults for `JWT_SECRET` and `JWT_REFRESH_SECRET`.
2. **Missing Binary Signature Validation on Hotel/Room Images**: `HotelService.addHotelImage` and `InventoryService.addRoomImage` rely only on client-provided MIME strings.
3. **Missing Image Cleanup on Failure**: Image files are not unlinked if the database transaction fails.
4. **Stateless Refresh Tokens**: No server-side refresh token revocation mechanism exists.
5. **Missing Super Admin Fee Settlement API**: No endpoint exists to record fee settlements for `PlatformFeeRecord`.
6. **No Live DB Concurrency Tests**: Existing tests mock Prisma; live MySQL concurrency integration tests are absent.

### 2. Incorrect / Unsupported Findings from Stage 20
1. **`.env` Tracked in Git**: Stage 20 claimed `.env` was tracked. Verified fact: `git ls-files backend/.env` is empty, `.env` is ignored in `.gitignore`, and Git history contains zero commits of `.env`.
2. **Entire-Room Availability Bug**: Stage 20 claimed `roomAllocations.length === 0` was defective. Verified fact: an entire room is available if and only if zero beds and zero full-room allocations exist. The code correctly enforces this.
3. **Missing Payment Account Hotel Check**: Stage 20 claimed this check was missing. Verified fact: line 200 of `payment.service.ts` explicitly validates `account.hotelId === reservation.hotelId`.
4. **Public Receipt Exposure**: Stage 20 claimed receipts were served statically. Verified fact: `app.ts` lines 42–47 explicitly intercepts `/uploads/receipts` with a 403 Forbidden handler.
5. **Test Suite Failure**: Stage 20 claimed tests failed and Vitest was missing. Verified fact: command was run in the wrong folder. In `backend/`, all 80 tests pass with exit code 0.
6. **Login Rate Limiter Missing**: Stage 20 claimed no dedicated login limiter existed. Verified fact: `loginRateLimiter` is present in `auth.routes.ts` (lines 10–23).

### 3. Unverified Findings
- Concurrency behavior under extreme simultaneous load on live MySQL 8.0.46 (existing test suite uses Prisma mocks).

### 4. Critical Security Risks
- None categorized as CRITICAL. High-risk item is **F-01** (fallback default JWT secrets if environment variables are omitted in production).

### 5. Tests Successfully Executed
- Test Runner: `vitest run`
- Test Files Executed: 6 (`app.test.ts`, `auth.test.ts`, `hotel-inventory.test.ts`, `payment.test.ts`, `reservation-audit-additional.test.ts`, `reservation-engine.test.ts`).
- Total Tests: **80 passed, 0 failed, 0 skipped**.
- TypeScript Build: `tsc` completed with **0 errors**.

### 6. Recommended Remediation Order
1. **Step 1 (Security Configuration)**: Update `envSchema` in `config/env.ts` to mandate `JWT_SECRET` and `JWT_REFRESH_SECRET` in production without defaults.
2. **Step 2 (Upload Security)**: Apply `validateUploadedFileSignature` and failure cleanup (`try/catch`) to hotel and room image uploads.
3. **Step 3 (Platform Fee Settlement)**: Implement Super Admin settlement route (`PATCH /api/admin/platform-fees/:id/settle`) and service method.
4. **Step 4 (Session Management)**: Add database-backed refresh token tracking or user `tokenVersion` for instantaneous session revocation.
5. **Step 5 (Integration Testing)**: Add a dedicated integration test suite verifying pessimistic row locking on MySQL 8.0.46 under concurrent requests.
