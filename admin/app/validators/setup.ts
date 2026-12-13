import vine from '@vinejs/vine'
import { SETUP_APP_KEYS } from '../utils/setup_plan.js'

/** What the setup page sends when Finish is clicked; the server adds the bookkeeping fields. */
export const createSetupPlanValidator = vine.compile(
  vine.object({
    apps: vine.array(vine.enum(SETUP_APP_KEYS)).minLength(1),
    remoteAi: vine.boolean(),
    models: vine.array(vine.string().trim().maxLength(200)).maxLength(20),
    library: vine.object({
      wikipedia: vine.string().trim().maxLength(200).nullable(),
      tiers: vine
        .array(vine.object({ category: vine.string().maxLength(200), tier: vine.string().maxLength(200) }))
        .maxLength(50),
    }),
    documents: vine.array(vine.string().maxLength(1000)).maxLength(500),
    uploadFailures: vine.array(vine.string().maxLength(300)).maxLength(500),
  })
)

export const setupRetryValidator = vine.compile(
  vine.object({
    kind: vine.enum(['app', 'model', 'documents', 'library'] as const),
    app: vine.enum(SETUP_APP_KEYS).optional().requiredWhen('kind', '=', 'app'),
    model: vine.string().maxLength(200).optional().requiredWhen('kind', '=', 'model'),
  })
)
