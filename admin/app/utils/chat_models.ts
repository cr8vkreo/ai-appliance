/**
 * Which installed models can hold a conversation.
 *
 * Text-completion ("base") models such as `llama3.1:8b-text-q4_1` continue
 * whatever text they are given. They have no notion of a question and an
 * answer, so in a chat they echo the prompt and ramble. They must never be
 * offered for chat, picked as the default, or recommended.
 *
 * The reliable signal is the model's chat template, which Ollama reports from
 * /api/show: a chat model's template lays out system/user/assistant turns, a
 * base model's is just `{{ .Prompt }}`. The name is the fallback for backends
 * that do not report a template. Pure; shared by the server and the pages.
 */

/** Name patterns of text-completion, base and embedding models. */
const NON_CHAT_NAME = /(^|[-:_/])(text|base)([-_.:]|$)|embed|(^|[-:/])bge[-:]|minilm|rerank/i

export function looksLikeNonChatName(name: string): boolean {
  return NON_CHAT_NAME.test(name)
}

/** Markers that a template structures turns: Go-template fields, Jinja, and common role tokens. */
const CHAT_TEMPLATE_MARKERS =
  /\.Messages|\.System|\.Tools|add_generation_prompt|messages|<\|start_header_id\|>|<\|im_start\|>|\[INST\]|<start_of_turn>|<\|user\|>|<\|assistant\|>|<｜User｜>|### (Instruction|Response)|(^|\n)(User|Assistant|Human):/

/**
 * true: a chat template; false: a bare prompt template (a base model);
 * undefined: no template reported, so the template says nothing either way.
 */
export function templateIsChat(template: string | null | undefined): boolean | undefined {
  if (template === undefined || template === null) return undefined
  if (!template.trim()) return false
  return CHAT_TEMPLATE_MARKERS.test(template)
}

export function isChatModel(model: {
  name: string
  template?: string | null
  capabilities?: string[] | null
}): boolean {
  if (looksLikeNonChatName(model.name)) return false
  if (model.capabilities?.includes('embedding') && !model.capabilities.includes('completion')) return false
  return templateIsChat(model.template) !== false
}

/** "8.0B" / "3.2B" / "770M" → billions of parameters; falls back to the tag ("llama3.1:8b"). */
export function parameterBillions(parameterSize: string | null | undefined, name?: string): number | null {
  const m = /([\d.]+)\s*([BM])/i.exec(parameterSize ?? '')
  if (m) return Number(m[1]) / (m[2].toUpperCase() === 'M' ? 1000 : 1)
  const t = /[:\-_](\d+(?:\.\d+)?)b\b/i.exec(name ?? '')
  return t ? Number(t[1]) : null
}

/** Below this, models follow "answer only from the documents" noticeably less reliably. */
export const STRICT_RECOMMENDED_MIN_BILLIONS = 7
