# Stage 16: Hotel Management & Inventory Foundation Documentation
## Jimma Accommodation Reservation Platform

> **Stage:** Day 2 — Stage 16: Hotel Management and Inventory Foundation  
> **Date:** 2026-11-21  
> **Repository:** `C:\Users\Amaye\Desktop\Jimma_Accommodation_Platform`  
> **Working Directory:** `backend/`  
> **Status:** Fully Implemented & Tested (38/38 Tests Passing)  

---

## 1. Overview

Stage 16 establishes the complete domain and persistence foundation for hotel profiles, image asset management, multilingual descriptions, hotel payment accounts, and bookable physical inventory (rooms, beds, and maintenance blocks).

Key Highlights:
- **Tenant Isolation by Construction**: Hotel managers and staff operate strictly within their bound hotel (`hotelId`), enforced via `requireHotelTenant`. Cross-tenant mutations (IDOR) are rejected with `403 Forbidden`.
- **Administrative Governance**: Only `SUPER_ADMIN` may create hotels, manage approval (`isApproved`), or alter platform-wide active status (`isActive`).
- **Inventory Domain Constraints**: Enforces room capacity, base price positivity, bed booking flags (`allowBedBooking`), scoped bed label uniqueness, and date-range validation for maintenance blocks with automatic overlap rejection.
- **Pluggable Storage Abstraction**: Local filesystem storage provider (`LocalStorageProvider`) implemented for development, designed via `IStorageProvider` interface for zero-friction migration to AWS S3, Google Cloud Storage, or Cloudflare R2 in production.
- **Multilingual Support**: First-class support for English (`en`), Amharic (`am`), and Afaan Oromoo (`or`) across hotels and rooms without synthetic content generation.

No database migrations or schema alterations were performed; all operations strictly adhere to the 19 models and 16 enums in `backend/prisma/schema.prisma`.

---

## 2. Architecture & Service Layer Breakdown

```mermaid
flowchart TD
    subgraph Client ["HTTP Request"]
        C[Client / Frontend / Postman]
    end

    subgraph AuthLayer ["Security & Multi-Tenant Pipeline"]
        AUTH[authenticate JWT Middleware]
        TENANT[requireHotelTenant Anti-IDOR Guard]
        RBAC[requireRole & requirePermission Guard]
    end

    subgraph Controllers ["API Controller Layer"]
        HMC[HotelManagementController]
        IC[InventoryController]
    end

    subgraph Services ["Domain Service Layer"]
        HS[HotelService]
        IS[InventoryService]
        SP[storageProvider - IStorageProvider]
    end

    subgraph Persistence ["MySQL Database (via Prisma 6.19.3)"]
        HOTEL[(hotels & hotel_translations)]
        IMG[(hotel_images & room_images)]
        PAY[(hotel_payment_accounts)]
        ROOM[(rooms & room_translations)]
        BED[(beds)]
        MAINT[(maintenance_blocks)]
    end

    C --> AUTH --> TENANT --> RBAC
    RBAC --> HMC
    RBAC --> IC
    HMC --> HS
    IC --> IS
    HS --> SP
    IS --> SP
    HS --> HOTEL
    HS --> IMG
    HS --> PAY
    IS --> ROOM
    IS --> BED
    IS --> MAINT
```

---

## 3. Implemented API Endpoints

### 3.1 Hotel Profile & Administrative Management
| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `GET` | `/api/hotels` | Public | Lists all approved and active hotels (cover image + translations). Super Admin sees all. |
| `GET` | `/api/hotels/:hotelId` | Public | Retrieves hotel profile with active payment accounts, images, and translations. |
| `POST` | `/api/hotels` | `SUPER_ADMIN` | Registers a new hotel property (`isApproved` defaults to `false`). |
| `PUT` | `/api/hotels/:hotelId` | `HOTEL_MANAGER`, `SUPER_ADMIN` | Updates hotel details (manager restricted to own hotel; cannot self-approve). |
| `PATCH` | `/api/hotels/:hotelId/approval` | `SUPER_ADMIN` | Updates hotel approval status (`isApproved = true/false`). |
| `PATCH` | `/api/hotels/:hotelId/status` | `SUPER_ADMIN` | Activates or deactivates a hotel property (`isActive = true/false`). |

### 3.2 Hotel Images & Multilingual Information
| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `POST` | `/api/hotels/:hotelId/images` | `HOTEL_MANAGER`, `SUPER_ADMIN` | Uploads photo (JPEG/PNG/WebP, max 5MB). Sets cover in a transaction. |
| `DELETE` | `/api/hotels/:hotelId/images/:imageId` | `HOTEL_MANAGER`, `SUPER_ADMIN` | Deletes image from database and storage provider (verifying hotel ownership). |
| `PATCH` | `/api/hotels/:hotelId/images/:imageId/cover` | `HOTEL_MANAGER`, `SUPER_ADMIN` | Designates primary cover image (unsets previous cover atomically). |
| `PUT` | `/api/hotels/:hotelId/translations` | `HOTEL_MANAGER`, `SUPER_ADMIN` | Upserts hotel multilingual translation (`en`, `am`, or `or`). |
| `GET` | `/api/hotels/:hotelId/translations` | Public | Retrieves all translated versions of the hotel profile. |

