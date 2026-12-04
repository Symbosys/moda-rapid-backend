import { Router } from 'express';
import { VendorNotificationController } from './notification.controller';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { authenticate } from '../../../../common/middlewares/auth.middleware';

const router = Router();
const controller = new VendorNotificationController();

router.use(authenticate);

router.get('/', asyncHandler(controller.getNotifications));
router.patch('/read-all', asyncHandler(controller.markAllRead));
router.patch('/:id/read', asyncHandler(controller.markAsRead));

export const vendorNotificationRoutes = router;
