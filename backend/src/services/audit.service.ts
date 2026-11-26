import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

export interface AuditLogParams {
  userId?: number | null;
  action: string;
  entityType: string;
  entityId: number;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export class AuditService {
  /**
   * Record a structured audit trail event.
   * Accepts an optional transactional client to ensure audit logs commit atomically
   * with business state changes.
   */
  static async record(
    params: AuditLogParams,
    tx?: Prisma.TransactionClient
  ): Promise<void> {
    const client = tx || prisma;
    try {
      await client.auditLog.create({
        data: {
          userId: params.userId ?? null,
          action: params.action,
          entityType: params.entityType,
          entityId: params.entityId,
          oldValues: params.oldValues ? (params.oldValues as Prisma.InputJsonValue) : Prisma.JsonNull,
          newValues: params.newValues ? (params.newValues as Prisma.InputJsonValue) : Prisma.JsonNull,
          ipAddress: params.ipAddress ?? null,
          userAgent: params.userAgent ?? null,
        },
      });
    } catch (error) {
      // In critical security systems, failures to audit should be logged.
      // If within a transaction, this will cause the transaction to roll back, protecting audit integrity.
      console.error('AuditLog creation failure:', error);
      throw error;
    }
  }
}
