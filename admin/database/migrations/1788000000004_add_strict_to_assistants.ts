import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * "When nothing relevant is found: say so, don't guess." When on and the
 * assistant's search returns no passages, the appliance replies itself
 * without calling the model. New column only.
 */
export default class extends BaseSchema {
  protected tableName = 'assistants'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.boolean('strict_no_guess').notNullable().defaultTo(false)
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('strict_no_guess')
    })
  }
}
