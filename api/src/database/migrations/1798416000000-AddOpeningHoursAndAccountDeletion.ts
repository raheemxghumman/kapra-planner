import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Three optional columns: a tailor's opening hours, when an account was deleted, and when a
 * stylist suggestion was replaced because its request was edited.
 */
export class AddOpeningHoursAndAccountDeletion1798416000000 implements MigrationInterface {
  name = 'AddOpeningHoursAndAccountDeletion1798416000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tailor_profiles" ADD "opening_hours" character varying(120)`,
    );
    await queryRunner.query(`ALTER TABLE "users" ADD "deleted_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(
      `ALTER TABLE "outfit_suggestions" ADD "replaced_at" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "outfit_suggestions" DROP COLUMN "replaced_at"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "deleted_at"`);
    await queryRunner.query(`ALTER TABLE "tailor_profiles" DROP COLUMN "opening_hours"`);
  }
}
