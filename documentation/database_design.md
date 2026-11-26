# Database Design Document
## Jimma Accommodation Reservation Platform

> **Source of Truth:** `backend/prisma/schema.prisma`  
> **Database Engine:** MySQL 8.0.46 (InnoDB)  
> **ORM:** Prisma 6.19.3  
> **Character Set & Collation:** `utf8mb4` / `utf8mb4_unicode_ci`  
> **Location:** `documentation/database_design.md` (Project Root)  
> **Model Count:** 19 Relational Models, 16 Enumerations  
> **Document Status:** Authoritative Technical Specification  

---

## 1. Architectural Principles & Enforcement Boundaries

```mermaid
flowchart TD
    subgraph DB ["Database Engine Enforced (MySQL 8 / Prisma)"]
        PK[Primary Keys & UUIDs]
        FK[Foreign Keys with explicit onDelete policies]
        CFK["Composite Foreign Keys ([bedId, roomId], [roomId, hotelId])"]
        UQ[Unique Constraints & Composite Unique Keys]
        IDX[Performance & Composite Lookup Indexes]
    end

    subgraph APP ["Application Layer Enforced"]
        LOCK["Exclusive Row Lock (SELECT … FOR UPDATE on Room)"]
        OVR["Inventory Overlap Conflict Queries"]
        EXP["Real-time expiresAt evaluation (NULL = non-blocking)"]
        CRON["Idempotent Background Workers (hold expiry, cleanup)"]
        ISO["Hotel Data Isolation (hotelId extracted from JWT / session)"]
        AUTH["Role & Permission Validation (GUEST guard, MANAGE_PAYMENTS guard)"]
        FEE["Atomic PlatformFeeRecord creation on CONFIRMED (ONLINE only)"]
        SNAP["Financial Snapshot Immutability Protections"]
    end

    DB --> APP
```

### 1.1 Enforcement Boundary Classification

| Classification | Mechanism | Responsibilities |
|---|---|---|
| **Database-Enforced** | MySQL 8 Engine & Prisma DDL | - Composite FK `(bedId, roomId)` physically guarantees an allocated bed belongs to the specified room.<br>- Composite FK `(roomId, hotelId)` physically guarantees a maintenance block belongs to the correct hotel.<br>- `onDelete: Restrict` prevents cascading deletion of hotels with active bookings, rooms, or platform fee records.<br>- Unique index `(reservationId)` on `PlatformFeeRecord` strictly prevents duplicate fee obligations for any reservation.<br>- Unique indexes prevent duplicate hotel slugs, active bed labels within a room, and duplicate user emails. |
| **Application-Enforced** | Transactional Services & Backend Middleware | - Room-level exclusive row locking (`SELECT id FROM rooms WHERE id = :roomId FOR UPDATE`).<br>- Cross-hotel allocation check (`Reservation.hotelId == Room.hotelId`).<br>- Real-time `expiresAt` evaluation in availability queries (treating `NULL` or past timestamps as non-blocking).<br>- Distinct expiration workflows: `PENDING_PAYMENT` holds expire at `expiresAt`; `PENDING_VERIFICATION` timeout or rejection transitions to `REJECTED` (releasing inventory immediately, recording rejection timestamp and reason).<br>- Inventory released immediately on `REJECTED`, `EXPIRED`, `CANCELLED`, `CHECKED_OUT`, and `NO_SHOW` transitions.<br>- **Hotel Data Isolation**: Backend middleware extracts `hotelId` strictly from the authenticated user's `HotelUser` record, guaranteeing managers/staff never access or mutate other hotels' data.<br>- **Role Integrity Guard**: Disallows assigning `HotelUser` records to users with `GUEST` or `SUPER_ADMIN` roles.<br>- **Payment Permission Guard**: Disallows users lacking `MANAGE_PAYMENTS` from verifying or rejecting payments (`VIEW_PAYMENTS` grants read-only access).<br>- **Atomic Platform Fee Record Creation**: Transactional creation of `PlatformFeeRecord` (status = `PENDING`, `feeAmount = 100.00 ETB`) atomically when an `ONLINE` reservation transitions to `CONFIRMED`. No fee records are created for `WALK_IN` or `PHONE` bookings, or for reservations that expire, are rejected, or cancel before confirmation.<br>- **Financial Snapshot Protection**: Strict immutability of `accommodationSubtotal`, `platformFeeAmount`, and `totalAmount` post-creation; audited logging of any administrative adjustment. |

> [!IMPORTANT]
> **No automated refund workflow exists in this release.** Payment disputes and exceptional adjustments must be resolved manually between hotel, guest, and platform administration. There is no `Refund` model, and neither `REFUND_PENDING` nor `REFUNDED` statuses exist in the reservation lifecycle.

---

## 2. Enumerations (16 Enums)

The schema defines exactly **16 distinct enums** covering all platform operational domains:

