import { Router } from 'express';
import { authenticate } from '../middleware/auth.ts';
import { requirePermission } from '../middleware/rbac.ts';
import { AdminController } from '../controllers/admin.controller.ts';
import { AuthController } from '../controllers/auth.controller.ts';

const router = Router();

router.post(
  '/register',
  authenticate,
  requirePermission('staff:register'),
  AuthController.registerStaff
)

router.get(
  '/active-staff',
  authenticate,
  requirePermission('admin:observe'),
  AdminController.getActiveStaffSessions
);

router.get(
  '/audit-logs',
  authenticate,
  requirePermission('admin:observe'),
  AdminController.getAuditLogs
);

router.patch(
  '/users/:id/gate',
  authenticate,
  requirePermission('users:manage'),
  AdminController.updateUsherGate
);

router.patch(
  '/users/:id/status',
  authenticate,
  requirePermission('users:manage'),
  AdminController.updateUserStatus
);

export default router;