import { z } from 'zod';

export const adminLoginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const adminRefreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const createAdminSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email is required').max(255),
  mobile: z.string().trim().min(8).max(20).optional(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  role: z.enum(['ADMIN', 'SUB_ADMIN']).default('SUB_ADMIN'),
  permissions: z.array(z.string().trim().min(1)).optional(),
});

export const updateAdminPermissionsSchema = z.object({
  permissions: z.array(z.string().trim().min(1)).min(1, 'At least one permission is required'),
});

export const updateAdminStatusSchema = z.object({
  isActive: z.boolean(),
});

export const adminIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Admin ID is required'),
});

export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type CreateAdminInput = z.infer<typeof createAdminSchema>;
export type UpdateAdminPermissionsInput = z.infer<typeof updateAdminPermissionsSchema>;
export type UpdateAdminStatusInput = z.infer<typeof updateAdminStatusSchema>;