| # | Enum | Values | Semantic Scope |
|---|---|---|---|
| 1 | `UserRole` | `SUPER_ADMIN`, `HOTEL_MANAGER`, `HOTEL_STAFF`, `GUEST` | Platform access tier. |
| 2 | `Locale` | `en`, `am`, `or` | Supported multilingual translations: English, Amharic, Afaan Oromoo. |
| 3 | `HotelPaymentProvider` | `TELEBIRR`, `CBE_BIRR`, `BANK_TRANSFER`, `CASH` | Direct guest-to-hotel payment rails. |
| 4 | `RoomType` | `SINGLE`, `DOUBLE`, `TWIN`, `TRIPLE`, `SUITE`, `DORMITORY` | Physical classification of hotel rooms. |
| 5 | `BedType` | `SINGLE`, `DOUBLE`, `BUNK_TOP`, `BUNK_BOTTOM`, `SOFA_BED` | Physical classification of individual beds. |
| 6 | `AllocationMode` | `ENTIRE_ROOM`, `BED` | Unit of inventory reserved per allocation. |
| 7 | `BookingType` | `ONLINE`, `WALK_IN`, `PHONE` | Reservation channel. `ONLINE` incurs 100 ETB platform fee; `WALK_IN` and `PHONE` incur 0 ETB platform fee. |
| 8 | `StaffPermission` | `RECORD_RESERVATION`, `UPDATE_AVAILABILITY`, `VIEW_RESERVATIONS`, `MANAGE_CHECKIN`, `VIEW_PAYMENTS`, `MANAGE_PAYMENTS` | Granular hotel staff permissions assigned by hotel managers. `VIEW_PAYMENTS` allows read-only viewing; `MANAGE_PAYMENTS` allows verifying or rejecting guest payments. |
| 9 | `ReservationStatus` | `PENDING_PAYMENT`, `PENDING_VERIFICATION`, `CONFIRMED`, `REJECTED`, `EXPIRED`, `CANCELLED`, `CHECKED_IN`, `CHECKED_OUT`, `NO_SHOW` | 9-state reservation lifecycle separating financial verification from hotel confirmation. |
| 10 | `PaymentMethod` | `TELEBIRR`, `CBE_BIRR`, `BANK_TRANSFER`, `CASH`, `OTHER` | Payment rail reported by guest. |
| 11 | `PaymentStatus` | `PENDING`, `SUBMITTED`, `VERIFIED`, `REJECTED` | Verification status of a guest payment submission. |
| 12 | `PaymentAttemptResult` | `PENDING`, `ACCEPTED`, `REJECTED` | Audit result of an individual payment submission attempt. |
| 13 | `FeeSettlementStatus` | `PENDING`, `PAID`, `WAIVED` | Platform fee settlement status for hotel-to-platform obligations. |
| 14 | `NotificationChannel` | `EMAIL`, `SMS`, `IN_APP` | Notification dispatch channel. |
| 15 | `NotificationStatus` | `PENDING`, `SENT`, `DELIVERED`, `FAILED` | Notification delivery status. |
| 16 | `IdDocumentType` | `PASSPORT`, `NATIONAL_ID`, `DRIVING_LICENCE` | Legal guest identification document types. |

> [!NOTE]
> `StaffPermission` values are stored as a JSON array in `HotelUser.permissions`. When `permissions` is `NULL`, the user has full hotel manager privileges.

---

## 3. Relational Models (19 Models)

### 3.1 Model Overview

```mermaid
erDiagram
    User ||--o| HotelUser : "linked to"
    HotelUser }o--|| Hotel : "belongs to"
    Hotel ||--o{ HotelTranslation : "has"
    Hotel ||--o{ HotelImage : "has"
    Hotel ||--o{ HotelPaymentAccount : "has"
    Hotel ||--o{ Room : "has"
    Hotel ||--o{ Reservation : "receives"
    Hotel ||--o{ MaintenanceBlock : "has"
    Hotel ||--o{ PlatformFeeRecord : "owes"
    Room ||--o{ RoomTranslation : "has"
    Room ||--o{ RoomImage : "has"
    Room ||--o{ Bed : "has"
    Room ||--o{ ReservationAllocation : "blocked by"
    Room ||--o{ MaintenanceBlock : "blocked by"
    Bed ||--o{ ReservationAllocation : "blocked by"
    Reservation ||--o{ ReservationGuest : "includes"
    Reservation ||--o{ ReservationAllocation : "has"
    Reservation ||--o{ Payment : "has"
    Reservation ||--o{ Notification : "triggers"
    Reservation ||--o| PlatformFeeRecord : "generates (ONLINE only)"
    Payment ||--o{ PaymentAttempt : "has"
    User ||--o{ Reservation : "makes/confirms/checks-in"
    User ||--o{ Notification : "receives"
    User ||--o{ AuditLog : "generates"
```

---

### 3.2 `users` — User

Platform user accounts. All roles (`SUPER_ADMIN`, `HOTEL_MANAGER`, `HOTEL_STAFF`, `GUEST`) share this table.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `uuid` | `CHAR(36)` UNIQUE | Public identifier (UUID v4) |
| `role` | `UserRole` | Default `GUEST` |
| `email` | `VARCHAR(191)` UNIQUE nullable | Required for registered guests and staff |
| `phone` | `VARCHAR(32)` nullable | Contact phone number |
| `passwordHash` | `VARCHAR(255)` nullable | Argon2id / bcrypt password hash |
| `firstName` | `VARCHAR(100)` nullable | Given name |
| `lastName` | `VARCHAR(100)` nullable | Family name |
| `locale` | `Locale` | Default `en` |
| `isActive` | `BOOLEAN` | Default `true` |
| `emailVerifiedAt` | `DATETIME` nullable | Verification timestamp |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |
| `deletedAt` | `DATETIME` nullable | Soft-delete timestamp |

**Indexes:** `email`, `phone`, `role`, `deletedAt`

**Relations:**
- `hotelUser HotelUser?` — Hotel association (strictly `HOTEL_MANAGER` or `HOTEL_STAFF`)
- `reservations Reservation[]` ("GuestReservations")
- `walkInReservations Reservation[]` ("StaffCreatedReservations")
- `confirmedReservations Reservation[]` ("ReservationConfirmer")
- `rejectedReservations Reservation[]` ("ReservationRejecter")
- `checkedInReservations Reservation[]` ("ReservationCheckInUser")
- `checkedOutReservations Reservation[]` ("ReservationCheckOutUser")
- `verifiedPayments Payment[]` ("PaymentVerifier")
- `uploadedHotelImages HotelImage[]`, `uploadedRoomImages RoomImage[]`
- `notifications Notification[]`, `auditLogs AuditLog[]`

