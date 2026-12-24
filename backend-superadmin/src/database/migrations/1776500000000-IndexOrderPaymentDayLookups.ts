import { MigrationInterface, QueryRunner } from 'typeorm';

/** Speeds up daily transaction and refund lookups by outlet and payment timestamp. */
export class IndexOrderPaymentDayLookups1776500000000 implements MigrationInterface {
  name = 'IndexOrderPaymentDayLookups1776500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_order_payments_outlet_status_type_paid_at
      ON order_payments (outlet_id, status, type, paid_at DESC)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_order_payments_outlet_status_type_paid_at`);
  }
}
