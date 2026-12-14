import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Which assistant a chat belongs to, so it can be continued later with the
 * same instructions and search limits. Empty for normal chats. Assistants are
 * archived rather than deleted, so this never points at a missing row; SET NULL
 * is only a safety net.
 */
export default class extends BaseSchema {
  protected tableName = 'chat_sessions'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table
        .integer('assistant_id')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('assistants')
        .onDelete('SET NULL')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropForeign(['assistant_id'])
      table.dropColumn('assistant_id')
    })
  }
}
