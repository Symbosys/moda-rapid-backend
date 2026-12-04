import { Router } from 'express';
import { VendorBankController } from './bank.controller';
import { validateRequest } from '../../../../common/middlewares/validate.middleware';
import { AddVendorBankSchema, UpdateVendorBankSchema } from './bank.validator';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { authenticate } from '../../../../common/middlewares/auth.middleware';

const router = Router();
const controller = new VendorBankController();

router.use(authenticate);

router.post('/', validateRequest({ body: AddVendorBankSchema }), asyncHandler(controller.addBank));
router.get('/', asyncHandler(controller.getMyBanks));
router.put('/:id', validateRequest({ body: UpdateVendorBankSchema }), asyncHandler(controller.updateBank));

export const vendorBankRoutes = router;
