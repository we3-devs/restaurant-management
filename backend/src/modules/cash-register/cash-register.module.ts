import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { CashOpeningBalance } from './entities/cash-opening-balance.entity';
import { CashExpense } from './entities/cash-expense.entity';
import { OrderPayment } from '../order-payments/entities/order-payment.entity';
import { CashRegisterController } from './cash-register.controller';
import { CashRegisterService } from './cash-register.service';

@Module({
  imports: [TypeOrmModule.forFeature([CashOpeningBalance, CashExpense, OrderPayment]), AuthModule, SettingsModule],
  controllers: [CashRegisterController],
  providers: [CashRegisterService],
})
export class CashRegisterModule {}
