import { z } from 'zod';

export const createAdvertisementSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().min(2).max(400),
  link: z.string().trim().max(300).default(''),
  imageUrl: z.string().trim().max(500).optional(),
  displayOrder: z.coerce.number().int().min(1).default(1),
  isActive: z.boolean().default(true),
});

export const updateAdvertisementSchema = createAdvertisementSchema.partial();

export const advertisementIdParamSchema = z.object({
  id: z.string().trim().min(1),
});
