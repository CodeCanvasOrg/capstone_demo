import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Single-use tokens mailed to a user: password reset and email verification. Only the sha256 of
 * the token is stored; the raw token lives encrypted in `delivery_token_encrypted` until the mail
 * job has sent it.
 */
export default class extends BaseSchema {
  protected tableName = 'user_tokens'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      table.integer('user_id').notNullable().references('users.id').onDelete('CASCADE')
      table.text('purpose').notNullable()
      table.text('token_hash').notNullable().unique()
      table.text('email').notNullable()
      table.text('delivery_token_encrypted').nullable()
      table.timestamp('expires_at', { useTz: true }).notNullable()
      table.timestamp('used_at', { useTz: true }).nullable()
      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.index(['user_id', 'purpose'])
    })
    this.defer(async (db) => {
      await db.rawQuery(
        `ALTER TABLE user_tokens ADD CONSTRAINT user_tokens_purpose_check CHECK (purpose IN ('password_reset', 'email_verification'))`
      )
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
