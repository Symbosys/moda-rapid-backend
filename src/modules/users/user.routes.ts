import { Router } from 'express';
import { UserController } from './user.controller';
import { validateRequest } from '../../common/middlewares/validate.middleware';
import { UpdateUserProfileSchema, UpdateUserFcmTokenSchema } from './user.validator';
import { asyncHandler } from '../../common/utils/async-handler';
import { authenticate } from '../../common/middlewares/auth.middleware';

const router = Router();
const controller = new UserController();

router.use(authenticate);

router.get('/profile', asyncHandler(controller.getProfile));
router.put('/profile', validateRequest({ body: UpdateUserProfileSchema }), asyncHandler(controller.updateProfile));
router.put('/profile/update', validateRequest({ body: UpdateUserProfileSchema }), asyncHandler(controller.updateProfile));
router.patch('/fcm-token', validateRequest({ body: UpdateUserFcmTokenSchema }), asyncHandler(controller.saveFcmToken));
router.post('/fcm-token', validateRequest({ body: UpdateUserFcmTokenSchema }), asyncHandler(controller.saveFcmToken));
router.delete('/account', asyncHandler(controller.deleteAccount));
router.delete('/profile', asyncHandler(controller.deleteAccount));

export const userRoutes = router;
