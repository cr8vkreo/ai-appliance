import { inject } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { createHash, randomBytes } from 'node:crypto'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import Assistant from '#models/assistant'
import AssistantPin from '#models/assistant_pin'
import ChatSession from '#models/chat_session'
import KbIngestState from '#models/kb_ingest_state'
import KVStore from '#models/kv_store'
import { EmbedFileJob } from '#jobs/embed_file_job'
import { ContextWindowService } from '#services/context_window_service'
import { NomadMdService } from '#services/nomad_md_service'
import { OllamaService } from '#services/ollama_service'
import { RagService } from '#services/rag_service'
import { TokenCalibrationService } from '#services/token_calibration_service'
import { SYSTEM_PROMPTS } from '../../constants/ollama.js'
import { sanitizeCollectionName } from '../../constants/kb_collections.js'
import { ASSISTANT_ICONS, DEFAULT_ASSISTANT_ICON } from '../../constants/assistant_icons.js'
import {
  ASSISTANT_EXPORT_FORMAT,
  ASSISTANT_EXPORT_VERSION,
  type AssistantChatStatus,
  type AssistantExportDocument,
  type AssistantExportEntry,
  type AssistantExportFile,
  type AssistantImportPreview,
  type AssistantInput,
  type AssistantSummary,
  type AssistantWarning,
  type PinnedBudget,
  type RetrievalScope,
} from '../../types/assistant.js'
import {
  assessPinnedBudget,
  buildAssistantSystemBlocks,
  describeScope,
  displayFileName,
  scopeFromAssistant,
  uniqueNonEmpty,
} from '../utils/assistant_scope.js'
import { determineFileType, sanitizeFilename } from '../utils/fs.js'

/** An error whose message is written for the person using the app. */
export class AssistantError extends Error {
  constructor(
    message: string,
    public status = 422
  ) {
    super(message)
  }
}

/** Pins made from an imported file's text when the original file was not included. */
const TEXT_ONLY_PREFIX = 'imported-text:'
/** Original files larger than this travel as text only in an export. */
export const EXPORT_MAX_FILE_BYTES = 25 * 1024 * 1024
export const MAX_PINS = 20

type PinText = { source: string; fileName: string; content: string }

type PinState = 'ok' | 'deleted' | 'inactive' | 'replaced'

/** What the chat endpoint needs for a chat that belongs to an assistant. */
export type AssistantChatContext = {
  assistantId: number
  model: string
  /** Reply "I couldn't find that in your documents." without the model when the search finds nothing. */
  strict: boolean
  /** Set when the chat must not be sent; the reason, in plain words. */
  refusal: string | null
  pipeline: {
    systemBlocks: Array<{ role: 'system'; content: string }>
    scope: RetrievalScope
    excludeSources: string[]
    strict: boolean
  }
}

@inject()
export class AssistantService {
  constructor(
    private ragService: RagService,
    private ollamaService: OllamaService,
    private contextWindowService: ContextWindowService,
    private tokenCalibration: TokenCalibrationService,
    private nomadMdService: NomadMdService
  ) {}

  /** Extracted text by source, so picking a document and then saving extracts (and OCRs) once. */
  private static extractCache = new Map<string, { fingerprint: string; text: string }>()

  // -------------------------------------------------------------------------
  // Reading

  async list(includeArchived = false): Promise<AssistantSummary[]> {
    const query = Assistant.query()
      .where('type', 'assistant')
      .preload('pins', (q) => q.orderBy('position', 'asc'))
      .orderBy('name', 'asc')
    if (!includeArchived) query.whereNull('archived_at')
    return (await query).map((a) => this.toSummary(a))
  }

  async find(id: number): Promise<Assistant | null> {
    return await Assistant.query()
      .where('id', id)
      .preload('pins', (q) => q.orderBy('position', 'asc'))
      .first()
  }

  async findOrFail(id: number): Promise<Assistant> {
    const a = await this.find(id)
    if (!a) throw new AssistantError('That assistant does not exist.', 404)
    return a
  }

  toSummary(a: Assistant): AssistantSummary {
    return {
      id: a.id,
      type: a.type,
      name: a.name,
      icon: a.icon,
      description: a.description,
      instructions: a.instructions ?? '',
      searchMode: a.search_mode,
      scopeCollections: a.scope_collections,
      scopeSources: a.scope_sources,
      model: a.model,
      templateKey: a.template_key,
      strict: Boolean(a.strict_no_guess),
      archived: a.archived_at !== null,
      pins: (a.pins ?? []).map((p) => ({
        source: p.source,
        fileName: p.file_name,
        charCount: p.char_count,
      })),
      updatedAt: a.updated_at.toISO() ?? '',
    }
  }

