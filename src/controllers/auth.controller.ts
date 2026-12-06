import type { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.ts';


const ALLOWED_CREATED_ROLES = ['registrar', 'usher'] as const;

export class AuthController {
  static async login(req: Request, res: Response, next: NextFunction) {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ message: 'Email and password required' });
      }
      const result = await AuthService.login(email, password);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  static async registerStaff(req: Request, res: Response, next: NextFunction) {
      try {
        const { fullName, email, password, role, assignedGateId } = req.body;
  
        const createdUser = await AuthService.registerStaff({
                fullName,
                email,
                password,
                role,
                assignedGateId,
                ...(req.user?.id !== undefined ? { actorUserId: req.user.id } : {}),
              });
  
        return res.status(201).json({
          message: `${createdUser.role} account created successfully.`,
          user: createdUser,
        });
      } catch (error) {
        next(error);
      }
  }

  
  
}
