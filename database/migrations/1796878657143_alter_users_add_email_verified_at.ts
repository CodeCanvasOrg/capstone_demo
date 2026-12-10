import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * `email_verified_at` records when the owner proved they control the address. Accounts that
 * existed before verification was introduced are grandfathered as verified at creation time.
 */
export default class extends BaseSchema {
  protected tableName = 'users'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('email_verified_at', { useTz: true }).nullable()
    })
    this.defer(async (db) => {
      await db.rawQuery('UPDATE users SET email_verified_at = created_at')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('email_verified_at')
    })
  }
}