  // -------------------------------------------------------------------------
  // Documents

  /** size:mtime of a stored file, or null when it is gone. */
  async fingerprint(source: string): Promise<string | null> {
    if (source.startsWith(TEXT_ONLY_PREFIX)) return null
    try {
      const s = await stat(resolve(source))
      return s.isFile() ? `${s.size}:${Math.round(s.mtimeMs)}` : null
    } catch {
      return null
    }
  }

  private async ingestRows(sources: string[]): Promise<Map<string, KbIngestState>> {
    const list = uniqueNonEmpty(sources)
    if (list.length === 0) return new Map()
    const rows = await KbIngestState.query().whereIn('file_path', list)
    return new Map(rows.map((r) => [r.file_path, r]))
  }

  /** Every document the knowledge base knows about (not ZIM archives, not the eval corpus). */
  private async knownSources(): Promise<Map<string, KbIngestState>> {
    const rows = await KbIngestState.query()
    return new Map(
      rows
        .filter((r) => determineFileType(r.file_path) !== 'zim')
        .map((r) => [r.file_path, r])
    )
  }

  /**
   * The full text of a document to pin, extracted the way the knowledge base
   * reads it (OCR text for scanned PDFs and images).
   */
  async extractPin(source: string): Promise<PinText & { fingerprint: string }> {
    const fileName = displayFileName(source)
    const type = determineFileType(source)
    if (type === 'zim') {
      throw new AssistantError(`"${fileName}" is an offline library archive and cannot be pinned.`)
    }
    if (type === 'unknown') {
      throw new AssistantError(`"${fileName}" is not a document type that can be pinned.`)
    }
    const fingerprint = await this.fingerprint(source)
    if (!fingerprint) throw new AssistantError(`"${fileName}" no longer exists in the Knowledge Base.`)

    const cached = AssistantService.extractCache.get(source)
    if (cached && cached.fingerprint === fingerprint) {
      return { source, fileName, content: cached.text, fingerprint }
    }
    let text: string | null
    try {
      text = await this.ragService.extractFullText(resolve(source))
    } catch (error) {
      logger.warn({ err: error, source }, '[AssistantService] text extraction failed')
      text = null
    }
    if (!text || !text.trim()) {
      throw new AssistantError(
        `No readable text was found in "${fileName}". If it is a scan, check that it is clear enough to read.`
      )
    }
    const clean = text.replace(/\u0000/g, '').trim()
    AssistantService.extractCache.set(source, { fingerprint, text: clean })
    if (AssistantService.extractCache.size > 30) {
      const oldest = AssistantService.extractCache.keys().next().value
      if (oldest) AssistantService.extractCache.delete(oldest)
    }
    return { source, fileName, content: clean, fingerprint }
  }

  /** Pin texts for a list of sources, reusing an assistant's stored pins where the file is unchanged. */
  private async pinTexts(sources: string[], existing: AssistantPin[] = []): Promise<PinText[]> {
    const out: PinText[] = []
    for (const source of uniqueNonEmpty(sources)) {
      const pin = existing.find((p) => p.source === source)
      if (pin && (source.startsWith(TEXT_ONLY_PREFIX) || pin.file_fingerprint === (await this.fingerprint(source)))) {
        out.push({ source, fileName: pin.file_name, content: pin.content })
      } else {
        const extracted = await this.extractPin(source)
        out.push({ source, fileName: extracted.fileName, content: extracted.content })
      }
    }
    return out
  }

  // -------------------------------------------------------------------------
  // Room left (pinned-text budget)

  private async installedModelNames(): Promise<string[] | null> {
    try {
      // Chat models only: a text-completion model is never used for a chat.
      return (await this.ollamaService.getChatModels()).map((m) => m.name)
    } catch {
      return null
    }
  }

  /** The model a chat uses when the assistant does not choose one. */
  async defaultModel(requested?: string | null): Promise<string> {
    const installed = await this.installedModelNames()
    if (requested && (!installed || installed.includes(requested))) return requested
    const last = (await KVStore.getValue('chat.lastModel')) as string | null
    if (last && (!installed || installed.includes(last))) return last
    return installed?.[0] ?? requested ?? last ?? 'default'
  }

