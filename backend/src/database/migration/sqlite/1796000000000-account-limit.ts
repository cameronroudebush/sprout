import { MigrationInterface, QueryRunner } from "typeorm";

export class AccountLimit1796000000000 implements MigrationInterface {
  name = "AccountLimit1796000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" ADD "limit" double`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "account" DROP COLUMN "limit"`);
  }
}
