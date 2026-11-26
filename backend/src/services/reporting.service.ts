import {
  AllocationMode,
  BookingType,
  FeeSettlementStatus,
  PaymentStatus,
  Prisma,
  ReservationStatus,
  UserRole,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import {
  AuditLogQueryInput,
  HotelDashboardQueryInput,
  PaymentReportQueryInput,
  ReservationReportQueryInput,
} from '../validations/reporting.validation';

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|hash|receiptImageKey|snapshotAccountNumber|accountNumber/i;

function redactSensitiveData(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactSensitiveData);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_PATTERN.test(k) ? '[REDACTED]' : redactSensitiveData(v);
    }
    return out;
  }
  return value;
}

function buildCreatedAtRange(fromDate?: string, toDate?: string): Prisma.DateTimeFilter | undefined {
  if (!fromDate && !toDate) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (fromDate) filter.gte = new Date(`${fromDate}T00:00:00.000Z`);
  if (toDate) filter.lte = new Date(`${toDate}T23:59:59.999Z`);
  return filter;
}

export class ReportingService {
  // --------------------------------------------------------------------------
  // 1. Super Admin Dashboard Statistics
  // --------------------------------------------------------------------------

  static async getAdminDashboardStats() {
    const [
      totalHotels,
      approvedHotels,
      pendingHotelApprovals,
      activeHotels,
      inactiveHotels,
      totalGuests,
      resByStatusRows,
      resByTypeRows,
      payByStatusRows,
      feeByStatusRows,
    ] = await Promise.all([
      prisma.hotel.count({ where: { deletedAt: null } }),
      prisma.hotel.count({ where: { deletedAt: null, isApproved: true } }),
      prisma.hotel.count({ where: { deletedAt: null, isApproved: false } }),
      prisma.hotel.count({ where: { deletedAt: null, isActive: true } }),
      prisma.hotel.count({ where: { deletedAt: null, isActive: false } }),
      prisma.user.count({ where: { role: UserRole.GUEST, deletedAt: null } }),
      prisma.reservation.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.reservation.groupBy({ by: ['bookingType'], _count: { _all: true } }),
      prisma.payment.groupBy({ by: ['status'], _count: { _all: true }, _sum: { amount: true } }),
      prisma.platformFeeRecord.groupBy({ by: ['status'], _sum: { feeAmount: true } }),
    ]);

    const reservationsByStatus: Record<ReservationStatus, number> = {
      [ReservationStatus.PENDING_PAYMENT]: 0,
      [ReservationStatus.PENDING_VERIFICATION]: 0,
      [ReservationStatus.CONFIRMED]: 0,
      [ReservationStatus.REJECTED]: 0,
      [ReservationStatus.EXPIRED]: 0,
      [ReservationStatus.CANCELLED]: 0,
      [ReservationStatus.CHECKED_IN]: 0,
      [ReservationStatus.CHECKED_OUT]: 0,
      [ReservationStatus.NO_SHOW]: 0,
    };

    let totalReservations = 0;
    for (const row of resByStatusRows) {
      reservationsByStatus[row.status] = row._count._all;
      totalReservations += row._count._all;
    }

    let onlineReservations = 0;
    let walkInAndPhoneReservations = 0;
    for (const row of resByTypeRows) {
      if (row.bookingType === BookingType.ONLINE) onlineReservations = row._count._all;
      else walkInAndPhoneReservations += row._count._all;
    }

    let verifiedPayments = 0;
    let pendingPaymentVerifications = 0;
    for (const row of payByStatusRows) {
      if (row.status === PaymentStatus.VERIFIED) verifiedPayments = row._count._all;
      else if (row.status === PaymentStatus.PENDING || row.status === PaymentStatus.SUBMITTED) {
        pendingPaymentVerifications += row._count._all;
      }
    }

    let outstandingCommission = 0;
    let paidCommission = 0;
    let waivedCommission = 0;
    for (const row of feeByStatusRows) {
      const sum = Number(row._sum.feeAmount ?? 0);
      if (row.status === FeeSettlementStatus.PENDING) outstandingCommission = sum;
      else if (row.status === FeeSettlementStatus.PAID) paidCommission = sum;
      else if (row.status === FeeSettlementStatus.WAIVED) waivedCommission = sum;
    }

    return {
      hotels: {
        total: totalHotels,
        approved: approvedHotels,
        pendingApproval: pendingHotelApprovals,
        active: activeHotels,
        inactive: inactiveHotels,
      },
      reservations: {
        total: totalReservations,
        byStatus: reservationsByStatus,
        online: onlineReservations,
        walkInAndPhone: walkInAndPhoneReservations,
        cancelled: reservationsByStatus[ReservationStatus.CANCELLED],
        expired: reservationsByStatus[ReservationStatus.EXPIRED],
      },
      guests: {
        total: totalGuests,
      },
      payments: {
        verified: verifiedPayments,
        pendingVerification: pendingPaymentVerifications,
      },
      commissions: {
        total: outstandingCommission + paidCommission + waivedCommission,
        outstanding: outstandingCommission,
        paid: paidCommission,
        waived: waivedCommission,
        currency: 'ETB',
      },
    };
  }

