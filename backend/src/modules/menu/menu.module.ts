import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FoodCategory } from '../food-categories/entities/food-category.entity';
import { FoodCategoryWarehouse } from '../food-categories/entities/food-category-warehouse.entity';
import { FoodCategoriesModule } from '../food-categories/food-categories.module';
import { Food } from '../foods/entities/food.entity';
import { FoodVariant } from '../food-variants/entities/food-variant.entity';
import { SubVariant } from '../variants/entities/sub-variant.entity';
import { Variant } from '../variants/entities/variant.entity';
import { AuthModule } from '../auth/auth.module';
import { DiningTablesModule } from '../dining-tables/dining-tables.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { WarehouseIngredientStock } from '../inventory-stock/entities/warehouse-ingredient-stock.entity';
import { Ingredient } from '../ingredients/entities/ingredient.entity';
import { FoodRecipe } from '../foods/entities/food-recipe.entity';
import { UnitsModule } from '../units/units.module';
import { UnitConversion } from '../units/entities/unit-conversion.entity';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';

@Module({
  imports: [AuthModule, WarehousesModule, FoodCategoriesModule, DiningTablesModule, UnitsModule, TypeOrmModule.forFeature([Food, FoodCategory, FoodCategoryWarehouse, FoodVariant, FoodRecipe, UnitConversion, Ingredient, WarehouseIngredientStock, Variant, SubVariant])],
  controllers: [MenuController],
  providers: [MenuService],
})
export class MenuModule {}
