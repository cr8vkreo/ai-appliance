import { DateTime } from 'luxon'
import { BaseModel, column, SnakeCaseNamingStrategy } from '@adonisjs/lucid/orm'

export default class AssistantPin extends BaseModel {
  static table = 'assistant_pins'
  static namingStrategy = new SnakeCaseNamingStrategy()

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare assistant_id: number

  @column()
  declare position: number

  @column()
  declare source: string

  @column()
  declare file_name: string

  @column()
  declare content: string

  @column()
  declare content_hash: string

  @column()
  declare char_count: number

  @column()
  declare file_fingerprint: string | null

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime
}
