import { MigrationInterface, QueryRunner } from "typeorm";

export class UserApiKey1795000000000 implements MigrationInterface {
  name = "UserApiKey1795000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user" ADD "apiKeyHash" varchar`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "apiKeyHash"`);
  }
}