---

### 3.3 `hotel_users` — HotelUser

Links a `HOTEL_MANAGER` or `HOTEL_STAFF` user to a specific hotel, enforcing strict hotel-level tenant isolation. A user may only be linked to at most one hotel (`userId` is UNIQUE).

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `userId` | `INT UNSIGNED` UNIQUE FK → `users.id` | `onDelete: Cascade` |
| `hotelId` | `INT UNSIGNED` FK → `hotels.id` | `onDelete: Restrict` |
| `permissions` | `JSON` nullable | Serialized array of `StaffPermission` values. `NULL` = full manager privileges |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |

**Index:** `hotelId`

> [!IMPORTANT]
> **Backend Security Validation**:
> 1. The backend API strictly prohibits linking any user with `role === 'GUEST'` or `role === 'SUPER_ADMIN'` to `HotelUser`. Only `HOTEL_MANAGER` and `HOTEL_STAFF` accounts may possess a `HotelUser` record.
> 2. Every hotel-facing endpoint resolves the acting hotel context strictly from the authenticated user's `HotelUser.hotelId`. Request payloads cannot override the target hotel ID.

---

### 3.4 `hotels` — Hotel

A registered hotel property. Must be approved by the Super Admin (`isApproved = true`) before appearing publicly to guests.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `uuid` | `CHAR(36)` UNIQUE | Public identifier |
| `name` | `VARCHAR(255)` | Canonical English fallback name |
| `slug` | `VARCHAR(255)` UNIQUE | URL slug |
| `city` | `VARCHAR(100)` | Primary city (e.g., Jimma) |
| `subCity` | `VARCHAR(100)` nullable | Municipal sub-city |
| `woreda` | `VARCHAR(100)` nullable | Administrative woreda |
| `latitude` | `DECIMAL(10,8)` nullable | Geographic latitude |
| `longitude` | `DECIMAL(11,8)` nullable | Geographic longitude |
| `starRating` | `TINYINT` nullable | Official star rating (1–5) |
| `contactPhone` | `VARCHAR(32)` nullable | Reception phone |
| `contactEmail` | `VARCHAR(191)` nullable | Operational contact email |
| `isActive` | `BOOLEAN` | Default `true` |
| `isApproved` | `BOOLEAN` | Default `false` — approved by Super Admin |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |
| `deletedAt` | `DATETIME` nullable | Soft-delete timestamp |

**Indexes:** `slug`, `city`, `isActive`, `deletedAt`

---

### 3.5 `hotel_translations` — HotelTranslation

Multilingual descriptive content for a hotel. Exactly one row per supported locale per hotel.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `hotelId` | `INT UNSIGNED` FK → `hotels.id` | `onDelete: Cascade` |
| `locale` | `Locale` | `en`, `am`, or `or` |
| `name` | `VARCHAR(255)` | Localized hotel name |
| `description` | `TEXT` nullable | Localized marketing/overview description |
| `addressText` | `VARCHAR(500)` nullable | Localized physical address directions |
| `amenities` | `TEXT` nullable | JSON array of translated amenity labels |

**Unique Key:** `(hotelId, locale)`

---

### 3.6 `hotel_images` — HotelImage

Image assets associated with a hotel property. Binary data is stored in S3-compatible object storage.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `hotelId` | `INT UNSIGNED` FK → `hotels.id` | `onDelete: Cascade` |
| `storageKey` | `VARCHAR(500)` | Object storage path key |
| `url` | `VARCHAR(1000)` | CDN or static URL |
| `altText` | `VARCHAR(255)` nullable | Accessibility description |
| `sortOrder` | `SMALLINT` | Default `0` |
| `isCover` | `BOOLEAN` | Default `false` |
| `uploadedById` | `INT UNSIGNED` FK → `users.id` nullable | `onDelete: SetNull` |
| `createdAt` | `DATETIME` | Default `now()` |

**Indexes:** `hotelId`, `(hotelId, isCover)`

---

### 3.7 `hotel_payment_accounts` — HotelPaymentAccount

Direct guest-to-hotel payment collection accounts (Telebirr, CBE Birr, Bank Transfer, Cash).

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `hotelId` | `INT UNSIGNED` FK → `hotels.id` | `onDelete: Restrict` |
| `provider` | `HotelPaymentProvider` | Rail provider |
| `accountName` | `VARCHAR(255)` | Registered account name |
| `accountNumber` | `VARCHAR(100)` | Account / merchant / phone number |
| `bankName` | `VARCHAR(100)` nullable | Required for `BANK_TRANSFER` |
| `isActive` | `BOOLEAN` | Default `true`. Deactivated accounts retained for historical audit |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |

**Indexes:** `hotelId`, `(hotelId, isActive)`

---

### 3.8 `rooms` — Room

A physical, bookable room within a hotel.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `uuid` | `CHAR(36)` UNIQUE | Public identifier |
| `hotelId` | `INT UNSIGNED` FK → `hotels.id` | `onDelete: Restrict` |
| `roomNumber` | `VARCHAR(20)` nullable | Physical door identifier (e.g. "101") |
| `roomType` | `RoomType` | Physical classification |
| `floor` | `SMALLINT` nullable | Building floor |
| `maxOccupancy` | `TINYINT` | Default `2` |
| `basePricePerNight` | `DECIMAL(12,2)` | Nightly rate for entire room |
| `allowBedBooking` | `BOOLEAN` | Default `false`. If true, individual beds may be reserved |
| `isActive` | `BOOLEAN` | Default `true` |
| `amenitiesJson` | `TEXT` nullable | JSON array of amenity codes |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |
| `deletedAt` | `DATETIME` nullable | Soft-delete timestamp |

