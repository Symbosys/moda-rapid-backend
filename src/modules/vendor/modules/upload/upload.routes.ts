import { Router } from 'express';
import multer from 'multer';
import { VendorUploadController } from './upload.controller';
import { asyncHandler } from '../../../../common/utils/async-handler';
import { authenticate } from '../../../../common/middlewares/auth.middleware';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const router = Router();
const controller = new VendorUploadController();

router.use(authenticate);

router.post('/', upload.single('file'), asyncHandler(controller.uploadSingle));
router.post('/multiple', upload.array('files', 6), asyncHandler(controller.uploadMultiple));

export const vendorUploadRoutes = router;
