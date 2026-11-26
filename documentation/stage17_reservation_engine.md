# Stage 17 Technical Documentation: Reservation and Inventory Engine

**Project:** Jimma Accommodation Reservation Platform  
**Stage:** Day 2 — Stage 17  
**Status:** Completed & Fully Verified  
**Date:** 2026-11-21  

---

## 1. Executive Summary

Stage 17 implements the core booking and availability engine of the Jimma Accommodation Reservation Platform. It delivers:
1. **Public Availability Search** with dynamic date-overlap evaluation, maintenance block exclusion, and support for whole-room vs individual-bed inventory.
2. **Centralized Concurrency & Conflict Protection** using serializable transactions and row-level pessimistic locking (`SELECT ... FOR UPDATE` on parent rooms in sorted order) to eliminate race conditions and double bookings.
3. **Dual Reservation Creation Pipeline**:
   - **ONLINE**: Fixed 100 ETB platform fee, 30-minute temporary inventory hold, `PENDING_PAYMENT` status, and cryptographically random booking reference generation (`JIMM-{8 chars}`).
   - **WALK_IN / PHONE**: 0 ETB platform fee, immediate `CONFIRMED` status, and staff actor audit tracking.
4. **Public Secure Reservation Lookup** requiring booking reference and matching guest phone or email.
5. **Hotel Staff Reservation Management** providing tenant-scoped listings, single reservation details, and role/permission-enforced lifecycle transitions.
6. **Background Expiry Sweeper** that idempotently transitions past-due temporary holds to `EXPIRED`, instantly returning reserved inventory to the availability pool.

---

## 2. API Endpoints Specification

| Method | Endpoint | Access Level | Description |
|---|---|---|---|
| `GET` | `/api/availability` | Public | Public availability search with pricing snapshots |
| `POST` | `/api/reservations` | Public / Guest | Create online reservation (100 ETB fee, 30m hold) |
| `GET` | `/api/reservations/lookup` | Public | Secure guest lookup by booking reference & contact |
| `POST` | `/api/hotels/:hotelId/reservations/manual` | Staff (`RECORD_RESERVATION`) | Create manual walk-in or phone reservation (0 ETB fee) |
| `GET` | `/api/hotels/:hotelId/reservations` | Staff (`VIEW_RESERVATIONS`) | Tenant-isolated reservation listing with filters & pagination |
| `GET` | `/api/hotels/:hotelId/reservations/:id` | Staff (`VIEW_RESERVATIONS`) | Tenant-isolated single reservation with allocations & guests |
| `PATCH` | `/api/hotels/:hotelId/reservations/:id/status` | Staff (`MANAGE_CHECKIN` / Manager) | State machine transitions (CHECKED_IN, CHECKED_OUT, etc.) |
| `GET` | `/api/admin/reservations` | Super Admin | Platform-wide reservation oversight |
| `POST` | `/api/admin/reservations/sweep-expired` | Super Admin | Manual trigger for hold expiration sweep |

---

## 3. Availability & Conflict Engine Logic

### 3.1 Date Overlap Rule
Inventory availability checks follow the standard half-open interval model $[S, E)$ where `checkInDate` is inclusive and `checkOutDate` is exclusive:
$$\text{Overlap} \iff (\text{existing.checkInDate} < \text{requested.checkOutDate}) \land (\text{existing.checkOutDate} > \text{requested.checkInDate})$$
This allows a new guest to check in on the same calendar day that an existing guest checks out without generating a false conflict.

### 3.2 Inventory Blocking Statuses
Active reservations that block inventory during an overlapping date range:
- `CONFIRMED`
- `PENDING_VERIFICATION`
- `CHECKED_IN`
- `PENDING_PAYMENT` (where `expiresAt IS NOT NULL AND expiresAt > NOW()`)

Non-blocking statuses:
- `REJECTED`, `EXPIRED`, `CANCELLED`, `CHECKED_OUT`, `NO_SHOW`, and `PENDING_PAYMENT` (where `expiresAt <= NOW()`).

### 3.3 Concurrency Control & Row Locking
To eliminate race conditions during high-volume booking attempts:
1. All room IDs involved in the booking are deduplicated and sorted in ascending numeric order.
2. Inside `prisma.$transaction(async (tx) => { ... })`, pessimistic locks are acquired:
   ```sql
   SELECT id FROM rooms WHERE id = ? FOR UPDATE;
   ```
