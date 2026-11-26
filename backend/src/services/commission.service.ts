import { FeeSettlementStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { AppError } from '../middlewares/error.middleware';
import { AuditService } from './audit.service';
import { withDbRetry } from '../utils/db-retry.util';
import {
  ListAdminCommissionsQueryInput,
  ListHotelCommissionsQueryInput,
  SettleHotelCommissionsInput,
} from '../validations/commission.validation';

function toCents(val: Prisma.Decimal | number | string): number {
  return Math.round(Number(val) * 100);
}

function buildDateFilter(fromDate?: string, toDate?: string): Prisma.DateTimeFilter | undefined {
  if (!fromDate && !toDate) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (fromDate) {
    filter.gte = new Date(`${fromDate}T00:00:00.000Z`);
  }
  if (toDate) {
    filter.lte = new Date(`${toDate}T23:59:59.999Z`);
  }
  return filter;
}

export class CommissionService {
  private static async computeSummary(whereBase: Prisma.PlatformFeeRecordWhereInput) {
    const grouped = await prisma.platformFeeRecord.groupBy({
      by: ['status'],
      where: whereBase,
      _sum: { feeAmount: true },
      _count: { _all: true },
    });

    let pendingBalance = 0;
    let paidTotal = 0;
    let waivedTotal = 0;

    for (const row of grouped) {
      const amount = Number(row._sum.feeAmount ?? 0);
      if (row.status === FeeSettlementStatus.PENDING) pendingBalance = amount;
      else if (row.status === FeeSettlementStatus.PAID) paidTotal = amount;
      else if (row.status === FeeSettlementStatus.WAIVED) waivedTotal = amount;
    }

    return {
      pendingBalance,
      paidTotal,
      waivedTotal,
      totalCommission: pendingBalance + paidTotal + waivedTotal,
      currency: 'ETB',
    };
  }

  // --------------------------------------------------------------------------
  // Hotel Manager Commission Views (Tenant-Scoped)
  // --------------------------------------------------------------------------

  static async listHotelCommissions(
    hotelId: number,
    query: ListHotelCommissionsQueryInput
  ) {
    const createdAt = buildDateFilter(query.fromDate, query.toDate);
    const where: Prisma.PlatformFeeRecordWhereInput = {
      hotelId,
      ...(query.status ? { status: query.status } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [summary, total, records] = await Promise.all([
      this.computeSummary({ hotelId }),
      prisma.platformFeeRecord.count({ where }),
      prisma.platformFeeRecord.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          reservation: {
            select: {
              id: true,
              bookingRef: true,
              bookingType: true,
              checkInDate: true,
              checkOutDate: true,
              totalAmount: true,
              platformFeeAmount: true,
              status: true,
            },
          },
        },
      }),
    ]);

    return {
      summary,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      records,
    };
  }

  static async getHotelCommissionById(hotelId: number, feeRecordId: number) {
    const record = await prisma.platformFeeRecord.findFirst({
      where: { id: feeRecordId, hotelId },
      include: {
        reservation: {
          select: {
            id: true,
            bookingRef: true,
            bookingType: true,
            checkInDate: true,
            checkOutDate: true,
            totalAmount: true,
            platformFeeAmount: true,
            status: true,
          },
        },
      },
    });

    if (!record) {
      throw new AppError('Commission record not found for this hotel property', 404);
    }

    return record;
  }

  // --------------------------------------------------------------------------
  // Super Admin Commission & Balance Views
  // --------------------------------------------------------------------------

  static async listAdminCommissions(query: ListAdminCommissionsQueryInput) {
    const createdAt = buildDateFilter(query.fromDate, query.toDate);
    const where: Prisma.PlatformFeeRecordWhereInput = {
      ...(query.hotelId ? { hotelId: query.hotelId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(createdAt ? { createdAt } : {}),
    };

    const [platformSummary, total, records] = await Promise.all([
      this.computeSummary(query.hotelId ? { hotelId: query.hotelId } : {}),
      prisma.platformFeeRecord.count({ where }),
      prisma.platformFeeRecord.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          hotel: { select: { id: true, name: true, city: true } },
          reservation: {
            select: {
              id: true,
              bookingRef: true,
              bookingType: true,
              status: true,
              totalAmount: true,
              platformFeeAmount: true,
            },
          },
        },
      }),
    ]);

    return {
      platformSummary,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      records,
    };
  }

  static async getAdminHotelBalances() {
    const grouped = await prisma.platformFeeRecord.groupBy({
      by: ['hotelId', 'status'],
      _sum: { feeAmount: true },
      _count: { _all: true },
    });

    const hotelIds = Array.from(new Set(grouped.map((g) => g.hotelId)));
    const hotels = hotelIds.length
      ? await prisma.hotel.findMany({
          where: { id: { in: hotelIds } },
          select: { id: true, name: true, city: true },
        })
      : [];
    const hotelMap = new Map(hotels.map((h) => [h.id, h]));

    const balancesMap = new Map<
      number,
      {
        hotelId: number;
        hotelName: string;
        city: string;
        pendingBalance: number;
        paidTotal: number;
        waivedTotal: number;
        pendingCount: number;
        paidCount: number;
        waivedCount: number;
      }
    >();

    for (const row of grouped) {
      const hotel = hotelMap.get(row.hotelId);
      if (!balancesMap.has(row.hotelId)) {
        balancesMap.set(row.hotelId, {
          hotelId: row.hotelId,
          hotelName: hotel?.name ?? `Hotel #${row.hotelId}`,
          city: hotel?.city ?? '',
          pendingBalance: 0,
          paidTotal: 0,
          waivedTotal: 0,
          pendingCount: 0,
          paidCount: 0,
          waivedCount: 0,
        });
      }

      const entry = balancesMap.get(row.hotelId)!;
      const amount = Number(row._sum.feeAmount ?? 0);
      const count = row._count._all;

      if (row.status === FeeSettlementStatus.PENDING) {
        entry.pendingBalance = amount;
        entry.pendingCount = count;
      } else if (row.status === FeeSettlementStatus.PAID) {
        entry.paidTotal = amount;
        entry.paidCount = count;
      } else if (row.status === FeeSettlementStatus.WAIVED) {
        entry.waivedTotal = amount;
        entry.waivedCount = count;
      }
    }

    return Array.from(balancesMap.values());
  }

  static async listSettlementHistory(query: ListAdminCommissionsQueryInput) {
    const createdAt = buildDateFilter(query.fromDate, query.toDate);
    const statusFilter =
      query.status && query.status !== FeeSettlementStatus.PENDING
        ? query.status
        : { in: [FeeSettlementStatus.PAID, FeeSettlementStatus.WAIVED] };

    const where: Prisma.PlatformFeeRecordWhereInput = {
      ...(query.hotelId ? { hotelId: query.hotelId } : {}),
      status: statusFilter,
      ...(createdAt ? { createdAt } : {}),
    };

    const [total, settlements] = await Promise.all([
      prisma.platformFeeRecord.count({ where }),
      prisma.platformFeeRecord.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ settledAt: 'desc' }, { id: 'desc' }],
        include: {
          hotel: { select: { id: true, name: true } },
          reservation: { select: { id: true, bookingRef: true } },
        },
      }),
    ]);

    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      settlements,
    };
  }

  // --------------------------------------------------------------------------
  // Transactional Settlement & Waiver Operations (SUPER_ADMIN only)
  // --------------------------------------------------------------------------

  static async settleHotelCommissions(
    hotelId: number,
    adminUserId: number,
    input: SettleHotelCommissionsInput,
    ipAddress?: string,
    userAgent?: string
  ) {
    const requestedCents = toCents(input.amount);
    if (!Number.isSafeInteger(requestedCents) || requestedCents <= 0) {
      throw new AppError('Settlement amount must be a valid positive amount', 400);
    }

    const settledAt = input.settledAt ? new Date(input.settledAt) : new Date();
    const normalizedRef = input.settlementRef.trim();

    return await withDbRetry(async () => {
      return await prisma.$transaction(async (tx) => {
        // 1. Lock parent hotel row to serialize all settlements for this hotel
        await tx.$queryRaw`SELECT id FROM hotels WHERE id = ${hotelId} FOR UPDATE`;
        const hotel = await tx.hotel.findUnique({ where: { id: hotelId } });
        if (!hotel || hotel.deletedAt !== null) {
          throw new AppError('Hotel not found', 404);
        }

        // 2. Reject duplicate settlementRef already used by this hotel
        const duplicateRef = await tx.platformFeeRecord.findFirst({
          where: {
            hotelId,
            settlementRef: normalizedRef,
            status: FeeSettlementStatus.PAID,
          },
          select: { id: true },
        });
        if (duplicateRef) {
          throw new AppError(
            `Settlement reference "${normalizedRef}" has already been recorded for this hotel`,
            409
          );
        }

        // 3. Lock and load PENDING fee records for this hotel
        await tx.$queryRaw`SELECT id FROM platform_fee_records WHERE hotelId = ${hotelId} AND status = 'PENDING' FOR UPDATE`;
        const pendingRecords = await tx.platformFeeRecord.findMany({
          where: { hotelId, status: FeeSettlementStatus.PENDING },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });

        if (pendingRecords.length === 0) {
          throw new AppError('No pending commission records available for settlement', 409);
        }

        const totalPendingCents = pendingRecords.reduce((sum, r) => sum + toCents(r.feeAmount), 0);
        if (requestedCents > totalPendingCents) {
          throw new AppError(
            `Settlement amount (${(requestedCents / 100).toFixed(2)} ETB) exceeds pending balance (${(totalPendingCents / 100).toFixed(2)} ETB)`,
            400
          );
        }

        let targetRecords = pendingRecords;

        if (input.feeRecordIds && input.feeRecordIds.length > 0) {
          const uniqueIds = Array.from(new Set(input.feeRecordIds));
          const pendingById = new Map(pendingRecords.map((r) => [r.id, r]));
          const selected: typeof pendingRecords = [];

          for (const id of uniqueIds) {
            const match = pendingById.get(id);
            if (!match) {
              throw new AppError(
                `Commission record ${id} is not pending or does not belong to hotel ${hotelId}`,
                409
              );
            }
            selected.push(match);
          }

          const selectedCents = selected.reduce((sum, r) => sum + toCents(r.feeAmount), 0);
          if (selectedCents !== requestedCents) {
            throw new AppError(
              `Settlement amount (${(requestedCents / 100).toFixed(2)} ETB) must equal selected records total (${(selectedCents / 100).toFixed(2)} ETB)`,
              400
            );
          }
          targetRecords = selected;
        } else if (requestedCents < totalPendingCents) {
          // Partial settlement without explicit IDs: select oldest prefix matching exact amount
          let runningCents = 0;
          const prefix: typeof pendingRecords = [];
          for (const rec of pendingRecords) {
            const recCents = toCents(rec.feeAmount);
            if (runningCents + recCents <= requestedCents) {
              prefix.push(rec);
              runningCents += recCents;
            }
            if (runningCents === requestedCents) break;
          }
          if (runningCents !== requestedCents) {
            throw new AppError(
              'Partial settlement amount must match an exact sum of pending commission records',
              400
            );
          }
          targetRecords = prefix;
        }

        const targetIds = targetRecords.map((r) => r.id);
        const updateResult = await tx.platformFeeRecord.updateMany({
          where: {
            id: { in: targetIds },
            hotelId,
            status: FeeSettlementStatus.PENDING,
          },
          data: {
            status: FeeSettlementStatus.PAID,
            settlementRef: normalizedRef,
            settledAt,
            settledById: adminUserId,
            notes: input.notes ?? null,
          },
        });

        if (updateResult.count !== targetIds.length) {
          throw new AppError('Concurrent settlement conflict detected', 409);
        }

        await AuditService.record(
          {
            userId: adminUserId,
            action: 'commission.settled',
            entityType: 'PlatformFeeRecord',
            entityId: targetIds[0],
            oldValues: { status: FeeSettlementStatus.PENDING, count: targetIds.length },
            newValues: {
              hotelId,
              settledRecordIds: targetIds,
              settledAmount: requestedCents / 100,
              settlementRef: normalizedRef,
              settledAt: settledAt.toISOString(),
              notes: input.notes ?? null,
            },
            ipAddress,
            userAgent,
          },
          tx
        );

        return {
          hotelId,
          settledCount: targetIds.length,
          settledRecordIds: targetIds,
          settledAmount: requestedCents / 100,
          remainingPendingBalance: (totalPendingCents - requestedCents) / 100,
          currency: 'ETB',
          settlementRef: normalizedRef,
          settledAt,
        };
      });
    });
  }

  static async waiveCommission(
    feeRecordId: number,
    adminUserId: number,
    reason: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    return await withDbRetry(async () => {
      return await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM platform_fee_records WHERE id = ${feeRecordId} FOR UPDATE`;

        const existing = await tx.platformFeeRecord.findUnique({
          where: { id: feeRecordId },
        });

        if (!existing) {
          throw new AppError('Commission record not found', 404);
        }

        if (existing.status !== FeeSettlementStatus.PENDING) {
          throw new AppError(
            `Cannot waive commission record in ${existing.status} status`,
            409
          );
        }

        const updated = await tx.platformFeeRecord.update({
          where: { id: feeRecordId },
          data: {
            status: FeeSettlementStatus.WAIVED,
            settledAt: new Date(),
            settledById: adminUserId,
            notes: reason,
          },
        });

        await AuditService.record(
          {
            userId: adminUserId,
            action: 'commission.waived',
            entityType: 'PlatformFeeRecord',
            entityId: feeRecordId,
            oldValues: { status: existing.status, feeAmount: Number(existing.feeAmount) },
            newValues: { status: FeeSettlementStatus.WAIVED, reason },
            ipAddress,
            userAgent,
          },
          tx
        );

        return updated;
      });
    });
  }
}
