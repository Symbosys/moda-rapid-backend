import { Router } from 'express';
import {
  authenticate,
  requireDeliveryPartner,
} from '../../../../common/middlewares/auth.middleware';
import { validateRequest } from '../../../../common/middlewares/validate.middleware';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { DeliveryEarningsController } from './earnings.controller';
import {
  DeliveryTransactionsQuerySchema,
  WithdrawDeliveryEarningsSchema,
} from './earnings.validator';

const router = Router();
const controller = new DeliveryEarningsController();

router.use(authenticate, requireDeliveryPartner);

router.get('/', asyncHandler(controller.getEarnings));
router.get(
  '/transactions',
  validateRequest({ query: DeliveryTransactionsQuerySchema }),
  asyncHandler(controller.getTransactions)
);
router.post(
  '/withdraw',
  validateRequest({ body: WithdrawDeliveryEarningsSchema }),
  asyncHandler(controller.withdraw)
);

export const deliveryEarningsRoutes = router;
