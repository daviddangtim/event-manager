import { and,desc,eq } from 'drizzle-orm';
import { db } from '../config/db.ts';
import { auditLogs } from '../db/schema.ts';

type RecordAuditInput = {
  actorUserId?: string | null;
  action: string;
  target?: string | null;
  metadata?: Record<string, unknown> | null;
};

type ListAuditLogsInput = {
  action?: string | undefined;
  actorUserId?: string | undefined;
  limit?: number | undefined;
};

export class AuditService {
  static async record({
    actorUserId = null,
    action,
    target = null,
    metadata = null,
  }: RecordAuditInput) {
    try {
      await db.insert(auditLogs).values({
        actorUserId,
        action,
        target,
        metadata: metadata ? JSON.stringify(metadata) : null,
      });
    } catch (err) {
      console.error('[AUDIT_LOG_FAILED]', err);
    }
  }

  static async list({ action, actorUserId, limit = 50 }: ListAuditLogsInput = {}) {
      const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
      const conditions = [];
  
      if (action && action.trim()) {
        conditions.push(eq(auditLogs.action, action.trim()));
      }
      if (actorUserId && actorUserId.trim()) {
        conditions.push(eq(auditLogs.actorUserId, actorUserId.trim()));
      }
  
      const rows = await db
        .select({
          id: auditLogs.id,
          actorUserId: auditLogs.actorUserId,
          action: auditLogs.action,
          target: auditLogs.target,
          metadata: auditLogs.metadata,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(auditLogs.createdAt))
        .limit(safeLimit);
  
      return rows.map((row) => ({
        ...row,
        metadata: row.metadata ? safeJsonParse(row.metadata) : null,
      }));
    }
  }
  
  function safeJsonParse(raw: string): unknown {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  
}