  /** The model an assistant's chat will actually use. */
  async effectiveModel(assistantModel: string | null, requested?: string | null) {
    const installed = await this.installedModelNames()
    if (assistantModel && (!installed || installed.includes(assistantModel))) {
      return { model: assistantModel, missing: null as string | null }
    }
    return {
      model: await this.defaultModel(requested),
      missing: assistantModel && installed ? assistantModel : null,
    }
  }

  async budgetFor(model: string, instructions: string, pins: PinText[]): Promise<PinnedBudget> {
    const [contextWindow, ratio, nomadMd] = await Promise.all([
      this.contextWindowService.windowFor(model).catch(() => 4096),
      this.tokenCalibration.ratioFor(model).catch(() => 1),
      this.nomadMdService.getSystemPrompt().catch(() => null),
    ])
    return assessPinnedBudget({
      model,
      contextWindow,
      ratio,
      baseSystemTexts: [SYSTEM_PROMPTS.default, nomadMd ?? ''],
      instructions,
      pins,
    })
  }

  /** The room-left bar on the create/edit form. */
  async previewBudget(input: {
    model?: string | null
    instructions?: string | null
    pinnedSources?: string[]
    assistantId?: number | null
  }): Promise<PinnedBudget> {
    const existing = input.assistantId ? (await this.find(input.assistantId))?.pins ?? [] : []
    const pins = await this.pinTexts(input.pinnedSources ?? [], existing)
    const { model } = await this.effectiveModel(input.model ?? null)
    return await this.budgetFor(model, input.instructions ?? '', pins)
  }

  // -------------------------------------------------------------------------
  // Create / edit / archive

  private async validateInput(input: AssistantInput, existing: AssistantPin[] = []) {
    const known = await this.knownSources()
    const pinned = uniqueNonEmpty(input.pinnedSources ?? [])
    if (pinned.length > MAX_PINS) {
      throw new AssistantError(`An assistant can have at most ${MAX_PINS} pinned documents.`)
    }
    for (const s of pinned) {
      const keepsStoredPin = existing.some((p) => p.source === s)
      if (!keepsStoredPin && !known.has(s)) {
        throw new AssistantError(`"${displayFileName(s)}" is not in the Knowledge Base.`)
      }
    }
    const scopeSources = uniqueNonEmpty(input.scopeSources ?? [])
    for (const s of scopeSources) {
      if (!known.has(s)) {
        throw new AssistantError(`"${displayFileName(s)}" is not in the Knowledge Base, so it cannot be searched.`)
      }
    }
    const scopeCollections = uniqueNonEmpty(input.scopeCollections ?? [])
      .map((c) => sanitizeCollectionName(c))
      .filter((c): c is string => !!c)
    if (input.searchMode === 'scoped' && scopeCollections.length === 0 && scopeSources.length === 0) {
      throw new AssistantError(
        'Choose at least one collection or file for this assistant to search, or pick "All documents" or "None".'
      )
    }
    return { pinned, scopeSources, scopeCollections }
  }

  private async saveFromInput(assistant: Assistant | null, input: AssistantInput): Promise<Assistant> {
    const existingPins = assistant?.pins ?? []
    const { pinned, scopeSources, scopeCollections } = await this.validateInput(input, existingPins)

    // Extract (and OCR) outside the transaction; it can take a while for scans.
    const pinData: Array<PinText & { fingerprint: string | null }> = []
    for (const source of pinned) {
      const stored = existingPins.find((p) => p.source === source)
      const fp = await this.fingerprint(source)
      if (stored && (source.startsWith(TEXT_ONLY_PREFIX) || (fp && stored.file_fingerprint === fp) || !fp)) {
        // Unchanged, text-only, or the file is gone: keep the stored text.
        pinData.push({ source, fileName: stored.file_name, content: stored.content, fingerprint: stored.file_fingerprint })
      } else {
        // New pin, or the file was replaced: saving takes the new version.
        pinData.push(await this.extractPin(source))
      }
    }

    // Block saving when the pinned text cannot fit the model it will run on.
    const { model } = await this.effectiveModel(input.model ?? null)
    const budget = await this.budgetFor(model, input.instructions ?? '', pinData)
    if (budget.level === 'over') throw new AssistantError(budget.message)

    const saved = await db.transaction(async (trx) => {
      const a = assistant ?? new Assistant()
      a.useTransaction(trx)
      a.type = 'assistant'
      a.name = input.name.trim()
      a.icon = input.icon ?? null
      a.description = input.description?.trim() || null
      a.instructions = input.instructions?.trim() || null
      a.search_mode = input.searchMode
      a.scope_collections = input.searchMode === 'scoped' ? scopeCollections : []
      a.scope_sources = input.searchMode === 'scoped' ? scopeSources : []
      a.model = input.model?.trim() || null
      a.strict_no_guess = input.searchMode !== 'none' && Boolean(input.strict)
      if (!assistant) a.template_key = input.templateKey ?? null
      await a.save()

      await AssistantPin.query({ client: trx }).where('assistant_id', a.id).delete()
      let position = 0
      for (const p of pinData) {
        await AssistantPin.create(
          {
            assistant_id: a.id,
            position: position++,
            source: p.source,
            file_name: p.fileName,
            content: p.content,
            content_hash: sha256(p.content),
            char_count: p.content.length,
            file_fingerprint: p.fingerprint,
          },
          { client: trx }
        )
      }
      return a
    })
    return (await this.find(saved.id))!
  }

