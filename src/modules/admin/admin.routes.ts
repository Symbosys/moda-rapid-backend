import { Router } from 'express';
import multer from 'multer';
import {
  authenticate,
  requireAdmin,
  requireAdminPermission,
  requireSuperAdmin,
} from '../../common/middlewares/auth.middleware';
import { asyncHandler } from '../../common/utils/async-handler';
import { validateRequest } from '../../common/middlewares/validate.middleware';
import { AdminController } from './admin.controller';
import {
  adminIdParamSchema,
  adminLoginSchema,
  adminRefreshSchema,
  createAdminSchema,
  updateAdminPermissionsSchema,
  updateAdminStatusSchema,
} from './admin.validator';
import { AdminDashboardController } from './modules/dashboard/dashboard.controller';
import { AdminUsersController } from './modules/users/users.controller';
import {
  listUsersQuerySchema,
  updateUserStatusSchema,
  userIdParamSchema,
} from './modules/users/users.validator';
import { AdminVendorsController } from './modules/vendors/vendors.controller';
import {
  createVendorOwnerSchema,
  listVendorsQuerySchema,
  updateVendorOwnerSchema,
  updateVendorStatusSchema,
  vendorIdParamSchema,
} from './modules/vendors/vendors.validator';
import { AdminOrdersController } from './modules/orders/orders.controller';
import { listOrdersQuerySchema, orderIdParamSchema } from './modules/orders/orders.validator';
import { AdminCategoriesController } from './modules/categories/categories.controller';
import {
  categoryIdParamSchema,
  createCategorySchema,
  updateCategorySchema,
} from './modules/categories/categories.validator';
import { AdminProductsController } from './modules/products/products.controller';
import {
  createAdminProductSchema,
  productIdParamSchema,
  updateAdminProductSchema,
} from './modules/products/products.validator';
import { AdminUploadController } from './modules/upload/upload.controller';
import { AdminDeliveryController } from './modules/delivery/delivery.controller';
import {
  createGigSchema,
  deliveryPartnerIdParamSchema,
  slotIdParamSchema,
  updateDeliveryStatusSchema,
  updateGigSlotSchema,
} from './modules/delivery/delivery.validator';
import { AdminPaymentsController } from './modules/payments/payments.controller';
import { AdminSubscriptionsController } from './modules/subscriptions/subscriptions.controller';
import {
  createSubscriptionPlanSchema,
  subscriptionIdParamSchema,
  updateSubscriptionPlanSchema,
} from './modules/subscriptions/subscriptions.validator';
import { AdminOffersController } from './modules/offers/offers.controller';
import {
  createOfferSchema,
  offerIdParamSchema,
  updateOfferSchema,
} from './modules/offers/offers.validator';
import { AdminAdvertisementsController } from './modules/advertisements/advertisements.controller';
import {
  advertisementIdParamSchema,
  createAdvertisementSchema,
  updateAdvertisementSchema,
} from './modules/advertisements/advertisements.validator';
import { AdminPackingController } from './modules/packing/packing.controller';
import {
  createPackingProductSchema,
  packingIdParamSchema,
} from './modules/packing/packing.validator';
import { AdminSettingsController } from './modules/settings/settings.controller';
import { upsertSettingSchema } from './modules/settings/settings.validator';
import { AdminLegalController } from './modules/legal/legal.controller';
import { upsertLegalDocSchema } from './modules/legal/legal.validator';
import { AdminSupportController } from './modules/support/support.controller';
import {
  replySupportSchema,
  supportSessionIdParamSchema,
  updateSupportStatusSchema,
} from './modules/support/support.validator';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const router = Router();
const controller = new AdminController();
const dashboardController = new AdminDashboardController();
const usersController = new AdminUsersController();
const vendorsController = new AdminVendorsController();
const ordersController = new AdminOrdersController();
const categoriesController = new AdminCategoriesController();
const productsController = new AdminProductsController();
const uploadController = new AdminUploadController();
const deliveryController = new AdminDeliveryController();
const paymentsController = new AdminPaymentsController();
const subscriptionsController = new AdminSubscriptionsController();
const offersController = new AdminOffersController();
const adsController = new AdminAdvertisementsController();
const packingController = new AdminPackingController();
const settingsController = new AdminSettingsController();
const legalController = new AdminLegalController();
const supportController = new AdminSupportController();

// Admin Auth
router.post('/auth/login', validateRequest({ body: adminLoginSchema }), controller.login);
router.post('/auth/refresh', validateRequest({ body: adminRefreshSchema }), controller.refreshToken);
router.post('/auth/logout', authenticate, requireAdmin, controller.logout);
router.get('/auth/me', authenticate, requireAdmin, controller.getMe);

