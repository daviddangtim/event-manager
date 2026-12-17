import type { Request, Response, NextFunction } from 'express';
import { HttpError } from '../services/auth.service.ts';
import { PushService } from '../services/push.service.ts';

export class PushController {
  static getVapidPublicKey(_req: Request, res: Response) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    if (!publicKey) {
      return res.status(500).json({ message: 'VAPID public key not configured.' });
    }
    return res.status(200).json({ publicKey });
  }

  static async subscribe(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) throw new HttpError(401, 'Unauthorized');

      await PushService.saveSubscription({
        userId,
        subscription: req.body,
        userAgent: req.headers['user-agent'],
      });

      return res.status(200).json({ message: 'Web push subscription saved.' });
    } catch (error) {
      next(error);
    }
  }

  static async unsubscribe(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) throw new HttpError(401, 'Unauthorized');

      const { endpoint } = req.body ?? {};
      if (typeof endpoint !== 'string' || !endpoint.trim()) {
        throw new HttpError(400, 'Subscription endpoint is required.');
      }

      await PushService.deactivateSubscription(userId, endpoint);
      return res.status(200).json({ message: 'Web push subscription removed.' });
    } catch (error) {
      next(error);
    }
  }
}