**Composite Unique Key:** `(id, hotelId)` — enables composite FK from `MaintenanceBlock`  
**Indexes:** `hotelId`, `(hotelId, isActive)`, `deletedAt`

---

### 3.9 `room_translations` — RoomTranslation

Multilingual descriptive content for a room.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `roomId` | `INT UNSIGNED` FK → `rooms.id` | `onDelete: Cascade` |
| `locale` | `Locale` | `en`, `am`, or `or` |
| `name` | `VARCHAR(255)` | Localized room name |
| `description` | `TEXT` nullable | Localized room details |

**Unique Key:** `(roomId, locale)`

---

### 3.10 `beds` — Bed

Individual beds within a shared dormitory or multi-bed room.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `roomId` | `INT UNSIGNED` FK → `rooms.id` | `onDelete: Restrict` |
| `label` | `VARCHAR(50)` | Bed label (e.g., "Bed A", "Bunk 1-Top") |
| `bedType` | `BedType` | Physical bed classification |
| `pricePerNight` | `DECIMAL(10,2)` | Per-bed nightly rate |
| `isActive` | `BOOLEAN` | Default `true` |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |

**Composite Unique Key:** `(id, roomId)` — enables composite FK from `ReservationAllocation`  
**Unique Key:** `(roomId, label)` — prevents duplicate bed labels within a room  
**Index:** `roomId`

---

### 3.11 `room_images` — RoomImage

Image gallery assets for rooms.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `roomId` | `INT UNSIGNED` FK → `rooms.id` | `onDelete: Cascade` |
| `storageKey` | `VARCHAR(500)` | Storage object path |
| `url` | `VARCHAR(1000)` | CDN public URL |
| `altText` | `VARCHAR(255)` nullable | Accessibility label |
| `sortOrder` | `SMALLINT` | Default `0` |
| `isCover` | `BOOLEAN` | Default `false` |
| `uploadedById` | `INT UNSIGNED` FK → `users.id` nullable | `onDelete: SetNull` |
| `createdAt` | `DATETIME` | Default `now()` |

**Index:** `roomId`

---

### 3.12 `maintenance_blocks` — MaintenanceBlock

Blocks inventory for maintenance, repairs, or private hotel use.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `hotelId` | `INT UNSIGNED` FK → `hotels.id` | `onDelete: Cascade` |
| `roomId` | `INT UNSIGNED` | Composite FK → `rooms.(id, hotelId)` |
| `startDate` | `DATE` | Inclusive block start |
| `endDate` | `DATE` | Exclusive block end |
| `reason` | `VARCHAR(500)` nullable | Operational justification |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |

**Composite Foreign Key:** `(roomId, hotelId)` → `rooms.(id, hotelId)` (guarantees room belongs to stated hotel)  
**Indexes:** `(roomId, startDate, endDate)`, `hotelId`

---

### 3.13 `reservations` — Reservation

The core reservation aggregate. Supports `ONLINE`, `WALK_IN`, and `PHONE` channels.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `uuid` | `CHAR(36)` UNIQUE | Public identifier |
| `hotelId` | `INT UNSIGNED` FK → `hotels.id` | `onDelete: Restrict` |
| `userId` | `INT UNSIGNED` FK → `users.id` nullable | Optional for registered guests; null for anonymous walk-in/phone |
| `bookingRef` | `VARCHAR(20)` UNIQUE | Format: `JIMM-{8 random uppercase alphanumerics}` |
| `bookingType` | `BookingType` | `ONLINE`, `WALK_IN`, or `PHONE` |
| `checkInDate` | `DATE` | Inclusive check-in date |
| `checkOutDate` | `DATE` | Exclusive check-out date |
| `nights` | `TINYINT` | Pre-computed night count |
| `adultCount` | `TINYINT` | Default `1` |
| `childCount` | `TINYINT` | Default `0` |
| `status` | `ReservationStatus` | Default `PENDING_PAYMENT` |
| `accommodationSubtotal` | `DECIMAL(14,2)` | Sum of all allocation line totals (historical snapshot) |
| `platformFeeAmount` | `DECIMAL(14,2)` | Default `0.00`. Set to exactly `100.00` for `ONLINE`, `0.00` for `WALK_IN`/`PHONE` |
| `totalAmount` | `DECIMAL(14,2)` | Total payable: `accommodationSubtotal + platformFeeAmount` |
| `currency` | `CHAR(3)` | Default `ETB` |
| `specialRequests` | `TEXT` nullable | Guest notes |
| `expiresAt` | `DATETIME` nullable | Expiry timestamp for `PENDING_PAYMENT` holds |
| `paymentSubmittedAt` | `DATETIME` nullable | When guest submitted payment proof |
| `paymentVerifiedAt` | `DATETIME` nullable | When hotel staff verified payment |
| `confirmedAt` | `DATETIME` nullable | When reservation reached CONFIRMED |
| `rejectedAt` | `DATETIME` nullable | When payment or reservation was rejected |
| `rejectionReason` | `VARCHAR(500)` nullable | Justification for rejection |
| `cancelledAt` | `DATETIME` nullable | When reservation was cancelled |
| `cancellationReason` | `VARCHAR(500)` nullable | Reason for cancellation |
| `checkedInAt` | `DATETIME` nullable | When guest checked in |
| `checkedInById` | `INT UNSIGNED` FK → `users.id` nullable | Hotel staff user who executed check-in |
| `checkedOutAt` | `DATETIME` nullable | When guest checked out |
| `checkedOutById` | `INT UNSIGNED` FK → `users.id` nullable | Hotel staff user who executed check-out |
| `createdById` | `INT UNSIGNED` FK → `users.id` nullable | Staff member who created walk-in/phone booking |
| `confirmedById` | `INT UNSIGNED` FK → `users.id` nullable | Staff member who confirmed booking |
| `rejectedById` | `INT UNSIGNED` FK → `users.id` nullable | Staff member who rejected booking |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |

