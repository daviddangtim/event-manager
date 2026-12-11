import { Router } from 'express';
import { authenticate } from '../middleware/auth.ts';
import { MessageController } from '../controllers/message.controller.ts';

const router = Router();

router.post('/', authenticate, MessageController.send);
router.get('/', authenticate, MessageController.list);
router.post('/:id/read', authenticate, MessageController.markRead);

export default router;