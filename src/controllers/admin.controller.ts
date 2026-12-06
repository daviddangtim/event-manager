import type { Request, Response, NextFunction } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../config/db.ts';
import { roles, userRoles, users } from '../db/schema.ts';
import { AuditService } from '../services/audit.service.ts';
import { SessionService } from '../services/session.service.ts';
import { HttpError } from '../services/auth.service.ts';

function getParamId(req: Request): string {
  const raw = req.params.id;
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id || !id.trim()) {
    throw new HttpError(400, 'User id is required.');
  }
  return id.trim();
}

export class AdminController {
  static async getAuditLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const action =
        typeof req.query.action === 'string' ? req.query.action : undefined;
      const actorUserId =
        typeof req.query.actorUserId === 'string'
          ? req.query.actorUserId
          : undefined;
      const limit =
        typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

      const logs = await AuditService.list({ action, actorUserId, limit });
      return res.status(200).json({ logs });
    } catch (error) {
      next(error);
    }
  }

  static async getActiveStaffSessions(
    _req: Request,
    res: Response,
    next: NextFunction
  ) {
    try {
      const stats = await SessionService.getActiveStaffCounts();
      return res.status(200).json(stats);
    } catch (error) {
      next(error);
    }
  }

  static async updateUsherGate(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = getParamId(req);

      const rawGate = req.body?.assignedGateId;
      const parsedGate = Number(rawGate);
      if (
        typeof rawGate === 'boolean' ||
        rawGate === null ||
        rawGate === undefined ||
        rawGate === '' ||
        !Number.isInteger(parsedGate) ||
        parsedGate < 1 ||
        parsedGate > 5
      ) {
        throw new HttpError(
          400,
          'assignedGateId must be an integer between 1 and 5.'
        );
      }

      const [usher] = await db
        .select({
          id: users.id,
          email: users.email,
          assignedGateId: users.assignedGateId,
          roleName: roles.name,
        })
        .from(users)
        .innerJoin(userRoles, eq(users.id, userRoles.userId))
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(and(eq(users.id, userId), eq(roles.name, 'usher')))
        .limit(1);

      if (!usher) {
        throw new HttpError(404, 'Usher not found.');
      }

      const [updated] = await db
        .update(users)
        .set({ assignedGateId: parsedGate })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          assignedGateId: users.assignedGateId,
        });

      if (!updated) {
        throw new HttpError(500, 'Failed to update usher gate.');
      }

      await AuditService.record({
        actorUserId: req.user?.id ?? null,
        action: 'USHER_GATE_UPDATED',
        target: updated.email,
        metadata: {
          userId: updated.id,
          previousGateId: usher.assignedGateId,
          newGateId: parsedGate,
        },
      });

      return res.status(200).json({
        message: `Usher assigned to gate ${parsedGate}.`,
        user: updated,
      });
    } catch (error) {
      next(error);
    }
  }

  static async updateUserStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = getParamId(req);

      if (typeof req.body?.isActive !== 'boolean') {
        throw new HttpError(400, 'isActive must be a boolean.');
      }

      const nextActive = req.body.isActive;

      if (!nextActive && req.user?.id === userId) {
        throw new HttpError(400, 'You cannot deactivate your own account.');
      }

      const [updated] = await db
        .update(users)
        .set({ isActive: nextActive })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          isActive: users.isActive,
        });

      if (!updated) {
        throw new HttpError(404, 'User not found.');
      }

      if (!nextActive) {
        await SessionService.deleteSession(updated.id);
      }

      await AuditService.record({
        actorUserId: req.user?.id ?? null,
        action: nextActive ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED',
        target: updated.email,
        metadata: {
          userId: updated.id,
          isActive: nextActive,
        },
      });

      return res.status(200).json({
        message: nextActive
          ? 'User activated.'
          : 'User deactivated and session cleared.',
        user: updated,
      });
    } catch (error) {
      next(error);
    }
  }
}