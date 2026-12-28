import { z } from 'zod';

export const supportSessionIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export const replySupportSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

export const updateSupportStatusSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED']),
});
