import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * `auth_epoch` lets the server end every other session of a user. A session records the epoch it
 * was issued under; the auth middleware signs it out when the user's epoch has moved on (bumped on
 * password change). Needed because the production session driver is an encrypted cookie, which
 * cannot be revoked server-side.
 */
export default class extends BaseSchema {
  protected tableName = 'users'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('auth_epoch').notNullable().defaultTo(0)
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('auth_epoch')
    })
  }
}
