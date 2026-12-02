import { z } from 'zod';

export const NearbyStoresQuerySchema = z.object({
  lat: z.string().optional().transform((val) => (val ? parseFloat(val) : 28.5584)),
  lng: z.string().optional().transform((val) => (val ? parseFloat(val) : 77.2023)),
  radius: z.string().optional().transform((val) => (val ? parseFloat(val) : 8.0)),
  type: z.enum(['all', 'boutique', 'brand']).optional().default('all'),
  brandName: z.string().optional(),
  categoryId: z.string().optional(),
  category: z.string().optional(),
});

export type NearbyStoresQueryInput = z.infer<typeof NearbyStoresQuerySchema>;
