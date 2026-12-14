import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Pinned guidelines and examples: documents whose full text goes into every
 * answer of an assistant. The extracted text (OCR text for scanned PDFs) is
 * stored with the pin so the assistant uses exactly what was approved, and a
 * fingerprint of the file lets the app warn when it is replaced.
 */
export default class extends BaseSchema {
  protected tableName = 'assistant_pins'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .integer('assistant_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('assistants')
        .onDelete('CASCADE')
      table.integer('position').notNullable().defaultTo(0)
      table.text('source').notNullable()
      table.string('file_name', 255).notNullable()
      table.text('content', 'longtext').notNullable()
      table.string('content_hash', 64).notNullable()
      table.integer('char_count').notNullable().defaultTo(0)
      // size:mtime of the file when it was pinned; a difference means "replaced".
      table.string('file_fingerprint', 128).nullable()
      table.timestamp('created_at')
      table.timestamp('updated_at')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
