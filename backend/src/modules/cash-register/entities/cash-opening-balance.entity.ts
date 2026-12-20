import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { BigIntTransformer } from '../../../common/transformers/bigint.transformer';
import { NumericTransformer } from '../../../common/transformers/numeric.transformer';

@Entity({ name: 'cash_opening_balances' })
@Unique('cash_opening_balances_outlet_date_unique', ['outletId', 'businessDate'])
export class CashOpeningBalance {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Column({ name: 'outlet_id', type: 'bigint', transformer: new BigIntTransformer() })
  outletId: number;

  @Column({ name: 'business_date', type: 'date' })
  businessDate: string;

  @Column({ type: 'numeric', precision: 18, scale: 2, transformer: new NumericTransformer() })
  amount: number;

  @Column({ name: 'recorded_by', type: 'bigint', transformer: new BigIntTransformer() })
  recordedBy: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;
}