### 3.3 Hotel Payment Collection Accounts
| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `POST` | `/api/hotels/:hotelId/payment-accounts` | `HOTEL_MANAGER`, `SUPER_ADMIN` | Registers collection account (`TELEBIRR`, `CBE_BIRR`, `BANK_TRANSFER`, `CASH`). Validates bankName requirement for bank transfers. |
| `PATCH` | `/api/hotels/:hotelId/payment-accounts/:accountId` | `HOTEL_MANAGER`, `SUPER_ADMIN` | Updates or deactivates payment account details. |
| `GET` | `/api/hotels/:hotelId/payment-accounts` | Staff with `VIEW_PAYMENTS` or Manager | Lists hotel collection accounts. |

### 3.4 Room Management
| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `POST` | `/api/hotels/:hotelId/rooms` | Staff with `UPDATE_AVAILABILITY` or Manager | Creates room with base price, room type, max occupancy, and bed booking flag. |
| `GET` | `/api/hotels/:hotelId/rooms` | Authenticated Tenant / Manager | Lists rooms belonging to the hotel (optional `?includeInactive=true`). |
| `GET` | `/api/hotels/:hotelId/rooms/:roomId` | Authenticated Tenant / Manager | Retrieves room details with beds, active blocks, images, and translations. |
| `PUT` | `/api/hotels/:hotelId/rooms/:roomId` | Staff with `UPDATE_AVAILABILITY` or Manager | Updates room configuration. |
| `PATCH` | `/api/hotels/:hotelId/rooms/:roomId/status` | Staff with `UPDATE_AVAILABILITY` or Manager | Activates/deactivates room (`isActive`). |
| `PUT` | `/api/hotels/:hotelId/rooms/:roomId/translations` | Staff with `UPDATE_AVAILABILITY` or Manager | Upserts room translation (`en`, `am`, `or`). |
| `POST` | `/api/hotels/:hotelId/rooms/:roomId/images` | Staff with `UPDATE_AVAILABILITY` or Manager | Uploads room gallery image. |
| `DELETE` | `/api/hotels/:hotelId/rooms/:roomId/images/:imageId` | Staff with `UPDATE_AVAILABILITY` or Manager | Deletes room photo. |

### 3.5 Bed Management (Dormitories & Shared Rooms)
| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `POST` | `/api/hotels/:hotelId/rooms/:roomId/beds` | Staff with `UPDATE_AVAILABILITY` or Manager | Creates bed in room. Rejects if `allowBedBooking=false` or label is duplicate. |
| `GET` | `/api/hotels/:hotelId/rooms/:roomId/beds` | Authenticated Tenant / Manager | Lists all beds in room. |
| `PUT` | `/api/hotels/:hotelId/rooms/:roomId/beds/:bedId` | Staff with `UPDATE_AVAILABILITY` or Manager | Updates bed details (type, price, active state). |

### 3.6 Maintenance Blocks
| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `POST` | `/api/hotels/:hotelId/maintenance` | Staff with `UPDATE_AVAILABILITY` or Manager | Blocks room for maintenance. Validates `startDate < endDate` and rejects overlapping blocks. |
| `GET` | `/api/hotels/:hotelId/maintenance` | Authenticated Tenant / Manager | Lists scheduled maintenance blocks for the hotel (filterable by `?roomId=`). |
| `DELETE` | `/api/hotels/:hotelId/maintenance/:blockId` | Staff with `UPDATE_AVAILABILITY` or Manager | Removes scheduled maintenance block. |

---

## 4. Key Domain & Inventory Invariants

### 4.1 Room & Bed Invariants
1. **Bed Booking Flag (`Room.allowBedBooking`)**:
   - Individual beds (`Bed` model) cannot be created unless the room explicitly has `allowBedBooking: true`.
   - Creating a bed in a room with `allowBedBooking: false` is rejected with `HTTP 400 Bad Request`.
2. **Bed Label Uniqueness**:
   - The combination of `(roomId, label)` is unique in the database.
   - The service checks for duplicate labels prior to insertion, rejecting duplicates with `HTTP 409 Conflict`.
3. **Price Validation**:
   - Room `basePricePerNight` and Bed `pricePerNight` must be strictly positive (`> 0`). Validated by Zod schemas.

### 4.2 Maintenance Overlap Invariant
1. **Date Range Validation**:
   - Start date must strictly precede end date (`startDate < endDate`). Equal or inverted dates trigger `HTTP 400 Bad Request`.