**Indexes:** `hotelId`, `userId`, `bookingRef`, `status`, `(status, expiresAt)`, `(checkInDate, checkOutDate)`

---

### 3.14 `reservation_guests` — ReservationGuest

Names and identification documents of all guests occupying the room/bed.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `reservationId` | `INT UNSIGNED` FK → `reservations.id` | `onDelete: Cascade` |
| `firstName` | `VARCHAR(100)` | Given name |
| `lastName` | `VARCHAR(100)` | Family name |
| `email` | `VARCHAR(191)` nullable | Guest email |
| `phone` | `VARCHAR(32)` nullable | Guest phone |
| `idType` | `IdDocumentType` nullable | Identification document type |
| `idNumber` | `VARCHAR(100)` nullable | Document serial number |
| `isPrimary` | `BOOLEAN` | Default `false`. True for primary booker |

**Index:** `reservationId`

---

### 3.15 `reservation_allocations` — ReservationAllocation

Inventory allocation units (room or bed) reserved across stay dates.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `reservationId` | `INT UNSIGNED` FK → `reservations.id` | `onDelete: Restrict` |
| `allocationMode` | `AllocationMode` | `ENTIRE_ROOM` or `BED` |
| `roomId` | `INT UNSIGNED` FK → `rooms.id` | `onDelete: Restrict` |
| `bedId` | `INT UNSIGNED` nullable | Composite FK → `beds.(id, roomId)`. Required if mode = `BED` |
| `checkInDate` | `DATE` | Inclusive check-in date |
| `checkOutDate` | `DATE` | Exclusive check-out date |
| `nights` | `TINYINT` | Number of stay nights |
| `unitPrice` | `DECIMAL(12,2)` | Snapshot of unit price per night at booking time |
| `lineTotal` | `DECIMAL(14,2)` | Snapshot: `unitPrice * nights` |

**Composite Foreign Key:** `(bedId, roomId)` → `beds.(id, roomId)`  
**Indexes:** `(roomId, checkInDate, checkOutDate)`, `(bedId, checkInDate, checkOutDate)`, `reservationId`

---

### 3.16 `payments` — Payment

Guest payment submission record.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `uuid` | `CHAR(36)` UNIQUE | Public transaction identifier |
| `reservationId` | `INT UNSIGNED` FK → `reservations.id` | `onDelete: Restrict` |
| `paymentAccountId` | `INT UNSIGNED` FK → `hotel_payment_accounts.id` nullable | `onDelete: SetNull` |
| `snapshotProvider` | `HotelPaymentProvider` nullable | Immutable historical snapshot |
| `snapshotAccountName` | `VARCHAR(255)` nullable | Immutable historical snapshot |
| `snapshotAccountNumber` | `VARCHAR(100)` nullable | Immutable historical snapshot |
| `snapshotBankName` | `VARCHAR(100)` nullable | Immutable historical snapshot |
| `amount` | `DECIMAL(14,2)` | Amount submitted (must match `Reservation.totalAmount`) |
| `currency` | `CHAR(3)` | Default `ETB` |
| `method` | `PaymentMethod` | Reported payment method |
| `status` | `PaymentStatus` | Default `PENDING` |
| `referenceNumber` | `VARCHAR(255)` nullable | Transaction / SMS reference code |
| `receiptImageKey` | `VARCHAR(500)` nullable | S3 object key for receipt image |
| `verifiedById` | `INT UNSIGNED` FK → `users.id` nullable | Staff with `MANAGE_PAYMENTS` who verified/rejected |
| `verifiedAt` | `DATETIME` nullable | Verification timestamp |
| `rejectionReason` | `VARCHAR(500)` nullable | Reason if rejected |
| `paidAt` | `DATETIME` nullable | Self-reported payment timestamp |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |

**Indexes:** `reservationId`, `status`, `uuid`

---

### 3.17 `payment_attempts` — PaymentAttempt

Append-only audit trail of guest payment proof submissions.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `paymentId` | `INT UNSIGNED` FK → `payments.id` | `onDelete: Restrict` |
| `attemptNumber` | `TINYINT` | Default `1` |
| `referenceNumber` | `VARCHAR(255)` nullable | Submitted reference |
| `receiptImageKey` | `VARCHAR(500)` nullable | Submitted receipt key |
| `submittedAt` | `DATETIME` | Default `now()` |
| `result` | `PaymentAttemptResult` | Default `PENDING` |
| `notes` | `TEXT` nullable | Audit notes |

**Index:** `paymentId`

---

### 3.18 `platform_fee_records` — PlatformFeeRecord

Tracks the 100 ETB platform fee owed by a hotel to the platform for each confirmed **ONLINE** reservation.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `reservationId` | `INT UNSIGNED` UNIQUE FK → `reservations.id` | `onDelete: Restrict`. Enforces exactly one record per reservation |
| `hotelId` | `INT UNSIGNED` FK → `hotels.id` | `onDelete: Restrict` |
| `feeAmount` | `DECIMAL(14,2)` | Exactly `100.00` ETB (snapshotted from `Reservation.platformFeeAmount`) |
| `currency` | `CHAR(3)` | Default `ETB` |
| `status` | `FeeSettlementStatus` | Default `PENDING` |
| `settlementRef` | `VARCHAR(255)` nullable | Bank / Telebirr transaction reference from hotel |
| `settledAt` | `DATETIME` nullable | When fee was settled or waived |
| `settledById` | `INT UNSIGNED` nullable | Super Admin who settled the fee |
| `notes` | `VARCHAR(500)` nullable | Administrative notes |
| `createdAt` | `DATETIME` | Default `now()` |
| `updatedAt` | `DATETIME` | Auto-updated |

