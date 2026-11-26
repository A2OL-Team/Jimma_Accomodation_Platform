# Stage 21 — Security Hardening and Financial Integrity Remediation Report

**Platform**: Jimma Accommodation Reservation Platform  
**Target Environment**: Production / MySQL 8.0.46 / Node.js 20+ / Express 5 / Prisma 6.19.3  
**Status**: Phase 1, Phase 2 & Phase 3 Completed (Awaiting Approval for Phase 4)

---

## Phase 1 — Production Security Configuration (F-01)

### 1. Objective & Changes Implemented
Remediated vulnerability **F-01** (hardcoded fallback secrets in configuration) by enforcing strict environment validation rules in `backend/src/config/env.ts`:
1. **Mandatory Production Secrets**: When `NODE_ENV === 'production'`, `JWT_SECRET` and `JWT_REFRESH_SECRET` are strictly required via environment variables. Omitting either halts process startup immediately with exit code 1.
2. **Secret Strength Validation**: In production, secrets must be at least 32 characters long.
3. **Rejection of Predictable / Default Values**: In production, Zod validation rejects default dev secrets, template placeholders, and dictionary values (e.g., `supersecret_jwt_access_key_jimma_dev_2026`, `your_jwt_access_secret_minimum_32_characters_long`, `changeme`, `secret`, etc.).
4. **Secret Separation**: Enforced that `JWT_SECRET` and `JWT_REFRESH_SECRET` must not be identical, preventing token confusion attacks between access and refresh scopes.
5. **Safe Development Defaults**: Local development and test environments (`NODE_ENV !== 'production'`) gracefully retain local fallback defaults when variables are omitted, while still validating minimum length (16+ chars) if custom values are provided.
6. **Log Sanitation**: Error reporting formats issue paths and messages without ever interpolating or printing secret values or environment variables.
7. **Documentation & Example Templates**: Updated `backend/.env.example` with clear instructions on generating 64-character random secrets (e.g. `openssl rand -hex 32`) and safe placeholder definitions.

### 2. Files Modified (Phase 1)
- `backend/src/config/env.ts`: Zod schema with production constraints and safe error mapping.
- `backend/.env.example`: Safe production configuration examples.
- `backend/src/__tests__/env-security.test.ts`: 10 automated unit tests.

---

## Phase 2 — Secure Image Upload Validation (F-02)

### 1. Objective & Changes Implemented
Remediated vulnerability **F-02** (untrusted client-provided MIME types and lack of binary content inspection on hotel and room images):
1. **Magic-Byte Binary Signature Validation**:
   - Created centralized utility `backend/src/utils/file-validation.util.ts` (`validateFileContent`).
   - Inspects the raw binary buffers of uploaded files for authentic magic byte sequences:
     - JPEG: `FF D8 FF`
     - PNG: `89 50 4E 47 0D 0A 1A 0A`
     - WebP: `RIFF....WEBP`
     - PDF: `%PDF-` (strictly allowed for payment receipts; rejected for hotel and room photos).
2. **Strict Media Type Restrictions**:
   - Hotel and room image uploads (`HotelService.addHotelImage`, `InventoryService.addRoomImage`) permit **only** JPEG, PNG, and WebP.
   - Non-image files (including PDFs, executables, scripts, and archives) are rejected with HTTP 400.
3. **Explicit Executable & Script Rejection**:
   - Explicitly detects and rejects Windows PE executables/DLLs (`MZ` header: `4D 5A`), Linux ELF binaries (`\x7FELF`: `7F 45 4C 46`), shell scripts (`#!`), and text files containing `<?php`, `<script`, `<html`, or `<!doctype`.
4. **MIME/Content Mismatch Protection**:
   - Rejects files where client-reported `file.mimetype` contradicts the actual detected binary content signature (e.g. a PNG or PDF disguised as `image/jpeg`).
5. **Server-Side Filename Randomization**:
   - Discards all client-provided original filenames and path components.
   - Generates random server-side filenames via `crypto.randomUUID()` with the trusted detected extension (e.g. `hotel_1732200000000_<uuid>.jpg`, `room_1732200000000_<uuid>.png`).
6. **Preservation of Payment Receipt Privacy & Validation**:
   - Updated `PaymentService.validateUploadedFileSignature` to delegate to `validateFileContent` with `allowPdf: true`.
   - Existing payment receipt privacy controls (`app.use('/uploads/receipts', ...)` returning 403 Forbidden) remain untouched and fully active.
7. **Size Limit Enforcement**:
   - Enforced 5 MB upload limits in both Multer middleware and service business logic.

