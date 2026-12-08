import { z } from 'zod';

export const WithdrawDeliveryEarningsSchema = z
  .object({
    amount: z.coerce
      .number()
      .positive('Withdrawal amount must be greater than zero')
      .max(100000, 'Single withdrawal cannot exceed ₹1,00,000'),
    method: z.string().trim().min(2).max(60).optional(),
    methodLabel: z.string().trim().min(2).max(60).optional(),
  })
  .transform((data) => ({
    amount: Math.round(data.amount * 100) / 100,
    method: data.method || data.methodLabel || 'UPI Transfer',
  }));

export const DeliveryTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export type WithdrawDeliveryEarningsInput = z.infer<
  typeof WithdrawDeliveryEarningsSchema
>;
export type DeliveryTransactionsQueryInput = z.infer<
  typeof DeliveryTransactionsQuerySchema
>;