**Indexes:** `hotelId`, `status`, `(hotelId, status)`

> [!IMPORTANT]
> **Creation Criteria**:
> 1. Created **only** when an `ONLINE` reservation transitions to `CONFIRMED`.
> 2. `WALK_IN` and `PHONE` reservations have `platformFeeAmount = 0.00` and **never** generate a `PlatformFeeRecord`.
> 3. Created atomically inside the same database transaction that updates `Reservation.status = 'CONFIRMED'`.
> 4. `reservationId` is UNIQUE, physically preventing duplicate fee creation.

---

### 3.19 `notifications` — Notification

Transactional dispatch queue and delivery history for customer and hotel notifications.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `userId` | `INT UNSIGNED` FK → `users.id` nullable | Registered user recipient; null for anonymous notifications |
| `reservationId` | `INT UNSIGNED` FK → `reservations.id` nullable | `onDelete: SetNull` |
| `type` | `VARCHAR(100)` | Event code (e.g., `reservation.confirmed`, `payment.submitted`) |
| `channel` | `NotificationChannel` | `EMAIL`, `SMS`, or `IN_APP` |
| `recipient` | `VARCHAR(255)` | Destination email or phone number |
| `subject` | `VARCHAR(255)` nullable | Message subject |
| `body` | `TEXT` | Message content |
| `status` | `NotificationStatus` | Default `PENDING` |
| `sentAt` | `DATETIME` nullable | Dispatch timestamp |
| `createdAt` | `DATETIME` | Default `now()` |

**Indexes:** `userId`, `reservationId`, `status`

---

### 3.20 `audit_logs` — AuditLog

Immutable, append-only security and operational change log.

| Column | Type | Notes |
|---|---|---|
| `id` | `INT UNSIGNED` PK | Auto-increment |
| `userId` | `INT UNSIGNED` FK → `users.id` nullable | Staff member who acted; null for system jobs |
| `action` | `VARCHAR(100)` | Machine-readable action code |
| `entityType` | `VARCHAR(100)` | Table/model name |
| `entityId` | `INT UNSIGNED` | Primary key of modified entity |
| `oldValues` | `JSON` nullable | Pre-mutation snapshot |
| `newValues` | `JSON` nullable | Post-mutation snapshot |
| `ipAddress` | `VARCHAR(45)` nullable | Client IP address |
| `userAgent` | `VARCHAR(500)` nullable | Client user agent |
| `createdAt` | `DATETIME` | Default `now()` |

**Indexes:** `(entityType, entityId)`, `userId`, `createdAt`

---

## 4. User Roles, Permissions & Hotel Data Isolation

### 4.1 Role Matrix

| Role | Operational Scope | Authorized Actions |
|---|---|---|
| `SUPER_ADMIN` | Platform-Wide | Register and approve hotels (`isApproved`); create hotel manager accounts; monitor platform-wide bookings; record and reconcile platform fee settlements (`PlatformFeeRecord`). |
| `HOTEL_MANAGER` | Single Hotel | Manage hotel rooms, beds, and payment accounts; manage staff accounts and permissions; full operational access to hotel reservations, payments, check-in, and check-out. |
| `HOTEL_STAFF` | Single Hotel | Restricted operational actions strictly bounded by their assigned `StaffPermission` list. |
| `GUEST` | Public / Self | Search hotels; reserve online; submit payment proof; view personal booking history. |

### 4.2 Staff Permission Granularity

Staff permissions are evaluated on the backend for all hotel staff users (`HOTEL_STAFF`). Managers (`HOTEL_MANAGER`) bypass permission checks as their `HotelUser.permissions` is `NULL`.

| Permission Code | Operational Scope | Restrictions |
|---|---|---|
| `RECORD_RESERVATION` | Create Walk-in & Phone Bookings | Allows staff to enter direct bookings on behalf of walk-in or telephone guests. |
| `UPDATE_AVAILABILITY` | Manage Inventory & Blocks | Create/remove maintenance blocks; update room or bed active statuses. |
| `VIEW_RESERVATIONS` | Read Reservation Data | View booking rosters, guest lists, and reservation details. |
| `MANAGE_CHECKIN` | Check-in & Check-out Operations | Record guest arrivals (`checkedInAt`, `checkedInById`) and departures (`checkedOutAt`, `checkedOutById`). |
| `VIEW_PAYMENTS` | Read-Only Payment Auditing | View guest payment submissions, transaction reference numbers, and uploaded bank receipts. **Cannot verify or reject payments.** |
| `MANAGE_PAYMENTS` | Payment Verification & Rejection | Review payment proof and execute status changes to `VERIFIED` or `REJECTED`. |

> [!IMPORTANT]
> **Payment Authorization Rule**: Only hotel managers and staff explicitly granted `MANAGE_PAYMENTS` are permitted to transition payments to `VERIFIED` or `REJECTED`. A staff member with only `VIEW_PAYMENTS` receives HTTP 403 Forbidden upon attempting verification.

### 4.3 Multi-Tenant Hotel Data Isolation

Data isolation is guaranteed through mandatory backend middleware:
1. **Extraction**: The user's authenticated JWT session resolves `User.id` and verifies `HotelUser.hotelId`.
2. **Payload Protection**: Incoming API request parameters cannot supply or override `hotelId`.
3. **Query Invariant**: All Prisma queries executed on hotel resources inject `where: { hotelId: session.hotelId }`.
4. **Guest Protection**: Backend guards reject any attempt to create a `HotelUser` record for a user whose `User.role` is `GUEST` or `SUPER_ADMIN`.

