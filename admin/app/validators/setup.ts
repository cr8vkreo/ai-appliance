import vine from '@vinejs/vine'
import { SETUP_APP_KEYS } from '../utils/setup_plan.js'

export const setupPlanValidator = vine.compile(
  vine.object({
    version: vine.literal(1),
    apps: vine.array(vine.enum(SETUP_APP_KEYS)).minLength(1),
    remoteAi: vine.boolean(),
    models: vine.array(vine.string().trim().maxLength(200)).maxLength(20),
    library: vine.object({
      wikipedia: vine.string().trim().maxLength(200).nullable(),
      tiers: vine
        .array(vine.object({ category: vine.string().maxLength(200), tier: vine.string().maxLength(200) }))
        .maxLength(50),
    }),
    started: vine.array(vine.string().maxLength(300)).maxLength(100),
    documents: vine.array(vine.string().maxLength(1000)).maxLength(500),
    uploadFailures: vine.array(vine.string().maxLength(300)).maxLength(500),
    createdAt: vine.string().maxLength(40),
  })
)
