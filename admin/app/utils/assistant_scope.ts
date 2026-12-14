/**
 * Pure logic for assistants: the search filter that enforces an assistant's
 * scope, the pinned-text budget, and the system blocks an assistant adds.
 *
 * Kept dependency-free (no app services, no logger) so it runs under bare
 * `node --test`, like context_budget.ts and token_estimate.ts.
 */
import type {
  AssistantSearchMode,
  BudgetLevel,
  PinnedBudget,
  RetrievalScope,
} from '../../types/assistant.js'
import { MAX_RESPONSE_RESERVE, RESPONSE_RESERVE_FRACTION } from './context_budget.js'
import { estimateMessagesTokens, estimateTokens } from './token_estimate.js'

/** The reply a strict assistant gives itself when its search finds nothing. */
export const STRICT_NOT_FOUND_REPLY = "I couldn't find that in your documents."

// ---------------------------------------------------------------------------
// Scope → Qdrant filter

/** A Qdrant filter condition. Loosely typed on purpose: this file has no Qdrant import. */
export type QdrantCondition = Record<string, unknown>
export type QdrantFilter = {
  must?: QdrantCondition[]
  must_not?: QdrantCondition[]
  should?: QdrantCondition[]
}

/** Points switched off in the Knowledge Base are never searched, by anyone. */
export const INACTIVE_CONDITION: QdrantCondition = { key: 'active', match: { value: false } }

export function scopeFromAssistant(a: {
  search_mode: AssistantSearchMode
  scope_collections: string[]
  scope_sources: string[]
}): RetrievalScope {
  if (a.search_mode === 'none') return { mode: 'none' }
  if (a.search_mode === 'scoped') {
    return {
      mode: 'scoped',
      collections: uniqueNonEmpty(a.scope_collections),
      sources: uniqueNonEmpty(a.scope_sources),
    }
  }
  return { mode: 'all' }
}

/**
 * Build the filter for one knowledge-base search.
 *
 * Returns null when nothing may be searched at all: search mode "none", or a
 * scoped assistant whose scope is empty. A null must make the caller skip the
 * search entirely. It must never be read as "no filter", which would search
 * everything: an assistant limited to files that were later deleted fails
 * closed, not open.
 *
 * - Inactive files are always excluded.
 * - A scoped search matches by collection NAME, so files added to a scoped
 *   collection later are found automatically.
 * - `excludeSources` (the assistant's pinned documents) are left out, because
 *   their full text is already in the prompt.
 * - `collection` is the plain chat's "Search in" dropdown. It applies only to
 *   unscoped searches; a scoped assistant ignores it, so the page can never
 *   widen or redirect an assistant's scope.
 */
export function buildSearchFilter(opts: {
  scope?: RetrievalScope
  collection?: string | null
  excludeSources?: string[]
}): QdrantFilter | null {
  const scope = opts.scope ?? { mode: 'all' }
  if (scope.mode === 'none') return null

  const mustNot: QdrantCondition[] = [INACTIVE_CONDITION]
  const exclude = uniqueNonEmpty(opts.excludeSources ?? [])
  if (exclude.length > 0) mustNot.push({ key: 'source', match: { any: exclude } })

  const must: QdrantCondition[] = []
  if (scope.mode === 'scoped') {
    const collections = uniqueNonEmpty(scope.collections)
    const sources = uniqueNonEmpty(scope.sources)
    const anyOf: QdrantCondition[] = []
    if (collections.length > 0) anyOf.push({ key: 'collection', match: { any: collections } })
    if (sources.length > 0) anyOf.push({ key: 'source', match: { any: sources } })
    if (anyOf.length === 0) return null
    // A nested filter: the point must match at least one of the allowed
    // collections or files. Qdrant accepts a Filter as a condition.
    must.push({ should: anyOf })
  } else if (opts.collection) {
    must.push({ key: 'collection', match: { value: opts.collection } })
  }

  return must.length > 0 ? { must, must_not: mustNot } : { must_not: mustNot }
}

/**
 * Last line of defence after the search: drop any result outside the scope.
 * The filter above already keeps them out; this makes a mistake in the filter
 * (or a search path added later that forgets it) unable to leak a passage.
 */
export function isWithinScope(
  metadata: { source?: unknown; collection?: unknown; active?: unknown } | undefined,
  scope: RetrievalScope | undefined,
  excludeSources: string[] = []
): boolean {
  const s = scope ?? { mode: 'all' }
  if (s.mode === 'none') return false
  const source = typeof metadata?.source === 'string' ? metadata.source : null
  if (metadata?.active === false) return false
  if (source && excludeSources.includes(source)) return false
  if (s.mode === 'all') return true
  const collection = typeof metadata?.collection === 'string' ? metadata.collection : null
  return (
    (collection !== null && s.collections.includes(collection)) ||
    (source !== null && s.sources.includes(source))
  )
}

// ---------------------------------------------------------------------------
// Pinned-text budget

/** Above this share of the model's room, answers get noticeably worse. */
export const PINNED_WARN_FRACTION = 0.5
/** At least this share of the room must stay free for the question, the conversation and passages. */
export const MIN_ROOM_FRACTION = 0.25
export const MIN_ROOM_TOKENS = 1024

/** Same reserve formula as planPrompt, so "fits" here means "fits" there. */
export function capacityFor(contextWindow: number): number {
  const reserve = Math.max(
    256,
    Math.min(MAX_RESPONSE_RESERVE, Math.floor(contextWindow * RESPONSE_RESERVE_FRACTION))
  )
  return Math.max(0, contextWindow - reserve)
}

