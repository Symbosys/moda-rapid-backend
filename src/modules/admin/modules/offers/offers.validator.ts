import { z } from 'zod';

export const createOfferSchema = z.object({
  title: z.string().trim().min(2).max(150),
  subtitle: z.string().trim().max(255).default(''),
  type: z.enum(['AUTOMATIC', 'COUPON']).default('COUPON'),
  discountType: z.enum(['PERCENTAGE', 'FLAT']).default('PERCENTAGE'),
  discountValue: z.coerce.number().positive(),
  code: z.string().trim().max(50).default(''),
  minOrderValue: z.coerce.number().min(0).default(0),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
});

export const updateOfferSchema = createOfferSchema.partial();

export const offerIdParamSchema = z.object({
  id: z.string().trim().min(1),
});
