import { z } from 'zod';

export const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional(),
  status: z.string().trim().optional(),
  paymentStatus: z.string().trim().optional(),
  dateFilter: z.enum(['all', 'today', '7days', '30days']).default('all'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const orderIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Order ID is required'),
});
