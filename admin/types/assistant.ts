/**
 * Assistants: saved chat setups. Shared by the server and the pages.
 */

/** 'agent' is reserved for later; nothing creates or shows agents yet. */
export type AssistantType = 'assistant' | 'agent'

/** What the assistant may search: everything, only a chosen scope, or nothing. */
export type AssistantSearchMode = 'all' | 'scoped' | 'none'

export type RetrievalScope =
  | { mode: 'all' }
  | { mode: 'none' }
  | { mode: 'scoped'; collections: string[]; sources: string[] }

/** How much of the model's room the fixed text (instructions + pinned) takes. */
export type BudgetLevel = 'ok' | 'warn' | 'over'

export type PinnedBudget = {
  model: string
  /** The model's working window for this appliance, in tokens. */
  contextWindow: number
  /** Window minus the part held back for the answer. */
  capacity: number
  /** System prompts the appliance always sends (formatting + appliance instructions). */
  baseTokens: number
  instructionsTokens: number
  pinnedTokens: number
  perPin: Array<{ source: string; fileName: string; tokens: number; words: number }>
  /** Share of capacity used by base + instructions + pinned, 0..1+. */
  usedFraction: number
  /** Share of capacity left for the question, the conversation and passages. */
  roomLeftFraction: number
  level: BudgetLevel
  /** Plain-language summary for the room-left bar. */
  message: string
}

export type PinWarningKind = 'deleted' | 'inactive' | 'replaced'

export type AssistantWarning =
  | { kind: PinWarningKind; source: string; fileName: string; message: string }
  | { kind: 'scope_missing_file'; source: string; fileName: string; message: string }
  | { kind: 'scope_empty'; message: string }
  | { kind: 'model_missing'; model: string; message: string }
  | { kind: 'too_large'; message: string }
  | { kind: 'search_off'; message: string }

export type AssistantPinSummary = {
  source: string
  fileName: string
  charCount: number
}

export type AssistantSummary = {
  id: number
  type: AssistantType
  name: string
  icon: string | null
  description: string | null
  instructions: string
  searchMode: AssistantSearchMode
  scopeCollections: string[]
  scopeSources: string[]
  model: string | null
  templateKey: string | null
  /** When nothing relevant is found: say so, don't guess. */
  strict: boolean
  archived: boolean
  pins: AssistantPinSummary[]
  updatedAt: string
}

/** What the chat header shows for the active assistant and model. */
export type AssistantChatStatus = {
  assistant: AssistantSummary
  /** The model this chat will actually use. */
  effectiveModel: string
  /** "All documents" / "HR Policies (3 files), contract.pdf" / "Nothing" */
  searchSummary: string
  budget: PinnedBudget | null
  warnings: AssistantWarning[]
  /** False when sending would be refused (pinned text no longer fits). */
  canSend: boolean
}

/** The fields the create/edit form sends. */
export type AssistantInput = {
  name: string
  icon?: string | null
  description?: string | null
  instructions?: string | null
  searchMode: AssistantSearchMode
  scopeCollections?: string[]
  scopeSources?: string[]
  model?: string | null
  templateKey?: string | null
  pinnedSources?: string[]
  strict?: boolean
}

// ---------------------------------------------------------------------------
// Export / import file

export const ASSISTANT_EXPORT_FORMAT = 'ai-appliance-assistants'
export const ASSISTANT_EXPORT_VERSION = 1

export type AssistantExportFile = {
  format: typeof ASSISTANT_EXPORT_FORMAT
  version: number
  exportedAt: string
  assistants: AssistantExportEntry[]
}

export type AssistantExportDocument = {
  fileName: string
  /** sha256 of the original file bytes, used to find the same file on another appliance. */
  sha256: string | null
  /** The original file, base64. Null when it was too large to include. */
  data: string | null
  /** The Knowledge Base collection it was in, so an imported copy lands in the same place. */
  collection?: string | null
}

export type AssistantExportEntry = {
  type: AssistantType
  name: string
  icon: string | null
  description: string | null
  instructions: string
  searchMode: AssistantSearchMode
  /** Collections are carried by name. */
  scopeCollections: string[]
  scopeFiles: AssistantExportDocument[]
  model: string | null
  templateKey: string | null
  strict?: boolean
  pins: Array<AssistantExportDocument & { text: string; contentHash: string }>
}

export type ImportIssueLevel = 'info' | 'warn'

export type AssistantImportPreview = {
  assistants: Array<{
    index: number
    name: string
    /** Name it will be created under (renamed when the name is taken). */
    createAs: string
    icon: string | null
    searchSummary: string
    pins: Array<{ fileName: string; action: 'use_existing' | 'add_document' | 'text_only' }>
    issues: Array<{ level: ImportIssueLevel; message: string }>
  }>
  /** Problems with the file as a whole (wrong format, unreadable). */
  errors: string[]
}