---

## 5. Reservation Lifecycle & Concurrency Engine

### 5.1 Status Transition Flowchart

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT : ONLINE booking created (expiresAt set)
    [*] --> CONFIRMED : WALK_IN / PHONE created (platformFee = 0)

    PENDING_PAYMENT --> EXPIRED : expiresAt passed (worker or real-time query)
    PENDING_PAYMENT --> CANCELLED : Guest cancels before payment submission
    PENDING_PAYMENT --> PENDING_VERIFICATION : Guest submits payment reference & receipt

    PENDING_VERIFICATION --> CONFIRMED : Hotel verifies payment (PlatformFeeRecord created atomically)
    PENDING_VERIFICATION --> REJECTED : Hotel rejects invalid payment (inventory released)

    CONFIRMED --> CANCELLED : Guest / Hotel cancels prior to arrival
    CONFIRMED --> NO_SHOW : Guest fails to arrive
    CONFIRMED --> CHECKED_IN : Staff records check-in (checkedInAt, checkedInById set)

    CHECKED_IN --> CHECKED_OUT : Staff records departure (checkedOutAt, checkedOutById set)
```

### 5.2 Inventory Conflict Engine & Row Locking

Availability checking and reservation creation must execute within a MySQL transactional boundary using exclusive room-level row locking:

```sql
-- Step 1: Acquire exclusive row lock on Room
SELECT id FROM rooms WHERE id = :roomId FOR UPDATE;

-- Step 2: Overlap Conflict Check (ENTIRE_ROOM)
SELECT 1 FROM reservation_allocations ra
JOIN reservations r ON r.id = ra.reservationId
WHERE ra.roomId = :roomId
  AND (
    (r.status = 'PENDING_PAYMENT' AND r.expiresAt IS NOT NULL AND r.expiresAt > NOW())
    OR r.status = 'PENDING_VERIFICATION'
    OR r.status IN ('CONFIRMED', 'CHECKED_IN')
  )
  AND ra.checkInDate < :requestedCheckOut
  AND ra.checkOutDate > :requestedCheckIn
LIMIT 1;

-- Step 3: Maintenance Block Check
SELECT 1 FROM maintenance_blocks
WHERE roomId = :roomId
  AND startDate < :requestedCheckOut
  AND endDate > :requestedCheckIn
