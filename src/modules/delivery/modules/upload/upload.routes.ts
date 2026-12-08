import { Router } from 'express';
import multer from 'multer';
import { DeliveryUploadController } from './upload.controller';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { authenticate, requireDeliveryPartner } from '../../../../common/middlewares/auth.middleware';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const router = Router();
const controller = new DeliveryUploadController();

router.use(authenticate, requireDeliveryPartner);

router.post('/', upload.single('file'), asyncHandler(controller.uploadSingle));
router.post('/multiple', upload.array('files', 6), asyncHandler(controller.uploadMultiple));

export const deliveryUploadRoutes = router;
