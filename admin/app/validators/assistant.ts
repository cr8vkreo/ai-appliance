import vine from '@vinejs/vine'
import { ASSISTANT_ICONS } from '../../constants/assistant_icons.js'

const assistantFields = {
  name: vine.string().trim().minLength(1).maxLength(120),
  icon: vine.enum([...ASSISTANT_ICONS]).nullable().optional(),
  description: vine.string().trim().maxLength(500).nullable().optional(),
  instructions: vine.string().trim().maxLength(20_000).nullable().optional(),
  searchMode: vine.enum(['all', 'scoped', 'none'] as const),
  scopeCollections: vine.array(vine.string().trim().maxLength(100)).maxLength(100).optional(),
  scopeSources: vine.array(vine.string().trim().maxLength(1024)).maxLength(500).optional(),
  model: vine.string().trim().maxLength(255).nullable().optional(),
  templateKey: vine.string().trim().maxLength(64).nullable().optional(),
  pinnedSources: vine.array(vine.string().trim().maxLength(1024)).maxLength(20).optional(),
  strict: vine.boolean().optional(),
}

export const assistantValidator = vine.compile(vine.object(assistantFields))

export const assistantBudgetValidator = vine.compile(
  vine.object({
    model: vine.string().trim().maxLength(255).nullable().optional(),
    instructions: vine.string().maxLength(20_000).nullable().optional(),
    pinnedSources: vine.array(vine.string().trim().maxLength(1024)).maxLength(20).optional(),
    assistantId: vine.number().positive().nullable().optional(),
  })
)

export const assistantPinPreviewValidator = vine.compile(
  vine.object({ source: vine.string().trim().minLength(1).maxLength(1024) })
)

export const assistantExportValidator = vine.compile(
  vine.object({ ids: vine.array(vine.number().positive()).minLength(1).maxLength(200) })
)
