import { MigrationInterface, QueryRunner } from 'typeorm';

/** Allows refund-driven payment totals to update on completed orders while preserving the completed-order guard. */
export class AllowCompletedOrderPaymentProjection1776400000000 implements MigrationInterface {
  name = 'AllowCompletedOrderPaymentProjection1776400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_completed_order_update()
      RETURNS trigger AS $$ BEGIN
        IF OLD.status = 'completed' THEN
          IF NEW.id IS NOT DISTINCT FROM OLD.id AND NEW.outlet_id IS NOT DISTINCT FROM OLD.outlet_id
             AND NEW.reservation_id IS NOT DISTINCT FROM OLD.reservation_id AND NEW.customer_id IS NOT DISTINCT FROM OLD.customer_id
             AND NEW.table_session_id IS NOT DISTINCT FROM OLD.table_session_id AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
             AND NEW.updated_by IS NOT DISTINCT FROM OLD.updated_by AND NEW.cancelled_by IS NOT DISTINCT FROM OLD.cancelled_by
             AND NEW.order_number IS NOT DISTINCT FROM OLD.order_number AND NEW.bill_id IS NOT DISTINCT FROM OLD.bill_id
             AND NEW.bill_number IS NOT DISTINCT FROM OLD.bill_number AND NEW.order_type IS NOT DISTINCT FROM OLD.order_type
             AND NEW.order_source IS NOT DISTINCT FROM OLD.order_source AND NEW.status IS NOT DISTINCT FROM OLD.status
             AND NEW.approval_status IS NOT DISTINCT FROM OLD.approval_status
             AND NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at AND NEW.cancelled_at IS NOT DISTINCT FROM OLD.cancelled_at
             AND NEW.note IS NOT DISTINCT FROM OLD.note AND NEW.cancel_reason IS NOT DISTINCT FROM OLD.cancel_reason
             AND NEW.subtotal IS NOT DISTINCT FROM OLD.subtotal AND NEW.discount_type IS NOT DISTINCT FROM OLD.discount_type
             AND NEW.discount_value IS NOT DISTINCT FROM OLD.discount_value AND NEW.discount_amount IS NOT DISTINCT FROM OLD.discount_amount
             AND NEW.service_charge_amount IS NOT DISTINCT FROM OLD.service_charge_amount AND NEW.grand_total IS NOT DISTINCT FROM OLD.grand_total
             AND NEW.loyalty_points_earned IS NOT DISTINCT FROM OLD.loyalty_points_earned
             AND NEW.loyalty_points_redeemed IS NOT DISTINCT FROM OLD.loyalty_points_redeemed
             AND NEW.loyalty_discount_amount IS NOT DISTINCT FROM OLD.loyalty_discount_amount
          THEN RETURN NEW; END IF;
          RAISE EXCEPTION 'Order % is completed and can no longer be modified', OLD.id USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END; $$ LANGUAGE plpgsql;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Intentionally leave the corrected guard in place; restoring the previous
    // definition would reintroduce a runtime failure against the current schema.
  }
}