LIMIT 1;
```

### 5.3 Inventory Blocking Matrix

| Reservation Status | Blocks Inventory? | Condition |
|---|---|---|
| `PENDING_PAYMENT` | ✅ Yes | `expiresAt IS NOT NULL AND expiresAt > NOW()` |
| `PENDING_VERIFICATION` | ✅ Yes | Always |
| `CONFIRMED` | ✅ Yes | Always |
| `CHECKED_IN` | ✅ Yes | Always |
| `PENDING_PAYMENT` (expired) | ❌ No | `expiresAt IS NULL OR expiresAt <= NOW()` |
| `EXPIRED` | ❌ No | Always |
| `REJECTED` | ❌ No | Always |
| `CANCELLED` | ❌ No | Always |
| `CHECKED_OUT` | ❌ No | Always |
| `NO_SHOW` | ❌ No | Always |

### 5.4 Check-in & Check-out Accountability

To guarantee operational auditability:
- **Check-in**: Transitions reservation from `CONFIRMED` to `CHECKED_IN`. Sets `checkedInAt = NOW()` and `checkedInById = authenticatedStaffUser.id`.
- **Check-out**: Transitions reservation from `CHECKED_IN` to `CHECKED_OUT`. Sets `checkedOutAt = NOW()` and `checkedOutById = authenticatedStaffUser.id`.
- Both operations require the acting staff user to possess the `MANAGE_CHECKIN` permission (or be a `HOTEL_MANAGER`).

---

## 6. Financial Architecture & Platform Fee Rules

### 6.1 Platform Fee Specification

| Booking Channel | Platform Fee | Payable By | Collected By | Remitted To |
|---|---|---|---|---|
| `ONLINE` | **100.00 ETB** | Guest | Hotel | Platform |
| `WALK_IN` | **0.00 ETB** | N/A | N/A | N/A |
| `PHONE` | **0.00 ETB** | N/A | N/A | N/A |

**Key Financial Rules:**
1. **Flat Fee**: The fee is strictly 100.00 ETB per eligible reservation. It is **never** multiplied by nights, rooms, or beds.
2. **Snapshot Immutability**: `platformFeeAmount` is snapshotted upon reservation creation (`100.00` for `ONLINE`, `0.00` for `WALK_IN`/`PHONE`). Total amount is stored explicitly as `totalAmount = accommodationSubtotal + platformFeeAmount`.
3. **Atomic Obligation Creation**: `PlatformFeeRecord` is created **only** when an `ONLINE` reservation reaches `CONFIRMED`. It is created within the same database transaction as the confirmation:
   ```typescript
   await prisma.$transaction(async (tx) => {
     await tx.payment.update({
       where: { id: paymentId },
       data: { status: 'VERIFIED', verifiedById: staffId, verifiedAt: new Date() },
     });
     const reservation = await tx.reservation.update({
       where: { id: reservationId },
       data: { status: 'CONFIRMED', confirmedById: staffId, confirmedAt: new Date() },
     });
     if (reservation.bookingType === 'ONLINE') {
       await tx.platformFeeRecord.create({
         data: {
           reservationId: reservation.id,
           hotelId: reservation.hotelId,
           feeAmount: reservation.platformFeeAmount, // exactly 100.00
           status: 'PENDING',
         },
       });
     }
   });
   ```
4. **No Premature or Duplicate Fees**:
   - Holds that expire (`EXPIRED`), payments rejected (`REJECTED`), or bookings cancelled prior to confirmation (`CANCELLED`) **never** generate a `PlatformFeeRecord`.
   - The unique constraint `PlatformFeeRecord.@@unique([reservationId])` physically guarantees that no reservation can generate multiple fee records.
5. **Separated Settlement**: Hotels settle accumulated fees periodically with the platform. The Super Admin reviews outstanding `PENDING` records, verifies the hotel's lump-sum transfer, and records the settlement reference, updating records to `PAID` or `WAIVED`.

### 6.2 Financial Snapshot Protection

To maintain accounting integrity and prevent silent price drift:
1. `ReservationAllocation.unitPrice` and `lineTotal` are snapshotted at booking time and never recalculated from live room rates.
2. `Reservation.accommodationSubtotal`, `platformFeeAmount`, and `totalAmount` are immutable post-creation.
3. Any authorized financial adjustment must be recorded in `audit_logs` with pre- and post-mutation values, the authorized user ID, and administrative justification.

---

## 7. Foreign Key Referential Integrity & Deletion Rules

| Relationship | Engine Rule | Operational Rationale |
|---|---|---|
| `HotelUser → User` | `Cascade` | Deleting a user account cleans up their hotel association. |
| `HotelUser → Hotel` | `Restrict` | Prevents deleting a hotel property while linked staff accounts exist. |
| `HotelTranslation → Hotel` | `Cascade` | Deleting a hotel removes its descriptive translations. |
| `HotelImage → Hotel` | `Cascade` | Deleting a hotel removes its image metadata. |
| `HotelImage → User` (uploader) | `SetNull` | Image assets remain intact if the uploader account is removed. |
| `HotelPaymentAccount → Hotel` | `Restrict` | Cannot delete a hotel with registered financial collection accounts. |
| `Room → Hotel` | `Restrict` | Cannot delete a hotel with physical room inventory. |
| `RoomTranslation → Room` | `Cascade` | Deleting a room removes its localized translations. |
| `Bed → Room` | `Restrict` | Cannot delete a room while individual bed records exist. |
| `RoomImage → Room` | `Cascade` | Deleting a room removes its associated gallery images. |
| `RoomImage → User` (uploader) | `SetNull` | Room photos remain preserved if the staff uploader is deleted. |
| `MaintenanceBlock → Hotel` | `Cascade` | Deleting a hotel cleans up scheduled maintenance blocks. |
| `MaintenanceBlock → Room` | `Cascade` | Deleting a room cleans up scheduled maintenance blocks. |
| `Reservation → Hotel` | `Restrict` | Historical reservations cannot be orphaned by deleting a hotel. |
| `Reservation → User` (guest) | `SetNull` | Reservation history remains preserved if a guest deletes their account. |
| `Reservation → User` (staff actors) | `SetNull` | Preserves booking audit trail if a staff member leaves. |
| `ReservationGuest → Reservation` | `Cascade` | Guest manifest is purged if a reservation record is purged. |
| `ReservationAllocation → Reservation`| `Restrict` | Inventory allocations are permanently retained with the reservation. |
| `ReservationAllocation → Room` | `Restrict` | Rooms with past or current allocations cannot be deleted. |
| `ReservationAllocation → Bed` | `Restrict` | Beds with past or current allocations cannot be deleted. |
| `Payment → Reservation` | `Restrict` | Payment records cannot be orphaned. |
| `Payment → HotelPaymentAccount` | `SetNull` | Payment records preserved if an old payment account is deleted. |
| `Payment → User` (verifier) | `SetNull` | Payment verification history preserved if staff user is deleted. |
| `PaymentAttempt → Payment` | `Restrict` | Submission attempt logs permanently preserved with payment. |
| `PlatformFeeRecord → Reservation` | `Restrict` | Platform fee obligation permanently preserved with reservation. |
| `PlatformFeeRecord → Hotel` | `Restrict` | Cannot delete hotel with outstanding or historical platform fees. |
| `Notification → User` / `Reservation` | `SetNull` | Notification history retained for audit. |
| `AuditLog → User` | `SetNull` | Audit log rows are permanent and immutable. |

---

## 8. Composite Foreign Keys & Multi-Table Invariants

Two composite foreign keys enforce physical multi-table consistency:

1. **`ReservationAllocation.(bedId, roomId)` → `Bed.(id, roomId)`**  
   Guarantees that an allocated bed belongs to the exact room specified in the reservation allocation, preventing accidental or malicious cross-room bed booking. Requires `Bed.@@unique([id, roomId])`.

2. **`MaintenanceBlock.(roomId, hotelId)` → `Room.(id, hotelId)`**  
   Guarantees that a maintenance block scheduled on a room belongs to the exact hotel declared on the block, preventing cross-hotel room maintenance injection. Requires `Room.@@unique([id, hotelId])`.

---

## 9. Known Limitations & Future Evolution

| Item | Current MVP Implementation | Future Target |
|---|---|---|
| `PlatformFeeRecord.settledById` | Unsigned integer field without Prisma relation | Add explicit `@relation` to `User` model when Super Admin RBAC module is extended. |
| DB `CHECK` Constraint on `expiresAt` | Enforced at application layer in transaction and query filters | Add MySQL `CHECK (status != 'PENDING_PAYMENT' OR expiresAt IS NOT NULL)` in first SQL migration. |
| `StaffPermission` Storage | Stored as JSON array on `HotelUser` | Sufficient for MVP; consider normalized `hotel_staff_permissions` join table if complex multi-role inheritance is required. |
| Single Hotel per Staff User | `HotelUser.userId` is UNIQUE | Multi-property management would require a many-to-many junction table between `users` and `hotels`. |
