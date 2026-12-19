import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FoodCategory } from './entities/food-category.entity';
import { FoodCategoryWarehouse } from './entities/food-category-warehouse.entity';
import { FoodCategoriesController } from './food-categories.controller';
import { FoodCategoriesService } from './food-categories.service';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [TypeOrmModule.forFeature([FoodCategory, FoodCategoryWarehouse]), WarehousesModule, AuthModule],
  controllers: [FoodCategoriesController],
  providers: [FoodCategoriesService],
  exports: [TypeOrmModule, FoodCategoriesService],
})
export class FoodCategoriesModule {}
