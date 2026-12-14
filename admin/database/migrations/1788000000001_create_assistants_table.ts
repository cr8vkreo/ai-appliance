import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Assistants: saved chat setups (instructions, pinned guidelines, a search
 * scope and an optional model). New table only; nothing existing changes.
 */
export default class extends BaseSchema {
  protected tableName = 'assistants'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      // 'assistant' today. Reserved for 'agent' later; agents are not built yet.
      table.string('type', 32).notNullable().defaultTo('assistant')
      table.string('name', 120).notNullable()
      table.string('icon', 64).nullable()
      table.string('description', 500).nullable()
      table.text('instructions').nullable()
      // 'all' | 'scoped' | 'none'
      table.string('search_mode', 16).notNullable().defaultTo('all')
      // JSON arrays. Collections are matched by name when searching, so files
      // added to a scoped collection later are included automatically.
      table.text('scope_collections').nullable()
      table.text('scope_sources').nullable()
      table.string('model', 255).nullable()
      table.string('template_key', 64).nullable()
      // Deleting an assistant archives it: its chats keep working with the
      // limits they were created under, and nothing is erased.
      table.timestamp('archived_at').nullable()
      table.timestamp('created_at')
      table.timestamp('updated_at')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
