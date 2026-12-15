import { z } from 'zod';

const emptyToUndefined = (val: unknown): unknown => {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  }
  return val;
};

const stripWhitespaceAndDashes = (val: unknown): unknown => {
  if (typeof val !== 'string') return val;
  return val.replace(/[\s()-]+/g, '').trim();
};

export const CreateVendorStoreSchema = z.object({
  name: z.string().trim().min(2, 'Store name must be at least 2 characters').max(150),
  slug: z.preprocess(emptyToUndefined, z.string().min(2).max(150).optional()),
  phone: z.preprocess(
    stripWhitespaceAndDashes,
    z.string().min(10, 'Valid phone number is required').max(16, 'Phone number must be at most 16 characters'),
  ),
  email: z.preprocess(emptyToUndefined, z.string().email('Invalid email address').optional()),
  bannerUrl: z
    .preprocess(emptyToUndefined, z.string().url('Banner URL must be a valid URL').optional())
    .default('https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&q=80'),
  bannerUrls: z
    .array(z.string().url('Banner URL must be a valid URL'))
    .max(10, 'Maximum 10 banner photos allowed')
    .optional(),
  logoUrl: z.preprocess(emptyToUndefined, z.string().url('Logo URL must be a valid URL').optional()),
  addressText: z.string().trim().min(5, 'Full street address is required').max(500),
  city: z.string().trim().min(2, 'City is required').max(100),
  pincode: z.preprocess(
    stripWhitespaceAndDashes,
    z.string().min(4, 'Valid pincode required').max(10, 'Pincode must be at most 10 characters'),
  ),
  latitude: z.coerce.number().min(-90, 'Invalid latitude').max(90, 'Invalid latitude'),
  longitude: z.coerce.number().min(-180, 'Invalid longitude').max(180, 'Invalid longitude'),
  estimatedDeliveryTime: z
    .preprocess(emptyToUndefined, z.string().max(50).optional())
    .default('20-30 min'),
  serviceRadiusKm: z.coerce.number().positive().optional().default(7.0),
  isBrandStore: z.boolean().optional().default(false),
  brandName: z.preprocess(emptyToUndefined, z.string().max(100).optional()),
  openingTime: z.preprocess(emptyToUndefined, z.string().max(30).optional()).default('09:00 AM'),
  closingTime: z.preprocess(emptyToUndefined, z.string().max(30).optional()).default('10:00 PM'),
});

export const UpdateVendorStoreSchema = CreateVendorStoreSchema.partial().extend({
  isOpen: z.boolean().optional(),
});

export const ToggleStoreStatusSchema = z.object({
  isOpen: z.boolean(),
  openingTime: z.string().max(30).optional(),
  closingTime: z.string().max(30).optional(),
});

export type CreateVendorStoreInput = z.infer<typeof CreateVendorStoreSchema>;
export type UpdateVendorStoreInput = z.infer<typeof UpdateVendorStoreSchema>;
export type ToggleStoreStatusInput = z.infer<typeof ToggleStoreStatusSchema>;
