import vine from '@vinejs/vine'
import { OLLAMA_MODEL_NAME } from '../utils/model_catalog.js'

export const downloadJobsByFiletypeSchema = vine.compile(
  vine.object({
    params: vine.object({
      filetype: vine.string(),
    }),
  })
)

export const modelNameSchema = vine.compile(
  vine.object({
    model: vine.string(),
  })
)

/** Downloads accept typed names, so only the Ollama name format is allowed. */
export const downloadModelNameSchema = vine.compile(
  vine.object({
    model: vine.string().trim().maxLength(200).regex(OLLAMA_MODEL_NAME),
  })
)
