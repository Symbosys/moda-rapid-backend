import { Request, Response } from 'express';
import { HttpStatus } from '../../../../common/constants/api-status';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { DeliveryEarningsService } from './earnings.service';
import { DeliveryTransactionsQueryInput } from './earnings.validator';

export class DeliveryEarningsController {
  constructor(
    private readonly earningsService: DeliveryEarningsService = new DeliveryEarningsService()
  ) {}

  private getPartnerId(req: Request): string {
    return req.user!.partnerId || req.user!.userId;
  }

  getEarnings = async (req: Request, res: Response): Promise<void> => {
    const summary = await this.earningsService.getEarningsSummary(
      this.getPartnerId(req)
    );
    ApiResponse.success(
      res,
      summary,
      'Rider earnings retrieved successfully',
      HttpStatus.OK
    );
  };

  getTransactions = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as DeliveryTransactionsQueryInput;
    const transactions = await this.earningsService.getTransactions(
      this.getPartnerId(req),
      query
    );
    ApiResponse.success(
      res,
      transactions,
      'Earnings transactions retrieved successfully',
      HttpStatus.OK
    );
  };

  withdraw = async (req: Request, res: Response): Promise<void> => {
    const result = await this.earningsService.withdraw(
      this.getPartnerId(req),
      req.body
    );
    ApiResponse.success(
      res,
      result,
      'Withdrawal processed successfully',
      HttpStatus.OK
    );
  };
}
