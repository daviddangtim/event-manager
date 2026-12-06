import type { Request, Response, NextFunction } from 'express';
import { AuditService } from '../services/audit.service.ts';
import { SessionService } from '../services/session.service.ts';

export class AdminController {
  static async getAuditLogs(req: Request, res: Response, next: NextFunction) {
    try {
      const action = typeof req.query.action === 'string' ? req.query.action : undefined;
      const actorUserId =
        typeof req.query.actorUserId === 'string' ? req.query.actorUserId : undefined;
      const limit =
        typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

      const logs = await AuditService.list({ action, actorUserId, limit });
      return res.status(200).json({ logs });
    } catch (error) {
      next(error);
    }
  }
  static async getActiveStaffSessions(req: Request, res: Response, next: NextFunction ) {
      try {
        const stats = await SessionService.getActiveStaffCounts();
        return res.status(200).json(stats);
      } catch (error) {
        next(error);
      }
    }
}