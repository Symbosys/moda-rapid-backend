import { Request, Response } from 'express';
import { VendorWalletService } from './wallet.service';
import { ApiResponse } from '../../../../common/utils/response-formatter';
import { HttpStatus } from '../../../../common/constants/api-status';
import {
  WalletStatementQueryInput,
  WalletTransactionsQueryInput,
} from './wallet.validator';

export class VendorWalletController {
  constructor(private readonly walletService: VendorWalletService = new VendorWalletService()) {}

  getWallet = async (req: Request, res: Response): Promise<void> => {
    const summary = await this.walletService.getWalletSummary(req.user!.userId);
    ApiResponse.success(res, summary, 'Vendor wallet details fetched successfully', HttpStatus.OK);
  };

  getTransactions = async (req: Request, res: Response): Promise<void> => {
    const result = await this.walletService.getTransactions(
      req.user!.userId,
      req.query as unknown as WalletTransactionsQueryInput
    );
    ApiResponse.success(res, result, 'Wallet transactions fetched successfully', HttpStatus.OK);
  };

  withdraw = async (req: Request, res: Response): Promise<void> => {
    const result = await this.walletService.withdrawFunds(req.user!.userId, req.body);
    ApiResponse.success(res, result, 'Withdrawal request processed successfully', HttpStatus.CREATED);
  };

  getStatement = async (req: Request, res: Response): Promise<void> => {
    const statement = await this.walletService.getStatement(
      req.user!.userId,
      req.query as unknown as WalletStatementQueryInput
    );
    ApiResponse.success(res, statement, 'Wallet statement generated successfully', HttpStatus.OK);
  };
}
