import { z } from 'zod';

export const listVendorsQuerySchema = z.object({
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const vendorIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Vendor/Store ID is required'),
});

export const updateVendorStatusSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'BLOCKED']),
  reason: z.string().trim().max(500).optional(),
});

export const createVendorOwnerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150).optional(),
  mobile: z.string().trim().min(8).max(15),
  businessName: z.string().trim().max(150).optional(),
});

export const updateVendorOwnerSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().max(150).optional(),
  mobile: z.string().trim().min(8).max(15).optional(),
  isActive: z.boolean().optional(),
  isApproved: z.boolean().optional(),
});
