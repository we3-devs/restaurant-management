import { Body, Controller, Get, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsNumber, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { OutletAccessService } from '../auth/outlet-access.service';
import { User } from '../users/entities/user.entity';
import { CashRegisterService } from './cash-register.service';
import { ListDailyTransactionsQueryDto } from './dto/list-daily-transactions-query.dto';
import { CreateExpenseDto } from './dto/create-expense.dto';

class SetOpeningCashBalanceDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount: number;
}

@ApiTags('cash-register')
@ApiBearerAuth()
@Controller('cash-register')
export class CashRegisterController {
  constructor(
    private readonly cashRegister: CashRegisterService,
    private readonly outletAccess: OutletAccessService,
  ) {}

  @Get('expenses')
  @RequirePermissions('expenses.view')
  async listExpenses(@Query('outletId', ParseIntPipe) outletId: number, @Query('date') date: string, @CurrentUser() user: User) {
    await this.outletAccess.assertOutletAccess(user.id, outletId);
    return this.cashRegister.listExpenses(outletId, date);
  }

  @Post('expenses')
  @RequirePermissions('expenses.manage')
  @ApiOperation({ summary: 'Records an expense for an outlet' })
  async createExpense(@Query('outletId', ParseIntPipe) outletId: number, @Body() dto: CreateExpenseDto, @CurrentUser() user: User) {
    await this.outletAccess.assertOutletAccess(user.id, outletId);
    return this.cashRegister.createExpense(outletId, user.id, dto);
  }

  @Get('transactions')
  @RequirePermissions('order-payments.view')
  @ApiOperation({ summary: 'Lists payment ledger transactions for one outlet business day' })
  async listTransactions(@Query() query: ListDailyTransactionsQueryDto, @CurrentUser() user: User) {
    await this.outletAccess.assertOutletAccess(user.id, query.outletId);
    return this.cashRegister.listDailyTransactions(query);
  }

  @Get('opening-balance/today')
  @RequirePermissions('cash-register.opening-balance.manage')
  @ApiOperation({ summary: "Gets today's outlet opening cash balance" })
  async getToday(@Query('outletId', ParseIntPipe) outletId: number, @CurrentUser() user: User) {
    await this.outletAccess.assertOutletAccess(user.id, outletId);
    return this.cashRegister.getToday(outletId);
  }

  @Post('opening-balance/today')
  @RequirePermissions('cash-register.opening-balance.manage')
  @ApiOperation({ summary: "Records today's outlet opening cash balance once" })
  async setToday(
    @Query('outletId', ParseIntPipe) outletId: number,
    @Body() dto: SetOpeningCashBalanceDto,
    @CurrentUser() user: User,
  ) {
    await this.outletAccess.assertOutletAccess(user.id, outletId);
    return this.cashRegister.setToday(outletId, user.id, dto.amount);
  }
}
