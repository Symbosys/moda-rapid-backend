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

const router = Router();
const controller = new AdminController();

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

export const adminRoutes = router;