2. **Overlap Query Invariant**:
   - Before creating a `MaintenanceBlock`, the service runs an overlap check:
     ```sql
     SELECT 1 FROM maintenance_blocks
     WHERE roomId = :roomId
       AND startDate < :newEndDate
       AND endDate > :newStartDate
     LIMIT 1;
     ```
   - Conflicting records are rejected with `HTTP 409 Conflict` to prevent double-blocking.
3. **Composite Foreign Key Guarantee**:
   - The schema enforces `(roomId, hotelId)` composite FK from `maintenance_blocks` to `rooms`, physically guaranteeing a maintenance block cannot reference a room from a different hotel.

### 4.3 Pluggable Storage Design
- Files are parsed in-memory using `multer.memoryStorage()` with a 5MB threshold and MIME validation (`image/jpeg`, `image/png`, `image/webp`).
- Local filesystem implementation writes to `uploads/hotels/{hotelId}` or `uploads/rooms/{roomId}` with UUID filenames.
- Static file serving is enabled via `app.use('/uploads', express.static(...))`.
- The storage interface `IStorageProvider` ensures that swapping to cloud storage requires implementing only the upload and delete functions without altering controllers or services.

---

## 5. Automated Test Suite Results

All 38 automated tests across 3 test suites passed:

```
 RUN  v5.1.1 C:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend

 ✓ src/__tests__/app.test.ts (4 tests) 710ms
 ✓ src/__tests__/auth.test.ts (14 tests) 1039ms
 ✓ src/__tests__/hotel-inventory.test.ts (20 tests) 1017ms
   ✓ Stage 16: Hotel Management and Inventory Suite (20)
     ✓ Hotel Creation Authorization (2)
       ✓ should allow SUPER_ADMIN to register a new hotel
       ✓ should reject hotel creation by HOTEL_MANAGER with 403
     ✓ Hotel Tenant Isolation (2)
       ✓ should allow manager to update their own hotel profile
       ✓ should reject Manager of Hotel 10 trying to update Hotel 20 with 403 (IDOR)
     ✓ Room Creation & Ownership (3)
       ✓ should allow authorized staff with UPDATE_AVAILABILITY to create a room
       ✓ should reject room creation with invalid negative price
       ✓ should prevent Manager of Hotel 20 from updating Room in Hotel 10
     ✓ Bed Management (3)
       ✓ should reject bed creation if room does not allow bed booking
       ✓ should create bed when allowBedBooking is true
       ✓ should reject duplicate bed label within the same room with 409 Conflict
     ✓ Maintenance Blocks (3)
       ✓ should reject maintenance block where startDate >= endDate
       ✓ should reject overlapping maintenance blocks for the same room with 409
       ✓ should create maintenance block when dates are valid and non-overlapping
     ✓ Hotel Payment Accounts (3)
       ✓ should reject BANK_TRANSFER payment account if bankName is missing
       ✓ should create Telebirr payment account successfully without bankName
       ✓ should allow staff with VIEW_PAYMENTS to list hotel payment accounts
     ✓ Multilingual Translations (2)
       ✓ should allow hotel manager to upsert Amharic and Afaan Oromoo hotel translations
       ✓ should allow upserting room translations
     ✓ Image Management & Tenant Protection (2)
       ✓ should reject hotel image deletion if image does not belong to hotel
       ✓ should delete hotel image safely when owned by hotel

 Test Files  3 passed (3)
      Tests  38 passed (38)
   Start at  09:55:14
   Duration  6.88s
```

---

## 6. Verification Commands Executed

Executed using `npm.cmd` in PowerShell:

```powershell
# 1. TypeScript Compilation
npm.cmd run build
# Result: Exit code 0 (clean compilation, zero type errors)

# 2. Automated Test Execution
npm.cmd test
# Result: 3 test files passed, 38 tests passed (Exit code 0)

# 3. Prisma Schema Validation
npx.cmd prisma validate
# Result: "The schema at prisma\schema.prisma is valid 🚀" (Exit code 0)

# 4. Prisma Client Generation
npx.cmd prisma generate
# Result: Generated Prisma Client v6.19.3 in 445ms (Exit code 0)
```

*(No migrations were generated or applied. The 19 relational models and 16 enums remain strictly intact.)*

---

## 7. Remaining Limitations & Next Steps

1. **Reservation Engine Decoupling**: In accordance with the instructions, the core booking/reservation engine, row-locking transaction blocks (`SELECT ... FOR UPDATE`), payment proof verification flow, and platform fee settlement are deferred to Stage 17.
2. **Cloud Storage Deployment**: The local storage provider is fully functional for local development; setting up an S3/R2 client for cloud environments can be plugged in directly via `IStorageProvider`.
3. **Next Stage**: Proceed to Stage 17 (Reservation Engine, Inventory Concurrency & Platform Fee Lifecycle).
