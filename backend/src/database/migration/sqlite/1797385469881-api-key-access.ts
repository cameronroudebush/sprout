import { MigrationInterface, QueryRunner } from "typeorm";

export class ApiKeyAccess1797385469881 implements MigrationInterface {
  name = "ApiKeyAccess1797385469881";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "temporary_user" ("id" varchar PRIMARY KEY NOT NULL, "firstName" varchar, "lastName" varchar, "username" varchar NOT NULL, "admin" boolean NOT NULL DEFAULT (0), "password" varchar, "email" varchar, "apiKeyHash" varchar, "apiKeyReadOnly" boolean NOT NULL DEFAULT (1))`);
    await queryRunner.query(`INSERT INTO "temporary_user"("id", "firstName", "lastName", "username", "admin", "password", "email", "apiKeyHash") SELECT "id", "firstName", "lastName", "username", "admin", "password", "email", "apiKeyHash" FROM "user"`);
    await queryRunner.query(`DROP TABLE "user"`);
    await queryRunner.query(`ALTER TABLE "temporary_user" RENAME TO "user"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user" RENAME TO "temporary_user"`);
    await queryRunner.query(`CREATE TABLE "user" ("id" varchar PRIMARY KEY NOT NULL, "firstName" varchar, "lastName" varchar, "username" varchar NOT NULL, "admin" boolean NOT NULL DEFAULT (0), "password" varchar, "email" varchar, "apiKeyHash" varchar)`);
    await queryRunner.query(`INSERT INTO "user"("id", "firstName", "lastName", "username", "admin", "password", "email", "apiKeyHash") SELECT "id", "firstName", "lastName", "username", "admin", "password", "email", "apiKeyHash" FROM "temporary_user"`);
    await queryRunner.query(`DROP TABLE "temporary_user"`);
  }
}