### 2. Files Modified (Phase 2)
- `backend/src/utils/file-validation.util.ts`: Centralized binary signature validator.
- `backend/src/services/hotel.service.ts`: Integrated binary signature validation and filename sanitization in `addHotelImage`.
- `backend/src/services/inventory.service.ts`: Integrated binary signature validation and filename sanitization in `addRoomImage`.
- `backend/src/routes/hotel-management.routes.ts`: Multer `fileFilter` for JPEG, PNG, and WebP.
- `backend/src/services/payment.service.ts`: Delegated `validateUploadedFileSignature` to centralized validator.
- `backend/src/__tests__/image-upload-security.test.ts`: 12 automated unit and integration tests.

---

## Phase 3 — File Cleanup and Transaction Safety (F-03)

### 1. Objective & Changes Implemented
Remediated vulnerability **F-03** (orphaned files upon transaction failure, missing image replacement safety, and lack of cross-record reference checking):
1. **Centralized Safe File Cleanup Utility (`backend/src/utils/file-cleanup.util.ts`)**:
   - `deleteOrphanedFile(storageKey)`: Deletes uncommitted files from disk immediately if a database operation fails.
   - `isStorageKeyReferenced(storageKey)`: Inspects `HotelImage`, `RoomImage`, and `Payment` tables to verify whether a file key is still referenced by any other database record.
   - `safeDeleteUnreferencedFile(storageKey)`: Checks `isStorageKeyReferenced`; if unreferenced, safely deletes the file. Catches missing files (`ENOENT`) or disk I/O errors gracefully and logs a non-fatal warning (`[Cleanup Warning]`) without throwing or interrupting the request.
2. **Transactional Upload Cleanup on Failure**:
   - In `HotelService.addHotelImage` and `InventoryService.addRoomImage`, wrapped database writes in `try/catch`. If the Prisma transaction fails, `deleteOrphanedFile` unlinks the newly uploaded file, leaving zero orphaned files on disk.
3. **Atomic Image Replacement Workflows**:
   - Implemented `HotelService.replaceHotelImage` and `InventoryService.replaceRoomImage`.
   - **Failure Safety**: When replacing an image, the old file on disk is preserved throughout the process. The new file is uploaded, and the database record is updated in a transaction. If the transaction fails, the new file is deleted, leaving the existing image intact.
   - **Post-Transaction Cleanup**: Only after the database update succeeds is the old image file deleted (via `safeDeleteUnreferencedFile`).
   - **Fault-Tolerant Deletion**: If deleting the old file from disk fails, the database update is not rolled back; instead, a safe cleanup warning is logged.
4. **Tenant Isolation Enforcement**:
   - Image replacement and deletion enforce strict tenant scoping (`where: { id: imageId, hotelId }` and room check `where: { id: roomId, hotelId }`). Attempting to replace or delete an image belonging to another hotel throws HTTP 404.
5. **API & Route Wiring**:
   - Exposed `PUT /api/hotels/:hotelId/images/:imageId` and `PUT /api/hotels/:hotelId/rooms/:roomId/images/:imageId` with authentication, tenant isolation, and staff permission checks.

---

### 2. Files Modified (Phase 3)

| File | Type of Change | Description |
|---|---|---|
| `backend/src/utils/file-cleanup.util.ts` | Added | Reference checking across tables, safe unreferenced file deletion, and orphaned file cleanup. |
| `backend/src/services/hotel.service.ts` | Modified | Added failure cleanup in `addHotelImage`, added `replaceHotelImage`, updated `deleteHotelImage` with reference checking. |
| `backend/src/services/inventory.service.ts` | Modified | Added failure cleanup in `addRoomImage`, added `replaceRoomImage`, updated `deleteRoomImage` with reference checking. |
| `backend/src/controllers/hotel-management.controller.ts` | Modified | Added `replaceHotelImage` controller endpoint. |
| `backend/src/controllers/inventory.controller.ts` | Modified | Added `replaceRoomImage` controller endpoint. |
| `backend/src/routes/hotel-management.routes.ts` | Modified | Wired `PUT /:hotelId/images/:imageId` and `PUT /:hotelId/rooms/:roomId/images/:imageId`. |
| `backend/src/__tests__/file-cleanup-transaction.test.ts` | Added | 16 automated tests covering reference checking, orphan cleanup, failed DB writes, replacement safety, cleanup warnings, and tenant isolation. |
| `backend/src/__tests__/hotel-inventory.test.ts` | Modified | Updated `should delete hotel image safely when owned by hotel` with mocks for reference check counts and storage deletion. |

---