  async create(input: AssistantInput): Promise<Assistant> {
    return await this.saveFromInput(null, input)
  }

  async update(id: number, input: AssistantInput): Promise<Assistant> {
    const a = await this.findOrFail(id)
    if (a.archived_at) throw new AssistantError('This assistant is archived and cannot be changed.')
    return await this.saveFromInput(a, input)
  }

  /** "Delete": hide it from the list. Its chats keep working with their original limits. */
  async archive(id: number): Promise<void> {
    const a = await this.findOrFail(id)
    a.archived_at = DateTime.now()
    await a.save()
  }

  // -------------------------------------------------------------------------
  // Warnings and chat-time checks

  private async pinStates(pins: AssistantPin[]): Promise<Map<number, PinState>> {
    const rows = await this.ingestRows(pins.map((p) => p.source))
    const out = new Map<number, PinState>()
    for (const p of pins) {
      if (p.source.startsWith(TEXT_ONLY_PREFIX)) {
        out.set(p.id, 'ok')
        continue
      }
      const fp = await this.fingerprint(p.source)
      const row = rows.get(p.source)
      if (!fp) out.set(p.id, 'deleted')
      else if (row && !row.active) out.set(p.id, 'inactive')
      else if (p.file_fingerprint && fp !== p.file_fingerprint) out.set(p.id, 'replaced')
      else out.set(p.id, 'ok')
    }
    return out
  }

  /** Pins that go into the prompt: deleted and switched-off documents are left out. */
  private usablePins(pins: AssistantPin[], states: Map<number, PinState>): PinText[] {
    return pins
      .filter((p) => {
        const st = states.get(p.id)
        return st === 'ok' || st === 'replaced'
      })
      .map((p) => ({ source: p.source, fileName: p.file_name, content: p.content }))
  }

  async warningsFor(a: Assistant, states?: Map<number, PinState>): Promise<AssistantWarning[]> {
    const warnings: AssistantWarning[] = []
    const pinStates = states ?? (await this.pinStates(a.pins ?? []))
    for (const p of a.pins ?? []) {
      const st = pinStates.get(p.id)
      const name = p.file_name
      if (st === 'deleted') {
        warnings.push({
          kind: 'deleted',
          source: p.source,
          fileName: name,
          message: `Pinned document "${name}" was deleted, so it is no longer included. Remove it from this assistant or pin its replacement.`,
        })
      } else if (st === 'inactive') {
        warnings.push({
          kind: 'inactive',
          source: p.source,
          fileName: name,
          message: `Pinned document "${name}" is switched off in the Knowledge Base, so it is not included. Switch it back on, or remove it from this assistant.`,
        })
      } else if (st === 'replaced') {
        warnings.push({
          kind: 'replaced',
          source: p.source,
          fileName: name,
          message: `Pinned document "${name}" has changed since it was pinned. The assistant still uses the version it was saved with; open the assistant and save it to use the new version.`,
        })
      }
    }

    if (a.search_mode === 'scoped') {
      let remaining = 0
      for (const s of a.scope_sources) {
        if (await this.fingerprint(s)) remaining++
        else {
          warnings.push({
            kind: 'scope_missing_file',
            source: s,
            fileName: displayFileName(s),
            message: `"${displayFileName(s)}", one of the files this assistant may search, was deleted.`,
          })
        }
      }
      if (remaining === 0 && a.scope_collections.length === 0) {
        warnings.push({
          kind: 'scope_empty',
          message: 'Every file this assistant may search is gone, so it searches nothing. Edit it to choose new files.',
        })
      }
    }

    if (a.search_mode !== 'none') {
      const ragEnabled = (await KVStore.getValue('rag.enabled')) ?? true
      if (ragEnabled === false || (ragEnabled as unknown) === 'false') {
        warnings.push({
          kind: 'search_off',
          message: 'Knowledge Base search is switched off, so this assistant only uses its instructions and pinned documents.',
        })
      }
    }
    return warnings
  }