  // --------------------------------------------------------------------------
  // 2. Hotel Manager Dashboard Statistics (Tenant-Scoped)
  // --------------------------------------------------------------------------

  static async getHotelDashboardStats(hotelId: number, query: HotelDashboardQueryInput) {
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const startDate = query.startDate ? new Date(query.startDate) : new Date(todayStr);
    const endDate = query.endDate
      ? new Date(query.endDate)
      : new Date(startDate.getTime() + 24 * 60 * 60 * 1000);

    const [
      rooms,
      resByStatusRows,
      resByTypeRows,
      pendingPaymentVerifications,
      feeByStatusRows,
      recentReservations,
    ] = await Promise.all([
      prisma.room.findMany({
        where: { hotelId, deletedAt: null },
        include: {
          beds: { where: { isActive: true } },
          maintenanceBlocks: {
            where: {
              startDate: { lt: endDate },
              endDate: { gt: startDate },
            },
          },
          allocations: {
            where: {
              checkInDate: { lt: endDate },
              checkOutDate: { gt: startDate },
              reservation: {
                OR: [
                  {
                    status: {
                      in: [
                        ReservationStatus.CONFIRMED,
                        ReservationStatus.PENDING_VERIFICATION,
                        ReservationStatus.CHECKED_IN,
                      ],
                    },
                  },
                  {
                    status: ReservationStatus.PENDING_PAYMENT,
                    expiresAt: { gt: now },
                  },
                ],
              },
            },
            select: {
              allocationMode: true,
              bedId: true,
            },
          },
        },
      }),
      prisma.reservation.groupBy({
        by: ['status'],
        where: { hotelId },
        _count: { _all: true },
      }),
      prisma.reservation.groupBy({
        by: ['bookingType'],
        where: { hotelId },
        _count: { _all: true },
      }),
      prisma.payment.count({
        where: {
          reservation: { hotelId },
          status: { in: [PaymentStatus.PENDING, PaymentStatus.SUBMITTED] },
        },
      }),
      prisma.platformFeeRecord.groupBy({
        by: ['status'],
        where: { hotelId },
        _sum: { feeAmount: true },
      }),
      prisma.reservation.findMany({
        where: { hotelId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          bookingRef: true,
          bookingType: true,
          status: true,
          checkInDate: true,
          checkOutDate: true,
          totalAmount: true,
          createdAt: true,
          guests: {
            where: { isPrimary: true },
            select: { firstName: true, lastName: true },
          },
        },
      }),
    ]);

    let activeRooms = 0;
    let inactiveRooms = 0;
    let maintenanceRooms = 0;
    let availableRooms = 0;
    let reservedRooms = 0;

    let totalActiveBeds = 0;
    let availableBeds = 0;
    let reservedBeds = 0;

    for (const room of rooms) {
      if (!room.isActive) {
        inactiveRooms++;
        continue;
      }
      activeRooms++;

      const underMaintenance = room.maintenanceBlocks.length > 0;
      const hasEntireRoom = room.allocations.some(
        (a) => a.allocationMode === AllocationMode.ENTIRE_ROOM
      );
      const bookedBedIds = new Set(
        room.allocations
          .filter((a) => a.allocationMode === AllocationMode.BED && a.bedId !== null)
          .map((a) => a.bedId as number)
      );

      if (underMaintenance) {
        maintenanceRooms++;
      } else if (hasEntireRoom || bookedBedIds.size > 0) {
        reservedRooms++;
      } else {
        availableRooms++;
      }

      if (room.allowBedBooking) {
        const roomBedsCount = room.beds.length;
        totalActiveBeds += roomBedsCount;
        if (underMaintenance) {
          // Beds in a maintenance room are neither available nor counted as guest-reserved
        } else if (hasEntireRoom) {
          reservedBeds += roomBedsCount;
        } else {
          for (const bed of room.beds) {
            if (bookedBedIds.has(bed.id)) reservedBeds++;
            else availableBeds++;
          }
        }
      }
    }

    const occupancyRate =
      activeRooms > 0 ? Number(((reservedRooms / activeRooms) * 100).toFixed(2)) : 0;
    const bedOccupancyRate =
      totalActiveBeds > 0 ? Number(((reservedBeds / totalActiveBeds) * 100).toFixed(2)) : 0;

    const byStatus: Record<string, number> = {};
    let totalReservations = 0;
    for (const row of resByStatusRows) {
      byStatus[row.status] = row._count._all;
      totalReservations += row._count._all;
    }

    const byBookingType: Record<string, number> = {};
    for (const row of resByTypeRows) {
      byBookingType[row.bookingType] = row._count._all;
    }

    let pendingCommission = 0;
    let paidCommission = 0;
    let waivedCommission = 0;
    for (const row of feeByStatusRows) {
      const sum = Number(row._sum.feeAmount ?? 0);
      if (row.status === FeeSettlementStatus.PENDING) pendingCommission = sum;
      else if (row.status === FeeSettlementStatus.PAID) paidCommission = sum;
      else if (row.status === FeeSettlementStatus.WAIVED) waivedCommission = sum;
    }

    return {
      dateRange: {
        startDate: startDate.toISOString().split('T')[0],
        endDate: endDate.toISOString().split('T')[0],
      },
      inventory: {
        totalRooms: rooms.length,
        activeRooms,
        inactiveRooms,
        maintenanceRooms,
        availableRooms,
        reservedRooms,
        totalBeds: totalActiveBeds,
        availableBeds,
        reservedBeds,
        occupancyRate,
        bedOccupancyRate,
      },
      reservations: {
        total: totalReservations,
        confirmed: byStatus[ReservationStatus.CONFIRMED] ?? 0,
        byStatus,
        byBookingType,
      },
      payments: {
        pendingVerifications: pendingPaymentVerifications,
      },
      commissions: {
        pendingBalance: pendingCommission,
        paidTotal: paidCommission,
        waivedTotal: waivedCommission,
        currency: 'ETB',
      },
      recentReservations,
    };
  }