3. Sorted acquisition guarantees deterministic lock acquisition order across concurrent requests, preventing database deadlocks.
4. Maintenance blocks are inspected within the transaction:
   ```sql
   SELECT * FROM maintenance_blocks WHERE room_id IN (...) AND start_date < checkOut AND end_date > checkIn;
   ```
5. Overlapping allocations are evaluated:
   - If requested allocation is `ENTIRE_ROOM`: conflicts with **any** overlapping allocation on that room (whether `ENTIRE_ROOM` or `BED`).
   - If requested allocation is `BED`: conflicts if the room has an active `ENTIRE_ROOM` allocation or if that specific `bedId` is already allocated.
   - Internal validation rejects duplicate room or bed allocations within the same request.

---

## 4. Financial Calculations & Business Invariants

### 4.1 Server-Side Financial Snapshot
Pricing is strictly calculated by the backend inventory engine and never accepted from client payloads:
- `nights = Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24))`
- For each unit: `lineTotal = unitPrice * nights`
- `accommodationSubtotal = sum(lineTotals)`

### 4.2 Platform Fee Rules
- **ONLINE Bookings**: Fixed platform fee is exactly **100.00 ETB** applied once per reservation (regardless of the number of rooms, beds, or nights). Total = `accommodationSubtotal + 100.00`.
- **WALK_IN & PHONE Bookings**: Platform fee is **0.00 ETB**. Total = `accommodationSubtotal`.

### 4.3 Hold Window
- **ONLINE**: Set to `Date.now() + 30 * 60 * 1000` (30 minutes). Status is `PENDING_PAYMENT`.
- **WALK_IN & PHONE**: Immediate confirmation (`status = CONFIRMED`, `expiresAt = null`, `confirmedAt = now()`, `confirmedById = staffUserId`).

---

## 5. Reservation State Machine

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT: Online Creation (Hold 30m)
    [*] --> CONFIRMED: Manual Creation (Walk-in / Phone)
    
    PENDING_PAYMENT --> PENDING_VERIFICATION: Payment Submitted
    PENDING_PAYMENT --> EXPIRED: 30m Timeout (Sweeper)
    PENDING_PAYMENT --> CANCELLED: User/Staff Cancel
    
    PENDING_VERIFICATION --> CONFIRMED: Staff Verifies Payment
    PENDING_VERIFICATION --> REJECTED: Payment Invalid
    PENDING_VERIFICATION --> CANCELLED: Cancelled
    
    CONFIRMED --> CHECKED_IN: Guest Arrives (MANAGE_CHECKIN)
    CONFIRMED --> NO_SHOW: Guest Absent
    CONFIRMED --> CANCELLED: Cancelled
    
    CHECKED_IN --> CHECKED_OUT: Departure (MANAGE_CHECKIN)
    
    REJECTED --> [*]
    EXPIRED --> [*]
    CANCELLED --> [*]
    CHECKED_OUT --> [*]
    NO_SHOW --> [*]
```

---

## 6. Audit Trail Integration

Every state mutation records an atomic entry in the `AuditLog` table within the same database transaction:
- `reservation.created`: Online reservation created.
- `reservation.manual_created`: Walk-in / phone reservation created by staff.
- `reservation.checked_in`: Guest arrival marked by staff.
- `reservation.checked_out`: Guest departure marked by staff.
- `reservation.rejected`: Reservation rejected with mandatory reason.
- `reservation.cancelled`: Reservation cancelled with mandatory reason.
- `reservation.expired`: Sweeper job expired hold.

---

## 7. Verification & Automated Test Results

The backend foundation, authentication, hotel management, and reservation engine are tested via Vitest and Supertest:

```
 RUN  v5.1.1 C:/Users/Amaye/Desktop/Jimma_Accommodation_Platform/backend

 ✓ src/__tests__/reservation-engine.test.ts (16 tests)
 ✓ src/__tests__/hotel-inventory.test.ts (20 tests)
 ✓ src/__tests__/auth.test.ts (14 tests)
 ✓ src/__tests__/app.test.ts (4 tests)

 Test Files  4 passed (4)
      Tests  54 passed (54)
   Duration  5.30s
```

All 54 tests passed. TypeScript compiler (`tsc`) compiled with zero errors.