  private async collectionCounts(collections: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>()
    if (collections.length === 0) return out
    const rows = await KbIngestState.query()
      .whereIn('collection', collections)
      .where('active', true)
      .count('* as total')
      .select('collection')
      .groupBy('collection')
    for (const r of rows) out.set(r.collection as string, Number((r as any).$extras.total))
    return out
  }

  async searchSummary(a: Assistant): Promise<string> {
    const scope = scopeFromAssistant(a)
    const counts = scope.mode === 'scoped' ? await this.collectionCounts(scope.collections) : new Map()
    return describeScope(scope, displayFileName, (c) => counts.get(c) ?? 0)
  }

  /** Everything the chat header needs, for the model the page is about to use. */
  async status(id: number, requestedModel?: string | null): Promise<AssistantChatStatus> {
    const a = await this.findOrFail(id)
    const states = await this.pinStates(a.pins)
    const warnings = await this.warningsFor(a, states)
    const { model, missing } = await this.effectiveModel(a.model, requestedModel)
    if (missing) {
      warnings.push({
        kind: 'model_missing',
        model: missing,
        message: `This assistant is set to use ${missing}, which is not installed, so it uses ${model} instead.`,
      })
    }
    const pins = this.usablePins(a.pins, states)
    const budget = await this.budgetFor(model, a.instructions ?? '', pins)
    if (budget.level === 'over') {
      warnings.unshift({ kind: 'too_large', message: budget.message })
    }
    return {
      assistant: this.toSummary(a),
      effectiveModel: model,
      searchSummary: await this.searchSummary(a),
      budget,
      warnings,
      canSend: budget.level !== 'over',
    }
  }

  /**
   * Resolve a chat's assistant on the server, from the chat session. Returns
   * null for a normal chat. The scope comes from the saved assistant only;
   * nothing in the request can widen it.
   */
  async resolveChatContext(
    sessionId: number | undefined,
    requestedModel: string
  ): Promise<AssistantChatContext | null> {
    if (!sessionId) return null
    const session = await ChatSession.find(sessionId)
    if (!session?.assistant_id) return null
    const a = await this.find(session.assistant_id)
    if (!a) return null

    const states = await this.pinStates(a.pins)
    const pins = this.usablePins(a.pins, states)
    const { model } = await this.effectiveModel(a.model, requestedModel)
    const budget = await this.budgetFor(model, a.instructions ?? '', pins)
    return {
      assistantId: a.id,
      model,
      strict: a.search_mode !== 'none' && Boolean(a.strict_no_guess),
      refusal:
        budget.level === 'over'
          ? `${a.name}: ${budget.message} Nothing was sent, so no text was cut off.`
          : null,
      pipeline: {
        systemBlocks: buildAssistantSystemBlocks(a.instructions, pins),
        scope: scopeFromAssistant(a),
        // Every pinned source, usable or not: their passages are never searched.
        excludeSources: a.pins.map((p) => p.source),
        strict: a.search_mode !== 'none' && Boolean(a.strict_no_guess),
      },
    }
  }

  // -------------------------------------------------------------------------
  // Export / import

  private async exportDocument(source: string, collection: string | null | undefined, includeData: boolean) {
    const fileName = displayFileName(source)
    if (source.startsWith(TEXT_ONLY_PREFIX)) {
      return { fileName, sha256: null, data: null, collection: collection ?? null }
    }
    try {
      const bytes = await readFile(resolve(source))
      return {
        fileName,
        sha256: sha256(bytes),
        data: includeData && bytes.length <= EXPORT_MAX_FILE_BYTES ? bytes.toString('base64') : null,
        collection: collection ?? null,
      }
    } catch {
      return { fileName, sha256: null, data: null, collection: collection ?? null }
    }
  }

