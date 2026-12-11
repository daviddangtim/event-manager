import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { db } from '../config/db.ts';
import { redis } from '../config/redis.ts';
import { messageReads, messages, roles, userRoles, users } from '../db/schema.ts';
import { HttpError } from './auth.service.ts';
import { AuditService } from './audit.service.ts';

export const MESSAGE_EVENT_CHANNEL = 'events:messages';

export type MessagePriority = 'normal' | 'urgent';

export type CreateMessageInput = {
  senderUserId: string;
  senderRole: string | null;
  body: string;
  recipientUserId?: string | null | undefined;
  targetGateId?: number | null | undefined;
  targetRole?: string | null | undefined;
  priority?: MessagePriority | undefined;
};

export type MessageCreatedEvent = {
  type: 'MESSAGE_CREATED';
  message: {
    id: string;
    senderUserId: string;
    senderName: string;
    recipientUserId: string | null;
    targetGateId: number | null;
    targetRole: string | null;
    priority: string;
    body: string;
    createdAt: string;
  };
  recipientUserIds: string[];
};

export class MessageService {
  static async sendMessage(input: CreateMessageInput) {
    const trimmedBody = input.body?.trim();
    if (!trimmedBody) {
      throw new HttpError(400, 'Message body is required.');
    }
    if (trimmedBody.length > 1000) {
      throw new HttpError(400, 'Message body cannot exceed 1000 characters.');
    }

    const priority: MessagePriority =
      input.priority === 'urgent' ? 'urgent' : 'normal';

    const recipientUserId = input.recipientUserId ?? null;
    const targetGateId = input.targetGateId ?? null;
    const targetRole = input.targetRole?.trim() || null;

    if (
      targetGateId !== null &&
      (!Number.isInteger(targetGateId) || targetGateId < 1 || targetGateId > 5)
    ) {
      throw new HttpError(400, 'targetGateId must be between 1 and 5.');
    }

    // Guardrail: non-admins cannot broadcast to everyone or urgent-alert all gates
    const isAdmin =
      input.senderRole === 'super_admin' || input.senderRole === 'admin';
    if (!isAdmin && !recipientUserId && !targetRole && targetGateId === null) {
      throw new HttpError(
        403,
        'Only admins can send global broadcast messages.'
      );
    }

    const [sender] = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, input.senderUserId))
      .limit(1);

    if (!sender) {
      throw new HttpError(404, 'Sender not found.');
    }

    const [created] = await db
      .insert(messages)
      .values({
        senderUserId: input.senderUserId,
        recipientUserId,
        targetGateId,
        targetRole,
        priority,
        body: trimmedBody,
      })
      .returning();

    if (!created) {
      throw new HttpError(500, 'Failed to save message.');
    }

    const recipientUserIds = await this.resolveAudience({
      senderUserId: input.senderUserId,
      recipientUserId,
      targetGateId,
      targetRole,
    });

    const event: MessageCreatedEvent = {
      type: 'MESSAGE_CREATED',
      message: {
        id: created.id,
        senderUserId: created.senderUserId,
        senderName: sender.fullName,
        recipientUserId: created.recipientUserId,
        targetGateId: created.targetGateId,
        targetRole: created.targetRole,
        priority: created.priority,
        body: created.body,
        createdAt: created.createdAt.toISOString(),
      },
      recipientUserIds,
    };

    try {
      await redis.publish(MESSAGE_EVENT_CHANNEL, JSON.stringify(event));
    } catch (err) {
      console.error('[MESSAGE_PUBLISH_FAILED]', err);
    }

    if (priority === 'urgent') {
      await AuditService.record({
        actorUserId: input.senderUserId,
        action: 'URGENT_MESSAGE_SENT',
        target: created.id,
        metadata: {
          recipientUserId,
          targetGateId,
          targetRole,
          recipientCount: recipientUserIds.length,
        },
      });
    }

    return event.message;
  }

  static async resolveAudience(params: {
    senderUserId: string;
    recipientUserId: string | null;
    targetGateId: number | null;
    targetRole: string | null;
  }): Promise<string[]> {
    const conditions = [eq(users.isActive, true)];

    if (params.recipientUserId) {
      conditions.push(eq(users.id, params.recipientUserId));
    }
    if (params.targetGateId !== null) {
      conditions.push(eq(users.assignedGateId, params.targetGateId));
    }
    if (params.targetRole) {
      conditions.push(eq(roles.name, params.targetRole));
    }

    const rows = await db
      .selectDistinct({ id: users.id })
      .from(users)
      .leftJoin(userRoles, eq(users.id, userRoles.userId))
      .leftJoin(roles, eq(userRoles.roleId, roles.id))
      .where(and(...conditions));

    return rows
      .map((r) => r.id)
      .filter((id) => id !== params.senderUserId);
  }

  static async listForUser(params: {
    userId: string;
    role: string | null;
    assignedGateId: number | null;
    since?: Date | undefined;
    limit?: number | undefined;
  }) {
    const safeLimit = Math.min(Math.max(Number(params.limit) || 50, 1), 100);

    const visibilityClauses = [
      eq(messages.recipientUserId, params.userId),
      eq(messages.senderUserId, params.userId),
      and(
        isNull(messages.recipientUserId),
        isNull(messages.targetGateId),
        isNull(messages.targetRole)
      ),
    ];

    if (params.assignedGateId !== null) {
      visibilityClauses.push(eq(messages.targetGateId, params.assignedGateId));
    }
    if (params.role) {
      visibilityClauses.push(eq(messages.targetRole, params.role));
    }

    const filterClauses = [or(...visibilityClauses)];
    if (params.since && !Number.isNaN(params.since.getTime())) {
      filterClauses.push(gt(messages.createdAt, params.since));
    }

    const rows = await db
      .select({
        id: messages.id,
        senderUserId: messages.senderUserId,
        senderName: users.fullName,
        recipientUserId: messages.recipientUserId,
        targetGateId: messages.targetGateId,
        targetRole: messages.targetRole,
        priority: messages.priority,
        body: messages.body,
        createdAt: messages.createdAt,
        readAt: messageReads.readAt,
      })
      .from(messages)
      .innerJoin(users, eq(messages.senderUserId, users.id))
      .leftJoin(
        messageReads,
        and(
          eq(messageReads.messageId, messages.id),
          eq(messageReads.userId, params.userId)
        )
      )
      .where(and(...filterClauses))
      .orderBy(desc(messages.createdAt))
      .limit(safeLimit);

    return rows.reverse();
  }

  static async markAsRead(messageId: string, userId: string) {
    await db
      .insert(messageReads)
      .values({ messageId, userId })
      .onConflictDoNothing();
  }
}