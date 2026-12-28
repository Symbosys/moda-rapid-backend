import { z } from 'zod';

export const upsertSettingSchema = z.object({
  key: z.string().trim().min(2).max(100),
  value: z.string().trim().min(1).max(500),
});
