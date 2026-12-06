import { Router } from 'express';
import { authenticate } from '../middleware/auth.ts';
import { requirePermission } from '../middleware/rbac.ts';
import { AuthController } from '../controllers/auth.controller.ts';

const router = Router();

router.post('/login', AuthController.login);

export default router;