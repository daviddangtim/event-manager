import type { Request, Response, NextFunction } from 'express';
import { HttpError } from '../services/auth.service.ts';
import { DeviceService } from '../services/device.service.ts';

export class DeviceController {
  static async register(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) throw new HttpError(401, 'Unauthorized');

      const { token, platform } = req.body ?? {};
      await DeviceService.registerToken({
        userId,
        token: typeof token === 'string' ? token : '',
        platform: typeof platform === 'string' ? platform : 'android',
      });

      return res.status(200).json({ message: 'Device token registered.' });
    } catch (error) {
      next(error);
    }
  }

  static async unregister(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user?.id;
      if (!userId) throw new HttpError(401, 'Unauthorized');

      const { token } = req.body ?? {};
      if (typeof token !== 'string' || !token.trim()) {
        throw new HttpError(400, 'Push token is required.');
      }

      await DeviceService.deactivateToken(userId, token);
      return res.status(200).json({ message: 'Device token removed.' });
    } catch (error) {
      next(error);
    }
  }
}