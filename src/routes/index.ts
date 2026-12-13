import { Router } from 'express';
import authRoutes from './auth.routes.ts';
import attendeeRoutes from './attendee.routes.ts';
import checkinRoutes from './checkin.routes.ts';
import adminRoutes from './admin.routes.ts';
import messageRoutes from './message.routes.ts'
import deviceRoutes from './device.routes.ts';

const router = Router();


router.use('/auth', authRoutes);
router.use('/attendees', attendeeRoutes);
router.use('/checkins', checkinRoutes);
router.use('/admin', adminRoutes);
router.use('/messages', messageRoutes);
router.use('/devices', deviceRoutes);

export default router;