// Admin & Sub-Admin Management (RBAC protected)
router.get(
  '/admins',
  authenticate,
  requireAdmin,
  requireAdminPermission('admin-management'),
  controller.listAdmins
);
router.post(
  '/admins',
  authenticate,
  requireSuperAdmin,
  validateRequest({ body: createAdminSchema }),
  controller.createAdmin
);
router.patch(
  '/admins/:id/permissions',
  authenticate,
  requireSuperAdmin,
  validateRequest({ params: adminIdParamSchema, body: updateAdminPermissionsSchema }),
  controller.updatePermissions
);
router.patch(
  '/admins/:id/status',
  authenticate,
  requireSuperAdmin,
  validateRequest({ params: adminIdParamSchema, body: updateAdminStatusSchema }),
  controller.updateStatus
);
router.delete(
  '/admins/:id',
  authenticate,
  requireSuperAdmin,
  validateRequest({ params: adminIdParamSchema }),
  controller.deleteAdmin
);

// Dashboard Analytics
router.get(
  '/dashboard',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  dashboardController.getOverview
);

// Users Management
router.get(
  '/users',
  authenticate,
  requireAdmin,
  requireAdminPermission('users'),
  validateRequest({ query: listUsersQuerySchema }),
  usersController.listUsers
);
router.get(
  '/users/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('users'),
  validateRequest({ params: userIdParamSchema }),
  usersController.getUserById
);
router.patch(
  '/users/:id/status',
  authenticate,
  requireAdmin,
  requireAdminPermission('users'),
  validateRequest({ params: userIdParamSchema, body: updateUserStatusSchema }),
  usersController.updateUserStatus
);
router.delete(
  '/users/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('users'),
  validateRequest({ params: userIdParamSchema }),
  usersController.deleteUser
);

// Vendors & Vendor Owners
router.get(
  '/vendors',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  validateRequest({ query: listVendorsQuerySchema }),
  vendorsController.listVendors
);
router.get(
  '/vendors/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  validateRequest({ params: vendorIdParamSchema }),
  vendorsController.getVendorById
);
router.patch(
  '/vendors/:id/status',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  validateRequest({ params: vendorIdParamSchema, body: updateVendorStatusSchema }),
  vendorsController.updateVendorStatus
);
router.get(
  '/vendor-owners',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  vendorsController.listVendorOwners
);
router.post(
  '/vendor-owners',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  validateRequest({ body: createVendorOwnerSchema }),
  vendorsController.createVendorOwner
);
router.patch(
  '/vendor-owners/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  validateRequest({ params: vendorIdParamSchema, body: updateVendorOwnerSchema }),
  vendorsController.updateVendorOwner
);

// Orders Management
router.get(
  '/orders',
  authenticate,
  requireAdmin,
  requireAdminPermission('orders'),
  validateRequest({ query: listOrdersQuerySchema }),
  ordersController.listOrders
);
router.get(
  '/orders/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('orders'),
  validateRequest({ params: orderIdParamSchema }),
  ordersController.getOrderById
);

// Categories & Sub-Categories
router.get(
  '/categories',
  authenticate,
  requireAdmin,
  requireAdminPermission('categories'),
  categoriesController.listCategories
);
router.post(
  '/categories',
  authenticate,
  requireAdmin,
  requireAdminPermission('categories'),
  validateRequest({ body: createCategorySchema }),
  categoriesController.createCategory
);
router.patch(
  '/categories/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('categories'),
  validateRequest({ params: categoryIdParamSchema, body: updateCategorySchema }),
  categoriesController.updateCategory
);
router.get(
  '/sub-categories',
  authenticate,
  requireAdmin,
  requireAdminPermission('categories'),
  categoriesController.listSubCategories
);
router.post(
  '/sub-categories',
  authenticate,
  requireAdmin,
  requireAdminPermission('categories'),
  validateRequest({ body: createCategorySchema }),
  categoriesController.createCategory
);
router.patch(
  '/sub-categories/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('categories'),
  validateRequest({ params: categoryIdParamSchema, body: updateCategorySchema }),
  categoriesController.updateCategory
);

// Products & Multi-Image Upload
router.get(
  '/products',
  authenticate,
  requireAdmin,
  requireAdminPermission('products'),
  productsController.listProducts
);
router.post(
  '/products',
  authenticate,
  requireAdmin,
  requireAdminPermission('products'),
  validateRequest({ body: createAdminProductSchema }),
  productsController.createProduct
);
router.patch(
  '/products/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('products'),
  validateRequest({ params: productIdParamSchema, body: updateAdminProductSchema }),
  productsController.updateProduct
);
router.post(
  '/upload/multiple',
  authenticate,
  requireAdmin,
  upload.array('files', 6),
  asyncHandler(uploadController.uploadMultiple)
);

