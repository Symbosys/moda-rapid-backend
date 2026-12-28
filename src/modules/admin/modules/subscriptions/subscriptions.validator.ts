import { z } from 'zod';

export const createSubscriptionPlanSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']).default('MONTHLY'),
  price: z.coerce.number().min(0),
  description: z.string().trim().max(400).default(''),
  isActive: z.boolean().default(true),
});

export const updateSubscriptionPlanSchema = createSubscriptionPlanSchema.partial();

export const subscriptionIdParamSchema = z.object({
  id: z.string().trim().min(1),
});
