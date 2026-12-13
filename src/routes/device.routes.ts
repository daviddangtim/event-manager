import { Router } from 'express';
import { authenticate } from '../middleware/auth.ts';
import { DeviceController } from '../controllers/device.controller.ts';

const router = Router();

router.post('/token', authenticate, DeviceController.register);
router.delete('/token', authenticate, DeviceController.unregister);

export default router;