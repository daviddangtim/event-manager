import { Router } from 'express';
import { authenticate } from '../middleware/auth.ts';
import { requirePermission } from '../middleware/rbac.ts';
import { AuthController } from '../controllers/auth.controller.ts';


const router = Router();

router.post(
  '/register',
  authenticate,
  requirePermission('super_admin'),
  AuthController.registerStaff
)

router.get(
  '/admin/active-staff',
  authenticate,
  requirePermission('admin:observe'),
  AuthController.getActiveStaffSessions
);

export default router;