  async exportFile(ids: number[]): Promise<AssistantExportFile> {
    const assistants = await Assistant.query()
      .whereIn('id', ids)
      .where('type', 'assistant')
      .preload('pins', (q) => q.orderBy('position', 'asc'))
      .orderBy('name', 'asc')
    if (assistants.length === 0) throw new AssistantError('Choose at least one assistant to export.')
    const rows = await this.ingestRows(
      assistants.flatMap((a) => [...a.scope_sources, ...a.pins.map((p) => p.source)])
    )
    const entries: AssistantExportEntry[] = []
    for (const a of assistants) {
      const scopeFiles: AssistantExportDocument[] = []
      for (const s of a.scope_sources) {
        scopeFiles.push(await this.exportDocument(s, rows.get(s)?.collection, true))
      }
      const pins: AssistantExportEntry['pins'] = []
      for (const p of a.pins) {
        const doc = await this.exportDocument(p.source, rows.get(p.source)?.collection, true)
        pins.push({ ...doc, fileName: p.file_name, text: p.content, contentHash: p.content_hash })
      }
      entries.push({
        type: 'assistant',
        name: a.name,
        icon: a.icon,
        description: a.description,
        instructions: a.instructions ?? '',
        searchMode: a.search_mode,
        scopeCollections: a.scope_collections,
        scopeFiles,
        model: a.model,
        templateKey: a.template_key,
        strict: Boolean(a.strict_no_guess),
        pins,
      })
    }
    return {
      format: ASSISTANT_EXPORT_FORMAT,
      version: ASSISTANT_EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      assistants: entries,
    }
  }

  /** Find a file already on this appliance with the same name and identical bytes. */
  private async findMatchingFile(
    doc: { fileName: string; sha256: string | null },
    known: Map<string, KbIngestState>
  ): Promise<string | null> {
    if (!doc.sha256) return null
    for (const source of known.keys()) {
      if (displayFileName(source) !== doc.fileName) continue
      try {
        if (sha256(await readFile(resolve(source))) === doc.sha256) return source
      } catch {
        // unreadable: not a match
      }
    }
    return null
  }

  /**
   * Work out what importing a file would do, without changing anything. The
   * same plan drives the real import, so the preview is exactly what happens.
   */
  private async planImport(raw: unknown) {
    const errors: string[] = []
    const file = parseExportFile(raw, errors)
    const known = await this.knownSources()
    const installed = await this.installedModelNames()
    const takenNames = new Set((await Assistant.query().whereNull('archived_at')).map((a) => a.name.toLowerCase()))
    const existingCollections = new Set(
      (await KbIngestState.query().whereNotNull('collection').select('collection')).map((r) => r.collection as string)
    )

    const plans = []
    for (const [index, entry] of (file?.assistants ?? []).entries()) {
      const issues: AssistantImportPreview['assistants'][number]['issues'] = []
      if (entry.type !== 'assistant') {
        issues.push({ level: 'warn', message: 'Skipped: this is an agent, and agents are not available yet.' })
        plans.push({ index, entry, skip: true, createAs: entry.name, issues, pinActions: [], scopeActions: [] })
        continue
      }
      let createAs = entry.name
      for (let n = 2; takenNames.has(createAs.toLowerCase()); n++) createAs = `${entry.name} (${n})`
      takenNames.add(createAs.toLowerCase())
      if (createAs !== entry.name) {
        issues.push({ level: 'info', message: `An assistant named "${entry.name}" already exists, so this one will be called "${createAs}".` })
      }

      const pinActions: Array<{ doc: AssistantImportPinDoc; action: 'use_existing' | 'add_document' | 'text_only'; source: string | null }> = []
      for (const pin of entry.pins) {
        const match = await this.findMatchingFile(pin, known)
        if (match) pinActions.push({ doc: pin, action: 'use_existing', source: match })
        else if (pin.data) pinActions.push({ doc: pin, action: 'add_document', source: null })
        else {
          pinActions.push({ doc: pin, action: 'text_only', source: null })
          issues.push({
            level: 'warn',
            message: `Pinned document "${pin.fileName}" is not on this appliance and the file did not include it (it was too large). Its text will still be pinned, but it will not appear in Documents.`,
          })
        }
      }

      const scopeActions: Array<{ doc: AssistantExportDocument; action: 'use_existing' | 'add_document' | 'drop'; source: string | null }> = []
      for (const doc of entry.scopeFiles) {
        const match = await this.findMatchingFile(doc, known)
        if (match) scopeActions.push({ doc, action: 'use_existing', source: match })
        else if (doc.data) scopeActions.push({ doc, action: 'add_document', source: null })
        else {
          scopeActions.push({ doc, action: 'drop', source: null })
          issues.push({
            level: 'warn',
            message: `"${doc.fileName}", a file it may search, is not on this appliance and was not included in the file. It will be left out of what this assistant searches.`,
          })
        }
      }
      const added = [...pinActions, ...scopeActions].filter((x) => x.action === 'add_document')
      if (added.length > 0) {
        issues.push({
          level: 'info',
          message: `${added.length} document${added.length === 1 ? '' : 's'} will be added to the Knowledge Base: ${[...new Set(added.map((x) => x.doc.fileName))].join(', ')}.`,
        })
      }

      for (const c of entry.scopeCollections) {
        if (!existingCollections.has(c)) {
          issues.push({
            level: 'warn',
            message: `There is no "${c}" collection on this appliance yet. The assistant will search it as soon as documents are added to it.`,
          })
        }
      }
      if (
        entry.searchMode === 'scoped' &&
        entry.scopeCollections.length === 0 &&
        scopeActions.every((s) => s.action === 'drop')
      ) {
        issues.push({ level: 'warn', message: 'None of the files it may search are available, so it will search nothing until you edit it.' })
      }
      if (entry.model && installed && !installed.includes(entry.model)) {
        issues.push({
          level: 'warn',
          message: `It is set to use the model ${entry.model}, which is not installed here. It will use your default model until ${entry.model} is installed.`,
        })
      }
      plans.push({ index, entry, skip: false, createAs, issues, pinActions, scopeActions })
    }
    return { errors, plans }
  }

