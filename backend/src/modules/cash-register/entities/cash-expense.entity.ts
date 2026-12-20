import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BigIntTransformer } from '../../../common/transformers/bigint.transformer';
import { NumericTransformer } from '../../../common/transformers/numeric.transformer';

@Entity({ name: 'cash_expenses' })
export class CashExpense {
  @PrimaryGeneratedColumn({ type: 'bigint' }) id: number;
  @Column({ name: 'outlet_id', type: 'bigint', transformer: new BigIntTransformer() }) outletId: number;
  @Column({ name: 'expense_date', type: 'date' }) expenseDate: string;
  @Column({ length: 120 }) category: string;
  @Column({ length: 500 }) description: string;
  @Column({ type: 'numeric', precision: 18, scale: 2, transformer: new NumericTransformer() }) amount: number;
  @Column({ length: 20, default: 'cash' }) method: string;
  @Column({ name: 'recorded_by', type: 'bigint', transformer: new BigIntTransformer() }) recordedBy: number;
  @CreateDateColumn({ name: 'created_at', type: 'timestamp' }) createdAt: Date;
}
