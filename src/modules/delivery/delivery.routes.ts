import { RequestHandler, Router } from 'express';
import {
  authenticate,
  requireDeliveryPartner,
} from '../../common/middlewares/auth.middleware';
import { authRateLimiter } from '../../common/middlewares/rate-limiter.middleware';
import { validateRequest } from '../../common/middlewares/validate.middleware';
import { asyncHandler } from '../../common/utils/async-handler';
import { DeliveryController } from './delivery.controller';
import {
  DeliveryKycSubmitSchema,
  DeliveryOnboardingSchema,
  RefreshDeliveryTokenSchema,
  RequestDeliveryOtpSchema,
  UpdateDeliveryProfileSchema,
  VerifyDeliveryOtpSchema,
} from './delivery.validator';
import { deliveryUploadRoutes } from './modules/upload/upload.routes';

const router = Router();
const controller = new DeliveryController();
const otpGuards: RequestHandler[] =
  process.env.NODE_ENV === 'production' ? [authRateLimiter] : [];

// Phase 1: Delivery Subsystem Health Probe
router.get('/health', asyncHandler(controller.getHealth));

// Phase 2: Public Rider Auth & Session Lifecycle
router.post(
  '/auth/request-otp',
  ...otpGuards,
  validateRequest({ body: RequestDeliveryOtpSchema }),
  asyncHandler(controller.requestOtp)
);
router.post(
  '/auth/verify-otp',
  ...otpGuards,
  validateRequest({ body: VerifyDeliveryOtpSchema }),
  asyncHandler(controller.verifyOtp)
);
router.post(
  '/auth/refresh',
  validateRequest({ body: RefreshDeliveryTokenSchema }),
  asyncHandler(controller.refreshToken)
);
router.post(
  '/auth/logout',
  authenticate,
  requireDeliveryPartner,
  asyncHandler(controller.logout)
);

// Phase 2: Rider Profile, Onboarding Steps, KYC & Document Upload
router.get(
  '/profile',
  authenticate,
  requireDeliveryPartner,
  asyncHandler(controller.getProfile)
);
router.patch(
  '/profile',
  authenticate,
  requireDeliveryPartner,
  validateRequest({ body: UpdateDeliveryProfileSchema }),
  asyncHandler(controller.updateProfile)
);
router.put(
  '/profile',
  authenticate,
  requireDeliveryPartner,
  validateRequest({ body: UpdateDeliveryProfileSchema }),
  asyncHandler(controller.updateProfile)
);
router.post(
  '/onboarding',
  authenticate,
  requireDeliveryPartner,
  validateRequest({ body: DeliveryOnboardingSchema }),
  asyncHandler(controller.saveOnboarding)
);
router.post(
  '/kyc/submit',
  authenticate,
  requireDeliveryPartner,
  validateRequest({ body: DeliveryKycSubmitSchema }),
  asyncHandler(controller.submitKyc)
);
router.get(
  '/kyc/status',
  authenticate,
  requireDeliveryPartner,
  asyncHandler(controller.getKycStatus)
);
router.post(
  '/kyc/demo-approve',
  authenticate,
  requireDeliveryPartner,
  asyncHandler(controller.demoApproveKyc)
);

router.use('/upload', deliveryUploadRoutes);

export const deliveryRoutes = router;
