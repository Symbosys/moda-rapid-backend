import { Router } from 'express';
import {
  authenticate,
  requireDeliveryPartner,
} from '../../../../common/middlewares/auth.middleware';
import { validateRequest } from '../../../../common/middlewares/validate.middleware';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { DeliveryOrderController } from './order.controller';
import {
  DeliveryOrderParamsSchema,
  DeliveryOrdersQuerySchema,
  RejectDeliveryOrderSchema,
  UpdateDeliveryOrderStatusSchema,
} from './order.validator';

const router = Router();
const controller = new DeliveryOrderController();

router.use(authenticate, requireDeliveryPartner);

router.get('/available', asyncHandler(controller.getAvailableOrders));
router.get(
  '/',
  validateRequest({ query: DeliveryOrdersQuerySchema }),
  asyncHandler(controller.getOrders)
);
router.get(
  '/:orderId',
  validateRequest({ params: DeliveryOrderParamsSchema }),
  asyncHandler(controller.getOrderDetails)
);
router.post(
  '/:orderId/accept',
  validateRequest({ params: DeliveryOrderParamsSchema }),
  asyncHandler(controller.acceptOrder)
);
router.post(
  '/:orderId/reject',
  validateRequest({
    params: DeliveryOrderParamsSchema,
    body: RejectDeliveryOrderSchema,
  }),
  asyncHandler(controller.rejectOrder)
);
router.patch(
  '/:orderId/status',
  validateRequest({
    params: DeliveryOrderParamsSchema,
    body: UpdateDeliveryOrderStatusSchema,
  }),
  asyncHandler(controller.updateOrderStatus)
);

export const deliveryOrderRoutes = router;
