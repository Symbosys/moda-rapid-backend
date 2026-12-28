import { z } from 'zod';

export const createPackingProductSchema = z.object({
  title: z.string().trim().min(2).max(200),
  price: z.coerce.number().positive(),
  stockQuantity: z.coerce.number().int().min(0).default(0),
  minOrderQty: z.coerce.number().int().min(1).default(1),
  material: z.string().trim().max(100).default('Recycled Kraft Paper'),
  images: z.array(z.string().trim().min(1)).max(6).default([]),
  isActive: z.boolean().default(true),
});

export const packingIdParamSchema = z.object({
  id: z.string().trim().min(1),
});
