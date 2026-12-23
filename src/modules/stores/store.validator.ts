import { z } from 'zod';

export const NearbyStoresQuerySchema = z.object({
  lat: z.string().optional().transform((val) => (val ? parseFloat(val) : 28.5584)),
  lng: z.string().optional().transform((val) => (val ? parseFloat(val) : 77.2023)),
  radius: z.string().optional().transform((val) => {
    const parsed = val ? parseFloat(val) : 8.0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 8.0;
  }),
  type: z.enum(['all', 'boutique', 'brand']).optional().default('all'),
  brandName: z.string().optional(),
  categoryId: z.string().optional(),
  category: z.string().optional(),
  limit: z.string().optional().transform((val) => {
    if (!val) return undefined;
    const parsed = parseInt(val, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
    return Math.min(parsed, 100);
  }),
  strictRadius: z.string().optional().transform((val) => val === 'true' || val === '1'),
});

export type NearbyStoresQueryInput = z.infer<typeof NearbyStoresQuerySchema>;
