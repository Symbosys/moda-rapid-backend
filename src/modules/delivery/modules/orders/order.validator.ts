import { z } from 'zod';

export const DeliveryOrderParamsSchema = z.object({
  orderId: z.string().trim().min(1, 'orderId is required'),
});

export const DeliveryOrdersQuerySchema = z.object({
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const RejectDeliveryOrderSchema = z.object({
  reason: z.string().trim().max(255).optional(),
});

export const UpdateDeliveryOrderStatusSchema = z.object({
  status: z.enum([
    'PARTNER_ASSIGNED',
    'PICKED_UP',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ]),
  pickupOtp: z.string().trim().max(6).optional(),
  deliveryOtp: z.string().trim().max(6).optional(),
  proofPhotoPath: z.string().trim().max(500).optional(),
  cancellationReason: z.string().trim().max(255).optional(),
});

export type DeliveryOrdersQueryInput = z.infer<typeof DeliveryOrdersQuerySchema>;
export type RejectDeliveryOrderInput = z.infer<typeof RejectDeliveryOrderSchema>;
export type UpdateDeliveryOrderStatusInput = z.infer<
  typeof UpdateDeliveryOrderStatusSchema
>;
