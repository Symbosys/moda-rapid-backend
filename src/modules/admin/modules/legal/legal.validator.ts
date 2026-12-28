import { z } from 'zod';

export const upsertLegalDocSchema = z.object({
  type: z.enum([
    'PRIVACY_POLICY',
    'TERMS_AND_CONDITIONS',
    'REFUND_POLICY',
    'VENDOR_AND_PARTNER',
    'ABOUT_US',
  ]),
  title: z.string().trim().min(2).max(200),
  content: z.string().trim().min(1),
  isPublished: z.boolean().default(true),
});
