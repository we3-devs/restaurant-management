import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  businessDateOnly,
  DEFAULT_BUSINESS_TIMEZONE,
} from '../../common/reporting/reporting-date.util';
import { SettingsService } from '../settings/settings.service';
import { CashOpeningBalance } from './entities/cash-opening-balance.entity';

@Injectable()
export class CashRegisterService {
  constructor(
    @InjectRepository(CashOpeningBalance)
    private readonly balances: Repository<CashOpeningBalance>,
    private readonly settings: SettingsService,
  ) {}

  private async businessDate(): Promise<string> {
    const business = await this.settings.getBusinessSettings();
    const timezone =
      typeof business.timezone === 'string' && business.timezone
        ? business.timezone
        : DEFAULT_BUSINESS_TIMEZONE;
    return businessDateOnly(new Date(), timezone, 1);
  }

  async getToday(outletId: number) {
    const businessDate = await this.businessDate();
    const balance = await this.balances.findOne({ where: { outletId, businessDate } });
    return { businessDate, balance };
  }

  async setToday(outletId: number, recordedBy: number, amount: number) {
    const businessDate = await this.businessDate();
    const existing = await this.balances.findOne({ where: { outletId, businessDate } });
    if (existing) {
      throw new ConflictException('Opening cash balance is already set for today');
    }
    try {
      const balance = await this.balances.save(
        this.balances.create({ outletId, businessDate, recordedBy, amount }),
      );
      return { businessDate, balance };
    } catch (error) {
      // The unique outlet/date constraint also handles two registers saving at once.
      if ((error as { code?: string })?.code === '23505') {
        throw new ConflictException('Opening cash balance is already set for today');
      }
      throw error;
    }
  }
}