// Delivery Partners & Gigs
router.get(
  '/delivery-partners',
  authenticate,
  requireAdmin,
  requireAdminPermission('delivery-partners'),
  deliveryController.listPartners
);
router.get(
  '/delivery-partners/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('delivery-partners'),
  validateRequest({ params: deliveryPartnerIdParamSchema }),
  deliveryController.getPartnerById
);
router.patch(
  '/delivery-partners/:id/status',
  authenticate,
  requireAdmin,
  requireAdminPermission('delivery-partners'),
  validateRequest({ params: deliveryPartnerIdParamSchema, body: updateDeliveryStatusSchema }),
  deliveryController.updatePartnerStatus
);
router.get(
  '/delivery-gigs',
  authenticate,
  requireAdmin,
  requireAdminPermission('delivery-partners'),
  deliveryController.listGigs
);
router.post(
  '/delivery-gigs',
  authenticate,
  requireAdmin,
  requireAdminPermission('delivery-partners'),
  validateRequest({ body: createGigSchema }),
  deliveryController.createGig
);
router.patch(
  '/delivery-gigs/slots/:slotId',
  authenticate,
  requireAdmin,
  requireAdminPermission('delivery-partners'),
  validateRequest({ params: slotIdParamSchema, body: updateGigSlotSchema }),
  deliveryController.updateGigSlot
);
router.delete(
  '/delivery-gigs/slots/:slotId',
  authenticate,
  requireAdmin,
  requireAdminPermission('delivery-partners'),
  validateRequest({ params: slotIdParamSchema }),
  deliveryController.deleteGigSlot
);

// Payments Dashboard
router.get(
  '/payments/dashboard',
  authenticate,
  requireAdmin,
  requireAdminPermission('payments'),
  paymentsController.getDashboard
);

// Subscriptions
router.get(
  '/subscriptions',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  subscriptionsController.listPlans
);
router.post(
  '/subscriptions',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  validateRequest({ body: createSubscriptionPlanSchema }),
  subscriptionsController.createPlan
);
router.patch(
  '/subscriptions/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  validateRequest({ params: subscriptionIdParamSchema, body: updateSubscriptionPlanSchema }),
  subscriptionsController.updatePlan
);
router.delete(
  '/subscriptions/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  validateRequest({ params: subscriptionIdParamSchema }),
  subscriptionsController.deletePlan
);
router.get(
  '/vendor-subscriptions',
  authenticate,
  requireAdmin,
  requireAdminPermission('vendors'),
  subscriptionsController.listVendorSubscriptions
);

// Offers & Coupons
router.get(
  '/offers',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  offersController.listOffers
);
router.post(
  '/offers',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  validateRequest({ body: createOfferSchema }),
  offersController.createOffer
);
router.patch(
  '/offers/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  validateRequest({ params: offerIdParamSchema, body: updateOfferSchema }),
  offersController.updateOffer
);
router.delete(
  '/offers/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  validateRequest({ params: offerIdParamSchema }),
  offersController.deleteOffer
);

// Advertisements / Banners
router.get(
  '/advertisements',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  adsController.listAds
);
router.post(
  '/advertisements',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  validateRequest({ body: createAdvertisementSchema }),
  adsController.createAd
);
router.patch(
  '/advertisements/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  validateRequest({ params: advertisementIdParamSchema, body: updateAdvertisementSchema }),
  adsController.updateAd
);
router.delete(
  '/advertisements/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  validateRequest({ params: advertisementIdParamSchema }),
  adsController.deleteAd
);

// Packing Bags
router.get(
  '/packing-bags/products',
  authenticate,
  requireAdmin,
  requireAdminPermission('products'),
  packingController.listProducts
);
router.post(
  '/packing-bags/products',
  authenticate,
  requireAdmin,
  requireAdminPermission('products'),
  validateRequest({ body: createPackingProductSchema }),
  packingController.createProduct
);
router.delete(
  '/packing-bags/products/:id',
  authenticate,
  requireAdmin,
  requireAdminPermission('products'),
  validateRequest({ params: packingIdParamSchema }),
  packingController.deleteProduct
);
router.get(
  '/packing-bags/orders',
  authenticate,
  requireAdmin,
  requireAdminPermission('products'),
  packingController.listOrders
);

// Settings
router.get(
  '/settings',
  authenticate,
  requireAdmin,
  requireAdminPermission('settings'),
  settingsController.listSettings
);
router.post(
  '/settings',
  authenticate,
  requireAdmin,
  requireAdminPermission('settings'),
  validateRequest({ body: upsertSettingSchema }),
  settingsController.upsertSetting
);

// Legal Pages
router.get(
  '/legal-documents',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  legalController.listDocuments
);
router.put(
  '/legal-documents',
  authenticate,
  requireAdmin,
  requireAdminPermission('dashboard'),
  validateRequest({ body: upsertLegalDocSchema }),
  legalController.upsertDocument
);

// Support Desk
router.get(
  '/support/sessions',
  authenticate,
  requireAdmin,
  requireAdminPermission('support'),
  supportController.listSessions
);
router.post(
  '/support/sessions/:id/reply',
  authenticate,
  requireAdmin,
  requireAdminPermission('support'),
  validateRequest({ params: supportSessionIdParamSchema, body: replySupportSchema }),
  supportController.replyToSession
);
router.patch(
  '/support/sessions/:id/status',
  authenticate,
  requireAdmin,
  requireAdminPermission('support'),
  validateRequest({ params: supportSessionIdParamSchema, body: updateSupportStatusSchema }),
  supportController.updateStatus
);

export const adminRoutes = router;
