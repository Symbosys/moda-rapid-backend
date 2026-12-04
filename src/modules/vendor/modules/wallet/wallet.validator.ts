import { z } from 'zod';

export const WithdrawFundsSchema = z.object({
  amount: z.number().positive('Withdrawal amount must be greater than 0').min(100, 'Minimum withdrawal amount is ₹100'),
  bankAccountId: z.string().optional(),
  notes: z.string().max(250).optional(),
});

export const WalletTransactionsQuerySchema = z.object({
  type: z.enum(['ALL', 'EARNING', 'WITHDRAWAL', 'SETTLEMENT', 'REFUND']).optional().default('ALL'),
  page: z.string().regex(/^\d+$/).default('1').transform(Number),
  limit: z.string().regex(/^\d+$/).default('20').transform(Number),
});

export const WalletStatementQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be in YYYY-MM format').optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export type WithdrawFundsInput = z.infer<typeof WithdrawFundsSchema>;
export type WalletTransactionsQueryInput = z.infer<typeof WalletTransactionsQuerySchema>;
export type WalletStatementQueryInput = z.infer<typeof WalletStatementQuerySchema>;
