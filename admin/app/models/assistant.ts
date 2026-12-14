import { DateTime } from 'luxon'
import { BaseModel, column, hasMany, SnakeCaseNamingStrategy } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'
import AssistantPin from './assistant_pin.js'
import type { AssistantSearchMode, AssistantType } from '../../types/assistant.js'

const jsonArray = {
  prepare: (value: string[] | null) => JSON.stringify(value ?? []),
  consume: (value: string | null): string[] => {
    if (!value) return []
    try {
      const parsed = JSON.parse(value)
      return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []
    } catch {
      return []
    }
  },
}

export default class Assistant extends BaseModel {
  static namingStrategy = new SnakeCaseNamingStrategy()

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare type: AssistantType

  @column()
  declare name: string

  @column()
  declare icon: string | null

  @column()
  declare description: string | null

  @column()
  declare instructions: string | null

  @column()
  declare search_mode: AssistantSearchMode

  @column(jsonArray)
  declare scope_collections: string[]

  @column(jsonArray)
  declare scope_sources: string[]

  @column()
  declare model: string | null

  /** When nothing relevant is found, reply "I couldn't find that…" without calling the model. */
  @column({ consume: (v: unknown) => Boolean(v) })
  declare strict_no_guess: boolean

  @column()
  declare template_key: string | null

  @column.dateTime()
  declare archived_at: DateTime | null

  @hasMany(() => AssistantPin, { foreignKey: 'assistant_id' })
  declare pins: HasMany<typeof AssistantPin>

  @column.dateTime({ autoCreate: true })
  declare created_at: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updated_at: DateTime
}
