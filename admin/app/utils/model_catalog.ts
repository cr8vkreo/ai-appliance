import {
  APPLIANCE_MODEL_FAMILIES,
  APPLIANCE_MODELS,
  type ApplianceModel,
} from '../../constants/appliance_models.js'
import type { NomadOllamaModel } from '../../types/ollama.js'

/**
 * The model list shown in Settings → AI Assistant, built from the same
 * built-in list as first-run setup (catalogs ship with each release; nothing
 * is fetched). Models are grouped by family, smallest first within a family.
 */
export function applianceModelCatalog(models: ApplianceModel[] = APPLIANCE_MODELS): NomadOllamaModel[] {
  const families = new Map<string, ApplianceModel[]>()
  for (const m of models) {
    if (!families.has(m.family)) families.set(m.family, [])
    families.get(m.family)!.push(m)
  }
  return [...families.entries()].map(([family, members]) => ({
    id: family,
    name: family,
    description: APPLIANCE_MODEL_FAMILIES[family] ?? members[0].description,
    estimated_pulls: '',
    model_last_updated: '',
    first_seen: '',
    tags: [...members]
      .sort((a, b) => a.sizeGb - b.sizeGb)
      .map((m) => ({
        name: m.model,
        size: `${m.sizeGb} GB`,
        context: m.context,
        input: m.input,
        cloud: false,
        thinking: false,
      })),
  }))
}

/**
 * Ollama model names as typed by hand: "mistral", "mistral:7b",
 * "library/qwen2.5:14b-instruct-q4_K_M", "hf.co/org/Model-GGUF:Q4_K_M".
 * Letters, digits and . _ - / plus one optional :tag. No spaces or "..".
 */
export const OLLAMA_MODEL_NAME = /^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._\-/]*(:[A-Za-z0-9._-]+)?$/
