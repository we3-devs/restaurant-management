import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { LoyaltyModule } from '../loyalty/loyalty.module';
import { OutletsModule } from '../outlets/outlets.module';
import { SettingsModule } from '../settings/settings.module';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerOutlet } from './entities/customer-outlet.entity';
import { Customer } from './entities/customer.entity';
import { Order } from '../orders/entities/order.entity';
import { CustomersImporter } from './import/customers-importer';

@Module({
  imports: [
    TypeOrmModule.forFeature([Customer, CustomerOutlet, Order]),
    AuthModule,
    OutletsModule,
    LoyaltyModule,
    SettingsModule,
  ],
  controllers: [CustomersController],
  providers: [CustomersService, CustomersImporter],
  exports: [TypeOrmModule, CustomersService, CustomersImporter],
})
export class CustomersModule {}