  // --------------------------------------------------------------------------
  // 3. Reservation & Payment Reports
  // --------------------------------------------------------------------------

  static async getReservationReport(
    query: ReservationReportQueryInput,
    scopedHotelId?: number
  ) {
    const effectiveHotelId = scopedHotelId ?? query.hotelId;
    const createdAt = buildCreatedAtRange(query.fromDate, query.toDate);
    const where: Prisma.ReservationWhereInput = {
      ...(effectiveHotelId ? { hotelId: effectiveHotelId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.bookingType ? { bookingType: query.bookingType } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [aggregates, total, reservations] = await Promise.all([
      prisma.reservation.aggregate({
        where,
        _sum: {
          accommodationSubtotal: true,
          platformFeeAmount: true,
          totalAmount: true,
        },
        _count: { _all: true },
      }),
      prisma.reservation.count({ where }),
      prisma.reservation.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          hotelId: true,
          bookingRef: true,
          bookingType: true,
          status: true,
          checkInDate: true,
          checkOutDate: true,
          nights: true,
          accommodationSubtotal: true,
          platformFeeAmount: true,
          totalAmount: true,
          currency: true,
          createdAt: true,
          hotel: { select: { id: true, name: true } },
          guests: {
            where: { isPrimary: true },
            select: { firstName: true, lastName: true },
          },
        },
      }),
    ]);

    return {
      summary: {
        totalReservations: aggregates._count._all,
        totalAccommodationSubtotal: Number(aggregates._sum.accommodationSubtotal ?? 0),
        totalPlatformFee: Number(aggregates._sum.platformFeeAmount ?? 0),
        totalAmount: Number(aggregates._sum.totalAmount ?? 0),
        currency: 'ETB',
      },
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      reservations,
    };
  }

  static async getPaymentReport(query: PaymentReportQueryInput, scopedHotelId?: number) {
    const effectiveHotelId = scopedHotelId ?? query.hotelId;
    const createdAt = buildCreatedAtRange(query.fromDate, query.toDate);
    const where: Prisma.PaymentWhereInput = {
      ...(effectiveHotelId ? { reservation: { hotelId: effectiveHotelId } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.method ? { method: query.method } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [aggregates, total, payments] = await Promise.all([
      prisma.payment.aggregate({
        where,
        _sum: { amount: true },
        _count: { _all: true },
      }),
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          uuid: true,
          amount: true,
          currency: true,
          method: true,
          status: true,
          referenceNumber: true,
          paidAt: true,
          verifiedAt: true,
          createdAt: true,
          reservation: {
            select: {
              id: true,
              hotelId: true,
              bookingRef: true,
              bookingType: true,
              status: true,
            },
          },
        },
      }),
    ]);

    return {
      summary: {
        totalPayments: aggregates._count._all,
        totalAmount: Number(aggregates._sum.amount ?? 0),
        currency: 'ETB',
      },
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      payments,
    };
  }

