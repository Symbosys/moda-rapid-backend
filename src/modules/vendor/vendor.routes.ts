import { Router } from 'express';
import { VendorController } from './vendor.controller';
import { validateRequest } from '../../common/middlewares/validate.middleware';
import {
  RegisterVendorSchema,
  UpdateVendorProfileSchema,
  LoginVendorSchema,
  RequestVendorOtpSchema,
  VerifyVendorOtpSchema,
  RefreshVendorTokenSchema,
  VendorAnalyticsQuerySchema,
  UpdateVendorFcmTokenSchema,
} from './vendor.validator';
import { asyncHandler } from '../../common/utils/async-handler';
import { authenticate, optionalAuthenticate } from '../../common/middlewares/auth.middleware';

// Sub-modules
import { vendorStoreRoutes } from './modules/store/store.routes';
import { vendorProductRoutes } from './modules/products/product.routes';
import { vendorKycRoutes } from './modules/kyc/kyc.routes';
import { vendorOrderRoutes } from './modules/orders/order.routes';
import { vendorBankRoutes } from './modules/bank/bank.routes';
import { vendorWalletRoutes } from './modules/wallet/wallet.routes';
import { vendorNotificationRoutes } from './modules/notifications/notification.routes';
import { vendorUploadRoutes } from './modules/upload/upload.routes';

const router = Router();
const controller = new VendorController();

// 1. Vendor Public Auth Routes (Mobile Number + OTP & Token Lifecycle)
router.post('/request-otp', validateRequest({ body: RequestVendorOtpSchema }), asyncHandler(controller.requestOtp));
router.post('/verify-otp', validateRequest({ body: VerifyVendorOtpSchema }), asyncHandler(controller.verifyOtp));
router.post('/auth/request-otp', validateRequest({ body: RequestVendorOtpSchema }), asyncHandler(controller.requestOtp));
router.post('/auth/verify-otp', validateRequest({ body: VerifyVendorOtpSchema }), asyncHandler(controller.verifyOtp));
router.post('/auth/refresh', validateRequest({ body: RefreshVendorTokenSchema }), asyncHandler(controller.refreshToken));
router.post('/auth/logout', authenticate, asyncHandler(controller.logout));

// 2. Vendor Registration & Login
router.post('/register', optionalAuthenticate, validateRequest({ body: RegisterVendorSchema }), asyncHandler(controller.register));
router.post('/login', validateRequest({ body: LoginVendorSchema }), asyncHandler(controller.login));

// 3. Vendor Profile, Dashboard & Sales Analytics
router.get('/profile', authenticate, asyncHandler(controller.getProfile));
router.put(
  '/profile',
  authenticate,
  validateRequest({ body: UpdateVendorProfileSchema }),
  asyncHandler(controller.updateProfile)
);
router.patch(
  '/fcm-token',
  authenticate,
  validateRequest({ body: UpdateVendorFcmTokenSchema }),
  asyncHandler(controller.saveFcmToken)
);
router.post(
  '/fcm-token',
  authenticate,
  validateRequest({ body: UpdateVendorFcmTokenSchema }),
  asyncHandler(controller.saveFcmToken)
);
router.get('/dashboard', authenticate, asyncHandler(controller.getDashboard));
router.get(
  '/analytics',
  authenticate,
  validateRequest({ query: VendorAnalyticsQuerySchema }),
  asyncHandler(controller.getAnalytics)
);

// 4. Sub-Module Mounts (Bank, Store, KYC, Orders, Products/Inventory, Wallet, Notifications, Upload)
router.use('/bank', vendorBankRoutes);
router.use('/store', vendorStoreRoutes);
router.use('/kyc', vendorKycRoutes);
router.use('/orders', vendorOrderRoutes);
router.use('/products', vendorProductRoutes);
router.use('/wallet', vendorWalletRoutes);
router.use('/notifications', vendorNotificationRoutes);
router.use('/upload', vendorUploadRoutes);

export const vendorRoutes = router;
