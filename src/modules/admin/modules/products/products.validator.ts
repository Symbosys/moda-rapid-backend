import { z } from 'zod';

export const createAdminProductSchema = z.object({
  name: z.string().trim().min(2).max(200),
  brand: z.string().trim().min(1).max(100).default('ModaRappid'),
  description: z.string().trim().optional(),
  categoryId: z.string().trim().min(1, 'Category is required'),
  subCategoryId: z.string().trim().optional(),
  storeId: z.string().trim().optional(),
  sellingPrice: z.coerce.number().positive(),
  marketPrice: z.coerce.number().positive().optional(),
  color: z.string().trim().default('Multi'),
  sizes: z.array(z.string().trim().min(1)).default(['M']),
  stock: z.coerce.number().int().min(0).default(20),
  isActive: z.boolean().default(true),
  images: z.array(z.string().trim().min(1)).max(6).default([]),
});

export const updateAdminProductSchema = createAdminProductSchema.partial();

export const productIdParamSchema = z.object({
  id: z.string().trim().min(1),
});
