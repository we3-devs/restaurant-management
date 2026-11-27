import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMergedTablesToTableSessions1780800000000 implements MigrationInterface {
  name = 'AddMergedTablesToTableSessions1780800000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE table_sessions ADD COLUMN IF NOT EXISTS merged_dining_table_ids JSONB NOT NULL DEFAULT '[]'::jsonb`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE table_sessions DROP COLUMN IF EXISTS merged_dining_table_ids`);
  }
}