  async previewImport(raw: unknown): Promise<AssistantImportPreview> {
    const { errors, plans } = await this.planImport(raw)
    return {
      errors,
      assistants: plans.map((p) => ({
        index: p.index,
        name: p.entry.name,
        createAs: p.createAs,
        icon: p.entry.icon,
        searchSummary: describeScope(
          p.entry.searchMode === 'scoped'
            ? {
                mode: 'scoped',
                collections: p.entry.scopeCollections,
                sources: p.scopeActions.filter((s) => s.action !== 'drop').map((s) => s.doc.fileName),
              }
            : { mode: p.entry.searchMode },
          (s) => s
        ),
        pins: p.pinActions.map((x) => ({ fileName: x.doc.fileName, action: x.action })),
        issues: p.issues,
      })),
    }
  }

  /** Write an imported document into the uploads folder and queue it for the Knowledge Base. */
  private async addImportedDocument(doc: AssistantExportDocument): Promise<string> {
    const bytes = Buffer.from(doc.data!, 'base64')
    const ext = doc.fileName.includes('.') ? doc.fileName.split('.').at(-1)!.toLowerCase() : 'txt'
    const storedName = `${sanitizeFilename(doc.fileName)}-${randomBytes(6).toString('hex')}.${sanitizeFilename(ext)}`
    const fullPath = app.makePath(RagService.UPLOADS_STORAGE_PATH, storedName)
    await writeFile(fullPath, bytes)
    const collection = sanitizeCollectionName(doc.collection ?? null)
    await EmbedFileJob.dispatch({ filePath: fullPath, fileName: storedName, ...(collection ? { collection } : {}) })
    return fullPath
  }

  async applyImport(raw: unknown, onlyIndexes?: number[]): Promise<AssistantSummary[]> {
    const { errors, plans } = await this.planImport(raw)
    if (errors.length > 0) throw new AssistantError(errors.join(' '))
    const created: AssistantSummary[] = []
    // The same file can be needed twice (pinned by one assistant, searched by another).
    const addedBySha = new Map<string, string>()
    const add = async (doc: AssistantExportDocument) => {
      const key = doc.sha256 ?? `${doc.fileName}:${doc.data?.length}`
      const existing = addedBySha.get(key)
      if (existing) return existing
      const path = await this.addImportedDocument(doc)
      addedBySha.set(key, path)
      return path
    }

    for (const plan of plans) {
      if (plan.skip || (onlyIndexes && !onlyIndexes.includes(plan.index))) continue
      const entry = plan.entry
      const scopeSources: string[] = []
      for (const s of plan.scopeActions) {
        if (s.action === 'use_existing') scopeSources.push(s.source!)
        else if (s.action === 'add_document') scopeSources.push(await add(s.doc))
      }
      const pinRows: Array<{ source: string; fileName: string; text: string; fingerprint: string | null }> = []
      for (const p of plan.pinActions) {
        let source: string
        if (p.action === 'use_existing') source = p.source!
        else if (p.action === 'add_document') source = await add(p.doc)
        else source = `${TEXT_ONLY_PREFIX}${p.doc.fileName}`
        pinRows.push({ source, fileName: p.doc.fileName, text: p.doc.text, fingerprint: await this.fingerprint(source) })
      }

      const a = await db.transaction(async (trx) => {
        const row = await Assistant.create(
          {
            type: 'assistant',
            name: plan.createAs,
            icon: entry.icon,
            description: entry.description,
            instructions: entry.instructions || null,
            search_mode: entry.searchMode,
            scope_collections: entry.searchMode === 'scoped' ? entry.scopeCollections : [],
            scope_sources: entry.searchMode === 'scoped' ? scopeSources : [],
            model: entry.model,
            template_key: entry.templateKey,
            strict_no_guess: entry.searchMode !== 'none' && Boolean(entry.strict),
          },
          { client: trx }
        )
        let position = 0
        for (const p of pinRows) {
          await AssistantPin.create(
            {
              assistant_id: row.id,
              position: position++,
              source: p.source,
              file_name: p.fileName,
              content: p.text,
              content_hash: sha256(p.text),
              char_count: p.text.length,
              file_fingerprint: p.fingerprint,
            },
            { client: trx }
          )
        }
        return row
      })
      created.push(this.toSummary((await this.find(a.id))!))
    }
    return created
  }
}