export function countWords(text: string): number {
  const m = text.match(/\S+/g)
  return m ? m.length : 0
}

/** Roughly 0.75 words per token for English prose; only used for wording. */
export function tokensToWords(tokens: number): number {
  return Math.round((tokens * 0.75) / 10) * 10
}

export function assessPinnedBudget(input: {
  model: string
  contextWindow: number
  ratio?: number
  baseSystemTexts: string[]
  instructions: string
  pins: Array<{ source: string; fileName: string; content: string }>
}): PinnedBudget {
  const ratio = input.ratio ?? 1
  const capacity = capacityFor(input.contextWindow)
  const baseTokens = estimateMessagesTokens(
    input.baseSystemTexts.filter(Boolean).map((content) => ({ role: 'system', content })),
    ratio
  )
  const instructionsTokens = input.instructions.trim()
    ? estimateTokens(renderInstructions(input.instructions), ratio)
    : 0
  const perPin = input.pins.map((p) => ({
    source: p.source,
    fileName: p.fileName,
    tokens: estimateTokens(renderPinnedBlock([p]), ratio),
    words: countWords(p.content),
  }))
  const pinnedTokens = input.pins.length > 0 ? estimateTokens(renderPinnedBlock(input.pins), ratio) : 0

  const used = baseTokens + instructionsTokens + pinnedTokens
  const usedFraction = capacity > 0 ? used / capacity : 1
  const minRoom = Math.max(MIN_ROOM_TOKENS, Math.floor(capacity * MIN_ROOM_FRACTION))
  let level: BudgetLevel = 'ok'
  if (used > capacity - minRoom) level = 'over'
  else if (usedFraction > PINNED_WARN_FRACTION) level = 'warn'

  const roomLeftFraction = Math.max(0, 1 - usedFraction)
  const pct = (f: number) => `${Math.round(f * 100)}%`
  const pinnedWords = perPin.reduce((n, p) => n + p.words, 0)
  let message: string
  if (level === 'over') {
    message =
      `Too large for ${input.model}: the instructions and pinned documents take ${pct(usedFraction)} of ` +
      `what it can read at once, leaving no room for your question and the conversation. ` +
      `Remove a pinned document or choose a model that can read more.`
  } else if (level === 'warn') {
    message =
      `Pinned documents (about ${pinnedWords.toLocaleString('en-US')} words) take ${pct(usedFraction)} of ` +
      `what ${input.model} can read at once. It will work, but long conversations get cut short ` +
      `and answers may get less accurate.`
  } else {
    message =
      input.pins.length > 0
        ? `Pinned documents use about ${pinnedWords.toLocaleString('en-US')} words. ` +
          `Room left for the conversation: ${pct(roomLeftFraction)}.`
        : `Room left for the conversation: ${pct(roomLeftFraction)}.`
  }

  return {
    model: input.model,
    contextWindow: input.contextWindow,
    capacity,
    baseTokens,
    instructionsTokens,
    pinnedTokens,
    perPin,
    usedFraction,
    roomLeftFraction,
    level,
    message,
  }
}

// ---------------------------------------------------------------------------
// Prompt blocks

export function renderInstructions(instructions: string): string {
  return `Instructions for this assistant (follow them in every answer):\n\n${instructions.trim()}`
}

export function renderPinnedBlock(pins: Array<{ fileName: string; content: string }>): string {
  const docs = pins
    .map((p) => `=== Pinned document: ${p.fileName} ===\n${p.content.trim()}\n=== End of ${p.fileName} ===`)
    .join('\n\n')
  return (
    'Pinned guidelines and examples. These documents are always provided in full. ' +
    'Follow the guidelines and match the examples when they apply, and name the ' +
    'document when you rely on it.\n\n' +
    docs
  )
}

export function buildAssistantSystemBlocks(
  instructions: string | null,
  pins: Array<{ fileName: string; content: string }>
): Array<{ role: 'system'; content: string }> {
  const blocks: Array<{ role: 'system'; content: string }> = []
  if (instructions && instructions.trim()) {
    blocks.push({ role: 'system', content: renderInstructions(instructions) })
  }
  if (pins.length > 0) blocks.push({ role: 'system', content: renderPinnedBlock(pins) })
  return blocks
}

// ---------------------------------------------------------------------------
// Wording

export function describeScope(
  scope: RetrievalScope,
  fileNameOf: (source: string) => string,
  countInCollection?: (collection: string) => number | undefined
): string {
  if (scope.mode === 'all') return 'All documents'
  if (scope.mode === 'none') return 'Nothing (uses only its instructions and pinned documents)'
  const parts: string[] = []
  for (const c of scope.collections) {
    const n = countInCollection?.(c)
    parts.push(n === undefined ? `${c} (collection)` : `${c} (${n} file${n === 1 ? '' : 's'})`)
  }
  for (const s of scope.sources) parts.push(fileNameOf(s))
  return parts.length > 0 ? parts.join(', ') : 'Nothing: every file it was limited to is gone'
}

export function uniqueNonEmpty(values: string[]): string[] {
  return [...new Set(values.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean))]
}

/** Display name for a stored file: strips the upload suffix "-<12 hex>" before the extension. */
export function displayFileName(source: string): string {
  const base = source.split(/[/\\]/).at(-1) ?? source
  return base.replace(/^(.*\.[A-Za-z0-9]{1,8})-[0-9a-f]{12}\.[A-Za-z0-9]{1,8}$/, '$1')
}
