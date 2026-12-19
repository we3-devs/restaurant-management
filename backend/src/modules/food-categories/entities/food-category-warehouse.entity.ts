import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { BigIntTransformer } from '../../../common/transformers/bigint.transformer';

@Entity({ name: 'food_category_warehouses' })
@Unique('food_category_warehouses_outlet_category_unique', ['tenantId', 'outletId', 'foodCategoryId'])
export class FoodCategoryWarehouse {
  @PrimaryColumn({
    type: 'bigint',
    generated: 'increment',
    transformer: new BigIntTransformer(),
  })
  id: number;

  @Column({
    name: 'tenant_id',
    type: 'bigint',
    transformer: new BigIntTransformer(),
  })
  tenantId: number;

  @Column({
    name: 'outlet_id',
    type: 'bigint',
    transformer: new BigIntTransformer(),
  })
  outletId: number;

  @Column({
    name: 'food_category_id',
    type: 'bigint',
    transformer: new BigIntTransformer(),
  })
  foodCategoryId: number;

  @Column({
    name: 'warehouse_id',
    type: 'bigint',
    transformer: new BigIntTransformer(),
  })
  warehouseId: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}
