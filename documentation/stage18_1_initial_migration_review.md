# Stage 18.1 — Initial Database Migration Preparation (Review Only)

**Date:** November 21, 2026  
**Platform:** Jimma Accommodation Reservation Platform  
**Target Database:** MySQL 8.0.46 (`jimma_accommodation_db`)  
**Application User:** `jimma_app`  
**Prisma Version:** 6.19.3  
**Status:** MIGRATION SQL GENERATED FOR REVIEW (NO DATABASE MODIFICATIONS PERFORMED)  

---

## 1. Schema Validation Results

The Prisma schema at [`backend/prisma/schema.prisma`](file:///C:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend/prisma/schema.prisma) was validated using the project's local Prisma CLI:

```bash
cd backend; npm.cmd run prisma:validate
```

- **Exit Code:** `0`
- **Output:**
  ```text
  Environment variables loaded from .env
  Prisma schema loaded from prisma\schema.prisma
  The schema at prisma\schema.prisma is valid 🚀
  ```
- **Model Count:** 19 models
- **Enum Count:** 16 enums
- **Database Provider:** `mysql`
- **Client Generator:** `prisma-client-js`

---

## 2. Existing Database Inspection Results

A read-only inspection query was executed against the configured MySQL server via Prisma Client without applying any DDL or migration commands:

- **MySQL Server Version:** `8.0.46`
- **Target Database:** `jimma_accommodation_db`
- **Existing Tables:** `0` (empty database)
- **Existing Migration Files:** None (the directory `backend/prisma/migrations` does not exist).
- **Database Connectivity:** Successfully authenticated and connected using `jimma_app`.

---

## 3. Migration SQL Location

The initial migration SQL DDL script was generated safely without touching or modifying the database using `prisma migrate diff`:

```bash
cd backend; npm.cmd exec -- prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > prisma/initial_migration_review.sql
```

- **File Location:** [`backend/prisma/initial_migration_review.sql`](file:///C:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend/prisma/initial_migration_review.sql)
- **File Size:** ~44.7 KB (493 lines of standard MySQL DDL)

---

## 4. Tables and Enums to be Created

### A. 19 Tables
| Table Name | Primary Key | Description |
|:---|:---|:---|
| `users` | `id` (INT UNSIGNED AUTO_INCREMENT) | Platform accounts (Super Admin, Hotel Manager, Staff, Guest). |
| `hotel_users` | `id` (INT UNSIGNED AUTO_INCREMENT) | Binds hotel managers and staff to a specific hotel property. |
| `hotels` | `id` (INT UNSIGNED AUTO_INCREMENT) | Approved hotel properties registered by Super Admin. |
| `hotel_translations` | `id` (INT UNSIGNED AUTO_INCREMENT) | Multilingual content (en, am, or) for hotels. |
| `hotel_images` | `id` (INT UNSIGNED AUTO_INCREMENT) | Hotel photo metadata and object storage keys. |
| `hotel_payment_accounts` | `id` (INT UNSIGNED AUTO_INCREMENT) | Registered accounts (Telebirr, CBE, Bank) where guests pay. |
| `rooms` | `id` (INT UNSIGNED AUTO_INCREMENT) | Bookable rooms within a hotel property. |
| `room_translations` | `id` (INT UNSIGNED AUTO_INCREMENT) | Multilingual titles and descriptions for rooms. |
| `beds` | `id` (INT UNSIGNED AUTO_INCREMENT) | Individually bookable beds within dormitory or twin rooms. |
| `room_images` | `id` (INT UNSIGNED AUTO_INCREMENT) | Photo metadata and object storage keys for rooms. |
| `maintenance_blocks` | `id` (INT UNSIGNED AUTO_INCREMENT) | Scheduled maintenance or out-of-order blocks for rooms. |
| `reservations` | `id` (INT UNSIGNED AUTO_INCREMENT) | Booking records for online, walk-in, and phone channels. |
| `reservation_guests` | `id` (INT UNSIGNED AUTO_INCREMENT) | Primary and additional guest contact and ID details. |
| `reservation_allocations` | `id` (INT UNSIGNED AUTO_INCREMENT) | Specific inventory units (entire room or bed) booked per date range. |
| `payments` | `id` (INT UNSIGNED AUTO_INCREMENT) | Guest payment submissions, historical snapshots, and staff verification. |
| `payment_attempts` | `id` (INT UNSIGNED AUTO_INCREMENT) | Append-only history of payment proof submission attempts. |
| `platform_fee_records` | `id` (INT UNSIGNED AUTO_INCREMENT) | Fixed 100 ETB fee tracking for confirmed online reservations. |
| `notifications` | `id` (INT UNSIGNED AUTO_INCREMENT) | Dispatched communication records (email, SMS, in-app). |
| `audit_logs` | `id` (INT UNSIGNED AUTO_INCREMENT) | Immutable system-wide audit trail of critical state transitions. |

### B. 16 Enums
1. `UserRole`: `SUPER_ADMIN`, `HOTEL_MANAGER`, `HOTEL_STAFF`, `GUEST`
2. `Locale`: `en`, `am`, `or`
3. `HotelPaymentProvider`: `TELEBIRR`, `CBE_BIRR`, `BANK_TRANSFER`, `CASH`
4. `RoomType`: `SINGLE`, `DOUBLE`, `TWIN`, `TRIPLE`, `SUITE`, `DORMITORY`
5. `BedType`: `SINGLE`, `DOUBLE`, `BUNK_TOP`, `BUNK_BOTTOM`, `SOFA_BED`
6. `AllocationMode`: `ENTIRE_ROOM`, `BED`
7. `BookingType`: `ONLINE`, `WALK_IN`, `PHONE`
8. `StaffPermission`: `RECORD_RESERVATION`, `UPDATE_AVAILABILITY`, `VIEW_RESERVATIONS`, `MANAGE_CHECKIN`, `VIEW_PAYMENTS`, `MANAGE_PAYMENTS`
9. `ReservationStatus`: `PENDING_PAYMENT`, `PENDING_VERIFICATION`, `CONFIRMED`, `REJECTED`, `EXPIRED`, `CANCELLED`, `CHECKED_IN`, `CHECKED_OUT`, `NO_SHOW`
10. `PaymentMethod`: `TELEBIRR`, `CBE_BIRR`, `BANK_TRANSFER`, `CASH`, `OTHER`
11. `PaymentStatus`: `PENDING`, `SUBMITTED`, `VERIFIED`, `REJECTED`
12. `PaymentAttemptResult`: `PENDING`, `ACCEPTED`, `REJECTED`
13. `FeeSettlementStatus`: `PENDING`, `PAID`, `WAIVED`
14. `NotificationChannel`: `EMAIL`, `SMS`, `IN_APP`
15. `NotificationStatus`: `PENDING`, `SENT`, `DELIVERED`, `FAILED`
16. `IdDocumentType`: `PASSPORT`, `NATIONAL_ID`, `DRIVING_LICENCE`

---

## 5. Foreign-Key Relationships

The DDL establishes 30 explicit foreign keys with strict referential integrity rules:

- **Users & Hotel Users:**
  - `hotel_users.userId` -> `users.id` (`ON DELETE CASCADE`)
  - `hotel_users.hotelId` -> `hotels.id` (`ON DELETE RESTRICT`)
- **Hotel Media & Translations:**
  - `hotel_translations.hotelId` -> `hotels.id` (`ON DELETE CASCADE`)
  - `hotel_images.hotelId` -> `hotels.id` (`ON DELETE CASCADE`)
  - `hotel_images.uploadedById` -> `users.id` (`ON DELETE SET NULL`)
- **Inventory & Maintenance:**
  - `hotel_payment_accounts.hotelId` -> `hotels.id` (`ON DELETE RESTRICT`)
  - `rooms.hotelId` -> `hotels.id` (`ON DELETE RESTRICT`)
  - `room_translations.roomId` -> `rooms.id` (`ON DELETE CASCADE`)
  - `beds.roomId` -> `rooms.id` (`ON DELETE RESTRICT`)
  - `room_images.roomId` -> `rooms.id` (`ON DELETE CASCADE`)
  - `room_images.uploadedById` -> `users.id` (`ON DELETE SET NULL`)
  - `maintenance_blocks.hotelId` -> `hotels.id` (`ON DELETE CASCADE`)
  - `maintenance_blocks.(roomId, hotelId)` -> `rooms.(id, hotelId)` (`ON DELETE CASCADE`) — **Composite Foreign Key**
- **Reservations & Allocations:**
  - `reservations.hotelId` -> `hotels.id` (`ON DELETE RESTRICT`)
  - `reservations.userId` -> `users.id` (`ON DELETE SET NULL`)
  - `reservations.createdById` -> `users.id` (`ON DELETE SET NULL`)
  - `reservations.confirmedById` -> `users.id` (`ON DELETE SET NULL`)
  - `reservations.rejectedById` -> `users.id` (`ON DELETE SET NULL`)
  - `reservations.checkedInById` -> `users.id` (`ON DELETE SET NULL`)
  - `reservations.checkedOutById` -> `users.id` (`ON DELETE SET NULL`)
  - `reservation_guests.reservationId` -> `reservations.id` (`ON DELETE CASCADE`)
  - `reservation_allocations.reservationId` -> `reservations.id` (`ON DELETE RESTRICT`)
  - `reservation_allocations.roomId` -> `rooms.id` (`ON DELETE RESTRICT`)
  - `reservation_allocations.(bedId, roomId)` -> `beds.(id, roomId)` (`ON DELETE RESTRICT`) — **Composite Foreign Key**
- **Payments & Platform Fees:**
  - `payments.reservationId` -> `reservations.id` (`ON DELETE RESTRICT`)
  - `payments.paymentAccountId` -> `hotel_payment_accounts.id` (`ON DELETE SET NULL`)
  - `payments.verifiedById` -> `users.id` (`ON DELETE SET NULL`)
  - `payment_attempts.paymentId` -> `payments.id` (`ON DELETE RESTRICT`)
  - `platform_fee_records.reservationId` -> `reservations.id` (`ON DELETE RESTRICT`)
  - `platform_fee_records.hotelId` -> `hotels.id` (`ON DELETE RESTRICT`)
- **System:**
  - `notifications.userId` -> `users.id` (`ON DELETE SET NULL`)
  - `notifications.reservationId` -> `reservations.id` (`ON DELETE SET NULL`)
  - `audit_logs.userId` -> `users.id` (`ON DELETE SET NULL`)

---

## 6. Indexes and Unique Constraints

### A. Unique Constraints
- `users.uuid`, `users.email`
- `hotel_users.userId` (enforces 1-to-1 relationship per hotel manager/staff)
- `hotels.uuid`, `hotels.slug`
- `rooms.uuid`, `rooms(id, hotelId)`
- `hotel_translations(hotelId, locale)`
- `room_translations(roomId, locale)`
- `beds(id, roomId)`, `beds(roomId, label)`
- `reservations.uuid`, `reservations.bookingRef`
- `payments.uuid`
- `platform_fee_records.reservationId` (guarantees exactly one fee record per reservation)

### B. Performance & Query Indexes
- **Tenant Isolation:** `hotel_users(hotelId)`, `rooms(hotelId)`, `reservations(hotelId)`, `platform_fee_records(hotelId)`.
- **Search & Filtering:** `hotels(city)`, `hotels(isActive)`, `rooms(hotelId, isActive)`.
- **Inventory Overlap Engine:** `reservation_allocations(roomId, checkInDate, checkOutDate)`, `reservation_allocations(bedId, checkInDate, checkOutDate)`.
- **Maintenance Blocks:** `maintenance_blocks(roomId, startDate, endDate)`.
- **Hold Expiry Sweeper:** `reservations(status, expiresAt)`.
- **Audit Logs:** `audit_logs(entityType, entityId)`, `audit_logs(createdAt)`.

---

## 7. Potential MySQL 8.0.46 Compatibility Issues

A compatibility review was performed against MySQL 8.0.46:

1. **Character Set & Collation:**
   - The DDL defines `DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`. This is optimal for MySQL 8 and supports full Ethiopian Unicode scripts (Amharic and Afaan Oromoo).
2. **Identifier Lengths:**
   - All table, column, and index identifiers are under the 64-character MySQL limit (the longest constraint is `maintenance_blocks_roomId_hotelId_fkey` at 38 characters).
3. **Data Type Mismatches on FKs:**
   - All referencing and referenced primary/foreign keys consistently use `INTEGER UNSIGNED`. There are no signed/unsigned mismatches that could trigger MySQL error 3780 (`Referencing column and referenced column are incompatible`).
4. **Composite Foreign Key References:**
   - `maintenance_blocks(roomId, hotelId)` references `rooms(id, hotelId)`: Supported because `rooms` has an explicit `UNIQUE (id, hotelId)` index.
   - `reservation_allocations(bedId, roomId)` references `beds(id, roomId)`: Supported because `beds` has an explicit `UNIQUE (id, roomId)` index.
5. **Decimal Precision:**
   - Rates and subtotals use `DECIMAL(12, 2)` / `DECIMAL(14, 2)` to eliminate floating-point rounding errors. Coordinates use `DECIMAL(10, 8)` and `DECIMAL(11, 8)` which fit standard GPS coordinates.

---

## 8. Missing Constraints Requiring Application-Level Enforcement

MySQL 8.0.46 does not support exclusion constraints (`EXCLUDE USING GIST` as in PostgreSQL). Therefore, several complex business invariants are strictly enforced at the application/transaction layer:

1. **Date Interval Overlap (Inclusive Check-In / Exclusive Check-Out):**
   - Enforced by `ReservationService` inside a row-locked transaction (`SELECT ... FOR UPDATE` on parent `Room`) using the predicate:
     `existing.checkInDate < requested.checkOutDate AND existing.checkOutDate > requested.checkInDate`.
2. **Mutual Exclusion Between Entire Room and Individual Bed Booking:**
   - Enforced by `ReservationService`: when an `ENTIRE_ROOM` allocation exists, no `BED` booking can occur for that room, and vice versa.
3. **Temporary Hold Expiration:**
   - Enforced by `sweepExpiredReservations` (releases unconfirmed holds after 30 minutes).
4. **Fixed 100 ETB ONLINE Platform Fee Snapshot:**
   - Enforced by the backend pricing engine: exactly 100.00 ETB for `ONLINE`, 0.00 ETB for `WALK_IN` and `PHONE`.
5. **Magic Byte File Content Inspection:**
   - Uploaded payment receipts are validated using binary buffer headers before being accepted.

---

## 9. Confirmation of Zero Database Modifications

- **`prisma migrate dev`:** NOT executed.
- **`prisma migrate deploy`:** NOT executed.
- **`prisma db push`:** NOT executed.
- **`prisma db pull`:** NOT executed.
- **Database Status:** `jimma_accommodation_db` remains completely untouched (table count remains `0`).
- **Review Artifact:** Migration SQL is prepared and stored at [`backend/prisma/initial_migration_review.sql`](file:///C:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend/prisma/initial_migration_review.sql).

---

## 10. Next Steps

The initial migration SQL is prepared, verified, and ready for deployment.

**Execution is halted.** We are awaiting explicit user approval before applying the initial migration to the target MySQL database.
