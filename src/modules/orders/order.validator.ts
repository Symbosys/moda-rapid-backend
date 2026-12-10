import { z } from 'zod';
import { PaymentMethodSchema } from '../payments/payment.validator';

export const OrderItemInputSchema = z.object({
  productId: z.string().min(1),
  size: z.string().optional().default('M'),
  color: z.string().optional().default('Default'),
  quantity: z.number().int().positive().default(1),
});

export const OrderDeliveryAddressInputSchema = z.object({
  tag: z.string().optional(),
  houseNo: z.string().optional(),
  area: z.string().optional(),
  landmark: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().optional(),
  contactPhone: z.string().optional(),
});

export const CreateOrderSchema = z.object({
  addressId: z.string().min(1, 'Delivery address ID is required'),
  paymentMethod: PaymentMethodSchema,
  couponCode: z.string().optional(),
  specialInstructions: z.string().optional(),
  items: z.array(OrderItemInputSchema).optional(),
  deliveryAddress: OrderDeliveryAddressInputSchema.optional(),
});

export const CancelOrderSchema = z.object({
  reason: z.string().min(3, 'Cancellation reason must be at least 3 characters'),
});

export const ReturnOrderSchema = z.object({
  orderId: z.string().optional(),
  type: z.enum(['RETURN', 'EXCHANGE']).optional().default('RETURN'),
  preferredSize: z.string().trim().optional(),
  reason: z.string().min(5, 'Return reason must be at least 5 characters'),
  pickupDate: z.string().optional(),
});

export type CreateOrderInput = z.infer<typeof CreateOrderSchema>;
export type CancelOrderInput = z.infer<typeof CancelOrderSchema>;
export type ReturnOrderInput = z.infer<typeof ReturnOrderSchema>;
