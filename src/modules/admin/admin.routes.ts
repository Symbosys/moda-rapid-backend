import { Router } from 'express';
import {
  authenticate,
  requireAdmin,
  requireAdminPermission,
  requireSuperAdmin,
} from '../../common/middlewares/auth.middleware';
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

const router = Router();
const controller = new AdminController();
const dashboardController = new AdminDashboardController();
const usersController = new AdminUsersController();
const vendorsController = new AdminVendorsController();
const ordersController = new AdminOrdersController();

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

export const adminRoutes = router;