### 3. Investigation & Resolution of Test Timeout in `hotel-inventory.test.ts`
- **Reported Error**: `TestTimeoutError: Test timed out in 5000ms` in `hotel-inventory.test.ts` -> `should delete hotel image safely when owned by hotel`.
- **Root Cause**:
  1. `hotel-inventory.test.ts` is an isolated unit test suite that mocks Prisma calls.
  2. The test originally mocked only `prisma.hotelImage.findFirst` and `prisma.hotelImage.delete`.
  3. When Phase 3 introduced `safeDeleteUnreferencedFile(image.storageKey)` in `HotelService.deleteHotelImage`, it called `isStorageKeyReferenced()`, which queried `count()` across `prisma.hotelImage`, `prisma.roomImage`, and `prisma.payment`.
  4. Because those `count()` methods and `storageProvider.delete()` were unmocked in `hotel-inventory.test.ts`, Prisma attempted real MySQL queries over the unestablished/parallel connection pool, blocking until the 5000ms test runner timeout triggered.
- **Fix Applied**:
  1. In `file-cleanup.util.ts`: Added a 2-second timeout guard to `isStorageKeyReferenced()` with a conservative fallback (`return true`), ensuring that database connection stalls or network delays never block HTTP requests or hang processes.
  2. In `hotel-inventory.test.ts`: Mocked `prisma.hotelImage.count`, `prisma.roomImage.count`, `prisma.payment.count`, and `storageProvider.delete`, aligning with the existing unit test mocking architecture.
- **Verification**:
  - Independent test run: Passed in 57ms.
  - Complete test suite: All 9 test files (118 tests) passed in 7.36s.
  - TypeScript compilation (`tsc --noEmit`): 0 errors.
  - Prisma validation (`prisma validate`): Valid.

---

### 3. Database Changes
- **None**: Phase 3 uses existing schema models (`HotelImage`, `RoomImage`, `Payment`). No schema changes or migrations were needed.

---

### 4. Tests Added & Execution Results

New test file: `backend/src/__tests__/file-cleanup-transaction.test.ts` (16 test scenarios):
1. `should correctly detect when a storageKey is still referenced in DB` (Passed)
2. `should correctly detect when a storageKey is not referenced in DB` (Passed)
3. `should preserve files that are still referenced and not call storage delete` (Passed)
4. `should safely delete unreferenced file when no DB records reference it` (Passed)
5. `should handle disk deletion failure gracefully without throwing` (Passed)
6. `should delete orphaned files without throwing even if storage delete errors` (Passed)
7. `should clean up the newly uploaded file if database insert fails` (Passed)
8. `should keep the uploaded file when database transaction succeeds` (Passed)
9. `should preserve old image on disk if DB replacement fails, deleting only the new file` (Passed)
10. `should delete old image only after successful DB update during replacement` (Passed)
11. `should complete replacement successfully even if old file deletion logs a warning` (Passed)
12. `should enforce tenant isolation and reject replacement of another hotels image` (Passed)
13. `should enforce tenant isolation and reject deletion of another hotels image` (Passed)
14. `should clean up the newly uploaded room image if database insert fails` (Passed)
15. `should preserve old room image if DB replacement fails and delete only the new file` (Passed)
16. `should enforce tenant isolation and reject room image deletion across hotels` (Passed)

#### Full Test Suite Result
```
 RUN  v5.1.1 C:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend

 ✓ src/__tests__/payment.test.ts (16 tests)
 ✓ src/__tests__/hotel-inventory.test.ts (20 tests)
 ✓ src/__tests__/auth.test.ts (14 tests)
 ✓ src/__tests__/file-cleanup-transaction.test.ts (16 tests)
 ✓ src/__tests__/reservation-engine.test.ts (16 tests)
 ✓ src/__tests__/reservation-audit-additional.test.ts (10 tests)
 ✓ src/__tests__/env-security.test.ts (10 tests)
 ✓ src/__tests__/image-upload-security.test.ts (12 tests)
 ✓ src/__tests__/app.test.ts (4 tests)

 Test Files  9 passed (9)
      Tests  118 passed (118)
   Duration  9.00s
```

---

### 5. TypeScript Compilation Result
Command: `npm run build` (`tsc`)
- Result: **0 errors** (Clean build).

---

### 6. Prisma Schema Status
Command: `npx prisma validate`
- Result: `The schema at prisma\schema.prisma is valid 🚀`

---

### 7. Remaining Risks & Next Phases
- **F-04 (Next — Phase 4)**: Refresh tokens are stateless and lack server-side revocation tracking.
- **F-05 (Phase 5)**: Missing Super Admin platform fee settlement endpoint.
- **F-06 (Phase 6)**: Live MySQL concurrency integration tests remain to be created on an isolated test database.

---

### 8. Phase 3 Assessment: READY
Phase 3 has been completed and verified. Transactional file cleanup and safe image replacement are fully enforced across all upload workflows. All 118 automated tests pass cleanly with 0 TypeScript compilation errors.
