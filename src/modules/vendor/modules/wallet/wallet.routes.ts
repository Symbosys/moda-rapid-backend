import { Router } from 'express';
import { VendorWalletController } from './wallet.controller';
import { validateRequest } from '../../../../common/middlewares/validate.middleware';
import {
  WalletStatementQuerySchema,
  WalletTransactionsQuerySchema,
  WithdrawFundsSchema,
} from './wallet.validator';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { authenticate } from '../../../../common/middlewares/auth.middleware';

const router = Router();
const controller = new VendorWalletController();

router.use(authenticate);

router.get('/', asyncHandler(controller.getWallet));
router.get(
  '/transactions',
  validateRequest({ query: WalletTransactionsQuerySchema }),
  asyncHandler(controller.getTransactions)
);
router.post(
  '/withdraw',
  validateRequest({ body: WithdrawFundsSchema }),
  asyncHandler(controller.withdraw)
);
router.get(
  '/statement',
  validateRequest({ query: WalletStatementQuerySchema }),
  asyncHandler(controller.getStatement)
);

export const vendorWalletRoutes = router;