  // --------------------------------------------------------------------------
  // 4. Audit Log APIs (Immutable & Redacted)
  // --------------------------------------------------------------------------

  private static async buildHotelAuditWhere(
    hotelId: number,
    query: AuditLogQueryInput
  ): Promise<Prisma.AuditLogWhereInput> {
    const [resRows, payRows, feeRows] = await Promise.all([
      prisma.reservation.findMany({ where: { hotelId }, select: { id: true } }),
      prisma.payment.findMany({ where: { reservation: { hotelId } }, select: { id: true } }),
      prisma.platformFeeRecord.findMany({ where: { hotelId }, select: { id: true } }),
    ]);

    const resIds = resRows.map((r) => r.id);
    const payIds = payRows.map((p) => p.id);
    const feeIds = feeRows.map((f) => f.id);

    const tenantScope: Prisma.AuditLogWhereInput = {
      OR: [
        { user: { hotelUser: { hotelId } } },
        { entityType: 'Hotel', entityId: hotelId },
        ...(resIds.length > 0 ? [{ entityType: 'Reservation', entityId: { in: resIds } }] : []),
        ...(payIds.length > 0 ? [{ entityType: 'Payment', entityId: { in: payIds } }] : []),
        ...(feeIds.length > 0
          ? [{ entityType: 'PlatformFeeRecord', entityId: { in: feeIds } }]
          : []),
      ],
    };

    const createdAt = buildCreatedAtRange(query.fromDate, query.toDate);
    return {
      AND: [
        tenantScope,
        {
          ...(query.actorUserId ? { userId: query.actorUserId } : {}),
          ...(query.action ? { action: query.action } : {}),
          ...(query.entityType ? { entityType: query.entityType } : {}),
          ...(query.entityId ? { entityId: query.entityId } : {}),
          ...(createdAt ? { createdAt } : {}),
        },
      ],
    };
  }

  static async listAdminAuditLogs(query: AuditLogQueryInput) {
    const createdAt = buildCreatedAtRange(query.fromDate, query.toDate);
    const where: Prisma.AuditLogWhereInput = {
      ...(query.actorUserId ? { userId: query.actorUserId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true, role: true, firstName: true, lastName: true } },
        },
      }),
    ]);

    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      logs: logs.map((l) => ({
        ...l,
        oldValues: redactSensitiveData(l.oldValues),
        newValues: redactSensitiveData(l.newValues),
      })),
    };
  }

  static async getAdminAuditLogById(logId: number) {
    const log = await prisma.auditLog.findUnique({
      where: { id: logId },
      include: {
        user: { select: { id: true, email: true, role: true, firstName: true, lastName: true } },
      },
    });

    if (!log) {
      throw new AppError('Audit log entry not found', 404);
    }

    return {
      ...log,
      oldValues: redactSensitiveData(log.oldValues),
      newValues: redactSensitiveData(log.newValues),
    };
  }

  static async listHotelAuditLogs(hotelId: number, query: AuditLogQueryInput) {
    const where = await this.buildHotelAuditWhere(hotelId, query);
    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true, role: true, firstName: true, lastName: true } },
        },
      }),
    ]);

    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      logs: logs.map((l) => ({
        ...l,
        oldValues: redactSensitiveData(l.oldValues),
        newValues: redactSensitiveData(l.newValues),
      })),
    };
  }

  static async getHotelAuditLogById(hotelId: number, logId: number) {
    const scope = await this.buildHotelAuditWhere(hotelId, { page: 1, limit: 1 });
    const log = await prisma.auditLog.findFirst({
      where: {
        AND: [{ id: logId }, scope],
      },
      include: {
        user: { select: { id: true, email: true, role: true, firstName: true, lastName: true } },
      },
    });

    if (!log) {
      throw new AppError('Audit log entry not found for this hotel property', 404);
    }

    return {
      ...log,
      oldValues: redactSensitiveData(log.oldValues),
      newValues: redactSensitiveData(log.newValues),
    };
  }
}