type AssistantImportPinDoc = AssistantExportEntry['pins'][number]

export function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

/**
 * Check an export file's shape by hand: it comes from another machine, so
 * nothing in it is trusted. Problems are collected in `errors` in plain words.
 */
export function parseExportFile(raw: unknown, errors: string[]): AssistantExportFile | null {
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null)
  const strList = (v: unknown, max = 200) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, max)) : []

  if (!isObj(raw) || raw.format !== ASSISTANT_EXPORT_FORMAT) {
    errors.push('This is not an assistants file exported from an AI Appliance.')
    return null
  }
  if (typeof raw.version !== 'number' || raw.version > ASSISTANT_EXPORT_VERSION) {
    errors.push('This assistants file comes from a newer version of the app. Update this appliance, then import it again.')
    return null
  }
  if (!Array.isArray(raw.assistants) || raw.assistants.length === 0) {
    errors.push('The file does not contain any assistants.')
    return null
  }
  const doc = (v: unknown): AssistantExportDocument | null => {
    if (!isObj(v)) return null
    const fileName = str(v.fileName, 255)
    if (!fileName) return null
    const data = typeof v.data === 'string' && /^[A-Za-z0-9+/=\s]*$/.test(v.data.slice(0, 1000)) ? v.data : null
    return {
      fileName: fileName.replace(/[/\\]/g, '_'),
      sha256: typeof v.sha256 === 'string' && /^[0-9a-f]{64}$/.test(v.sha256) ? v.sha256 : null,
      data,
      collection: str(v.collection, 100),
    }
  }
  const assistants: AssistantExportEntry[] = []
  for (const [i, a] of raw.assistants.entries()) {
    if (!isObj(a) || !str(a.name, 120)?.trim()) {
      errors.push(`Assistant ${i + 1} in the file has no name and cannot be imported.`)
      continue
    }
    const mode = a.searchMode === 'scoped' || a.searchMode === 'none' ? a.searchMode : 'all'
    const pins: AssistantExportEntry['pins'] = []
    for (const p of Array.isArray(a.pins) ? a.pins.slice(0, MAX_PINS) : []) {
      const d = doc(p)
      const text = isObj(p) ? str(p.text, 5_000_000) : null
      if (d && text) pins.push({ ...d, text, contentHash: sha256(text) })
    }
    assistants.push({
      type: a.type === 'agent' ? 'agent' : 'assistant',
      name: str(a.name, 120)!.trim(),
      icon: (ASSISTANT_ICONS as readonly string[]).includes(str(a.icon, 64) ?? '')
        ? str(a.icon, 64)
        : DEFAULT_ASSISTANT_ICON,
      description: str(a.description, 500),
      instructions: str(a.instructions, 20_000) ?? '',
      searchMode: mode,
      scopeCollections: strList(a.scopeCollections, 100)
        .map((c) => sanitizeCollectionName(c))
        .filter((c): c is string => !!c),
      scopeFiles: (Array.isArray(a.scopeFiles) ? a.scopeFiles : []).map(doc).filter((d): d is AssistantExportDocument => !!d),
      model: str(a.model, 255),
      templateKey: str(a.templateKey, 64),
      strict: a.strict === true,
      pins,
    })
  }
  return {
    format: ASSISTANT_EXPORT_FORMAT,
    version: raw.version,
    exportedAt: str(raw.exportedAt, 64) ?? '',
    assistants,
  }
}
