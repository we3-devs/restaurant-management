import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  businessDateRange,
  businessDateOnly,
  DEFAULT_BUSINESS_TIMEZONE,
} from '../../common/reporting/reporting-date.util';
import { SettingsService } from '../settings/settings.service';
import { OrderPayment } from '../order-payments/entities/order-payment.entity';
import { CashOpeningBalance } from './entities/cash-opening-balance.entity';
import { CashExpense } from './entities/cash-expense.entity';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { ListDailyTransactionsQueryDto } from './dto/list-daily-transactions-query.dto';

@Injectable()
export class CashRegisterService {
  constructor(
    @InjectRepository(CashOpeningBalance)
    private readonly balances: Repository<CashOpeningBalance>,
    @InjectRepository(OrderPayment)
    private readonly payments: Repository<OrderPayment>,
    @InjectRepository(CashExpense) private readonly expenses: Repository<CashExpense>,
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

  async createExpense(outletId: number, recordedBy: number, dto: CreateExpenseDto) {
    return this.expenses.save(this.expenses.create({ outletId, recordedBy, ...dto }));
  }

  async listExpenses(outletId: number, date: string) {
    const business = await this.settings.getBusinessSettings();
    const timezone = typeof business.timezone === 'string' && business.timezone
      ? business.timezone
      : DEFAULT_BUSINESS_TIMEZONE;
    const { from, to } = businessDateRange(date, date, timezone);
    const [expenses, refunds] = await Promise.all([
      this.expenses.find({ where: { outletId, expenseDate: date }, order: { createdAt: 'DESC' } }),
      this.payments.createQueryBuilder('payment')
        .innerJoin('orders', 'order', '"order".id = payment.order_id')
        .select('payment.id', 'id')
        .addSelect('payment.payment_number', 'paymentNumber')
        .addSelect('payment.order_id', 'orderId')
        .addSelect('"order".order_number', 'orderNumber')
        .addSelect('payment.amount', 'amount')
        .addSelect('payment.method', 'method')
        .addSelect('COALESCE(payment.paid_at, payment.created_at)', 'createdAt')
        .where('payment.outlet_id = :outletId', { outletId })
        .andWhere("payment.type = 'refund'")
        .andWhere("payment.status = 'completed'")
        .andWhere('COALESCE(payment.paid_at, payment.created_at) BETWEEN :from AND :to', { from, to })
        .getRawMany<{ id: number; paymentNumber: string; orderId: number; orderNumber: string; amount: string; method: string; createdAt: Date }>(),
    ]);
    return [
      ...expenses.map((expense) => ({ ...expense, kind: 'expense' as const, orderId: null, orderNumber: null })),
      ...refunds.map((refund) => ({
        id: `refund-${refund.id}`,
        outletId,
        expenseDate: date,
        category: 'Order refund',
        description: `Order ${refund.orderNumber} · ${refund.paymentNumber}`,
        amount: Number(refund.amount),
        method: refund.method,
        createdAt: refund.createdAt,
        kind: 'refund' as const,
        orderId: Number(refund.orderId),
        orderNumber: refund.orderNumber,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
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

  async listDailyTransactions(query: ListDailyTransactionsQueryDto) {
    const business = await this.settings.getBusinessSettings();
    const timezone =
      typeof business.timezone === 'string' && business.timezone
        ? business.timezone
        : DEFAULT_BUSINESS_TIMEZONE;
    const businessDate = query.date ?? businessDateOnly(new Date(), timezone, 1);
    const { from, to } = businessDateRange(businessDate, businessDate, timezone);
    const qb = this.payments.manager
      .createQueryBuilder()
      .select('payment.id', 'id')
      .addSelect('payment.payment_number', 'paymentNumber')
      .addSelect('payment.order_id', 'orderId')
      .addSelect('"order".order_number', 'orderNumber')
      .addSelect('payment.type', 'type')
      .addSelect('payment.method', 'method')
      .addSelect('payment.amount', 'amount')
      .addSelect('payment.status', 'status')
      .addSelect('COALESCE(payment.paid_at, payment.created_at)', 'paidAt')
      .from('order_payments', 'payment')
      .innerJoin('orders', 'order', '"order".id = payment.order_id')
      .where('payment.outlet_id = :outletId', { outletId: query.outletId })
      .andWhere("payment.status = 'completed'")
      .andWhere('COALESCE(payment.paid_at, payment.created_at) BETWEEN :from AND :to', { from, to })
      .orderBy('COALESCE(payment.paid_at, payment.created_at)', 'DESC');
    const totalsQb = qb.clone();
    if (query.method && query.method !== 'all') qb.andWhere('payment.method = :method', { method: query.method });
    const total = await qb.getCount();
    const summaryQuery = totalsQb
      .select('payment.method', 'method')
      .addSelect("COALESCE(SUM(CASE WHEN payment.type = 'refund' THEN -payment.amount ELSE payment.amount END), 0)", 'amount')
      .groupBy('payment.method')
      .orderBy('payment.method', 'ASC');
    const [data, totals, openingBalance] = await Promise.all([
      qb.clone()
      .offset((query.page - 1) * query.limit)
      .limit(query.limit)
      .getRawMany(),
      summaryQuery.getRawMany<{ method: string; amount: string }>(),
      this.balances.findOne({ where: { outletId: query.outletId, businessDate } }),
    ]);
    const byMethod = Object.fromEntries(totals.map((row) => [row.method, Number(row.amount)]));
    const totalAmount = Object.values(byMethod).reduce((sum, amount) => sum + amount, 0);
    return {
      data,
      businessDate,
      openingBalance: openingBalance?.amount ?? null,
      summary: { totalAmount, byMethod },
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) || 1 },
    };
  }
}
