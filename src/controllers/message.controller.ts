import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../config/db.ts';
import { users } from '../db/schema.ts';
import { HttpError } from '../services/auth.service.ts';
import { MessageService } from '../services/message.service.ts';

export class MessageController {
  static async send(req: Request, res: Response, next: NextFunction) {
    try {
      const senderUserId = req.user?.id;
      if (!senderUserId) {
        throw new HttpError(401, 'Unauthorized');
      }

      const { body, recipientUserId, targetGateId, targetRole, priority } =
        req.body ?? {};

      const parsedGateId =
        targetGateId !== undefined && targetGateId !== null
          ? Number(targetGateId)
          : null;

      const message = await MessageService.sendMessage({
        senderUserId,
        senderRole: req.user?.role ?? null,
        body: typeof body === 'string' ? body : '',
        recipientUserId:
          typeof recipientUserId === 'string' ? recipientUserId : null,
        targetGateId: parsedGateId,
        targetRole: typeof targetRole === 'string' ? targetRole : null,
        priority: priority === 'urgent' ? 'urgent' : 'normal',
      });

      return res.status(201).json({ message });
    } catch (error) {
      next(error);
    }
  }

  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        throw new HttpError(401, 'Unauthorized');
      }

      // Read fresh assignedGateId from DB in case an admin reassigned the usher mid-event
      const [currentUser] = await db
        .select({ assignedGateId: users.assignedGateId })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const since =
        typeof req.query.since === 'string'
          ? new Date(req.query.since)
          : undefined;
      const limit =
        typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

      const items = await MessageService.listForUser({
        userId,
        role: req.user?.role ?? null,
        assignedGateId: currentUser?.assignedGateId ?? null,
        since,
        limit,
      });

      return res.status(200).json({ messages: items });
    } catch (error) {
      next(error);
    }
  }

  static async markRead(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      const rawId = req.params.id;
      const messageId = Array.isArray(rawId) ? rawId[0] : rawId;

      if (!userId) throw new HttpError(401, 'Unauthorized');
      if (!messageId) throw new HttpError(400, 'Message id is required.');

      await MessageService.markAsRead(messageId, userId);
      return res.status(200).json({ message: 'Marked as read.' });
    } catch (error) {
      next(error);
    }
  }
}