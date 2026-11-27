import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutletBankQrCodeUrl1780900000000 implements MigrationInterface {
  name = 'AddOutletBankQrCodeUrl1780900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE outlets ADD COLUMN IF NOT EXISTS bank_qr_code_url varchar(1000)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE outlets DROP COLUMN IF EXISTS bank_qr_code_url`);
  }
}
