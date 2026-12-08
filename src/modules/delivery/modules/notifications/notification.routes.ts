import { Router } from 'express';
import {
  authenticate,
  requireDeliveryPartner,
} from '../../../../common/middlewares/auth.middleware';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { DeliveryNotificationController } from './notification.controller';

const router = Router();
const controller = new DeliveryNotificationController();

router.use(authenticate, requireDeliveryPartner);

router.get('/', asyncHandler(controller.getNotifications));
router.patch('/read-all', asyncHandler(controller.markAllRead));
router.patch('/:notificationId/read', asyncHandler(controller.markRead));

export const deliveryNotificationRoutes = router;
