import { SERVICE_NAMES } from '../../constants/service_names.js'

/**
 * First-run setup plan, and the pure logic that turns it plus live status into
 * what the progress page shows and what it should start next.
 *
 * Shared by the server (SetupJob works through the plan one app at a time;
 * the status endpoint reports it) and the progress page (which only displays
 * it). Kept free of framework imports so both sides, and the tests, can use it.
 */

export type SetupAppKey = 'ai' | 'library' | 'files' | 'pdf'

export type SetupAppDefinition = {
  key: SetupAppKey
  title: string
  description: string
  /** Containers behind the app, in install order. */
  services: string[]
  required: boolean
  defaultOn: boolean
}

/** Install order is the order of this list: the AI first, so model downloads start soonest. */
export const SETUP_APPS: SetupAppDefinition[] = [
  {
    key: 'ai',
    title: 'AI Assistant',
    description:
      'The AI engine and the search index for your documents. Required: everything else builds on it.',
    services: [SERVICE_NAMES.QDRANT, SERVICE_NAMES.OLLAMA],
    required: true,
    defaultOn: true,
  },
  {
    key: 'library',
    title: 'Offline Library',
    description: 'Read reference collections such as Wikipedia without internet.',
    services: [SERVICE_NAMES.KIWIX],
    required: false,
    defaultOn: true,
  },
  {
    key: 'files',
    title: 'File Browser',
    description: 'Browse, upload and share the files stored on this appliance from any browser.',
    services: [SERVICE_NAMES.FILEBROWSER],
    required: false,
    defaultOn: false,
  },
  {
    key: 'pdf',
    title: 'PDF Tools',
    description: 'Merge, split, convert, compress and sign PDF files (Stirling PDF).',
    services: [SERVICE_NAMES.STIRLING_PDF],
    required: false,
    defaultOn: false,
  },
]

export const SETUP_APP_KEYS = SETUP_APPS.map((a) => a.key)

export type SetupPlan = {
  version: 1
  /** Apps to install, in SETUP_APPS order. Always includes 'ai'. */
  apps: SetupAppKey[]
  /** The AI runs on another machine: only the local search index is installed. */
  remoteAi: boolean
  /** Models to download once the AI engine answers. */
  models: string[]
  /** Offline library content to start downloading once the library app is ready. */
  library: { wikipedia: string | null; tiers: Array<{ category: string; tier: string }> }
  /**
   * What the progress page has already started ('svc:<name>', 'model:<name>', 'library').
   * Stored so a reload neither repeats a step nor mistakes an old failure for a new one.
   */
  started: string[]
  /**
   * Knowledge-base sources (full storage paths) of the documents uploaded during setup.
   * They are uploaded before the AI engine exists, so reading them is skipped at
   * first and queued again once the AI Assistant is ready.
   */
  documents: string[]
  /** Documents that could not be uploaded during setup, to report on the progress page. */
  uploadFailures: string[]
  /** Why starting a step failed, by step key ('svc:…', 'model:…', 'doc:…', 'library'). */
  errors: Record<string, string>
  createdAt: string
  /** Set by the runner once every step is ready or failed; cleared by a retry. */
  finishedAt: string | null
}

export type ServiceInstallState = {
  installed: boolean
  status: 'idle' | 'installing' | 'error'
  /** The last install failure, in plain words. */
  error?: string
}

export type ModelJobState = 'none' | 'waiting' | 'active' | 'delayed' | 'failed' | 'completed'

export type SetupStatus = {
  services: Record<string, ServiceInstallState>
  /** The local AI engine answers requests (or a remote AI server is configured). */
  aiReady: boolean
  models: Record<string, { installed: boolean; job: ModelJobState; error?: string }>
  /** Reading state of each setup document (KbIngestState); missing means not tracked yet. */
  documents: Record<string, { state: string; error?: string }>
}

export type ItemState = 'waiting' | 'installing' | 'ready' | 'failed'

export type AppRow = {
  key: SetupAppKey
  state: ItemState
  /** Containers this app needs in this plan, with each one's state. */
  services: Array<{ name: string; state: ItemState }>
  /** The AI engine is installed but does not answer yet. */
  starting: boolean
}

export type ModelRow = { model: string; state: ItemState; error?: string; retrying?: boolean }

export type LibraryRow = { state: ItemState }

export type DocumentsRow = {
  state: ItemState
  total: number
  ready: number
  /** Sources whose reading failed after this plan queued them again. */
  failed: string[]
  error?: string
}

export const svcKey = (name: string) => `svc:${name}`
export const modelKey = (name: string) => `model:${name}`
export const LIBRARY_KEY = 'library'
export const docKey = (source: string) => `doc:${source}`

export function servicesFor(app: SetupAppKey, remoteAi: boolean): string[] {
  const def = SETUP_APPS.find((a) => a.key === app)
  if (!def) return []
  // With a remote AI server the engine runs elsewhere, but documents are still
  // indexed locally, so the search index is still needed.
  if (app === 'ai' && remoteAi) return def.services.filter((s) => s !== SERVICE_NAMES.OLLAMA)
  return def.services
}

export function planHasLibraryContent(plan: SetupPlan): boolean {
  return Boolean(plan.library.wikipedia) || plan.library.tiers.length > 0
}

function serviceState(name: string, plan: SetupPlan, status: SetupStatus): ItemState {
  const s = status.services[name]
  if (s?.installed) return 'ready'
  if (s?.status === 'installing') return 'installing'
  // Only a failure of an install this plan started counts. An 'error' left over
  // from an earlier attempt just means "not installed yet".
  if (plan.started.includes(svcKey(name))) return 'failed'
  return 'waiting'
}

export function appRows(plan: SetupPlan, status: SetupStatus): AppRow[] {
  return SETUP_APPS.filter((a) => plan.apps.includes(a.key)).map((app) => {
    const services = servicesFor(app.key, plan.remoteAi).map((name) => ({
      name,
      state: serviceState(name, plan, status),
    }))
    const states = services.map((s) => s.state)
    const starting =
      app.key === 'ai' && !plan.remoteAi && states.every((s) => s === 'ready') && !status.aiReady
    let state: ItemState
    if (states.includes('failed')) state = 'failed'
    else if (states.every((s) => s === 'ready')) state = starting ? 'installing' : 'ready'
    else if (states.some((s) => s !== 'waiting')) state = 'installing'
    else state = 'waiting'
    return { key: app.key, state, services, starting }
  })
}

export function modelRows(plan: SetupPlan, status: SetupStatus): ModelRow[] {
  const ai = appRows(plan, status).find((r) => r.key === 'ai')
  return plan.models.map((model) => {
    const m = status.models[model]
    if (m?.installed) return { model, state: 'ready' }
    if (ai?.state === 'failed') return { model, state: 'failed', error: 'The AI engine did not install.' }
    if (!status.aiReady || !plan.started.includes(modelKey(model))) return { model, state: 'waiting' }
    switch (m?.job) {
      case 'waiting':
      case 'active':
        return { model, state: 'installing' }
      // BullMQ waits before the next automatic attempt after a failed one.
      case 'delayed':
        return { model, state: 'installing', retrying: true, error: m.error }
      default:
        // failed, completed without the model showing up, or no job at all
        return { model, state: 'failed', error: m?.error }
    }
  })
}

export function libraryRow(plan: SetupPlan, status: SetupStatus): LibraryRow | null {
  if (!planHasLibraryContent(plan) || !plan.apps.includes('library')) return null
  if (plan.started.includes(LIBRARY_KEY)) return { state: 'ready' }
  if (plan.errors[LIBRARY_KEY]) return { state: 'failed' }
  const app = appRows(plan, status).find((r) => r.key === 'library')
  return { state: app?.state === 'failed' ? 'failed' : 'waiting' }
}

/**
 * The setup documents. Each one is read by the AI once it is ready: 'indexed' is
 * done; 'failed' before this plan re-queued it (the AI was not installed yet) is
 * still waiting; 'failed' after that is a real failure.
 */
export function documentsRow(plan: SetupPlan, status: SetupStatus): DocumentsRow | null {
  if (plan.documents.length === 0) return null
  const ai = appRows(plan, status).find((r) => r.key === 'ai')
  let ready = 0
  let waiting = 0
  const failed: string[] = []
  let error: string | undefined
  for (const source of plan.documents) {
    const doc = status.documents[source]
    if (doc?.state === 'indexed') ready++
    else if (doc?.state === 'failed' || doc?.state === 'stalled') {
      if (plan.started.includes(docKey(source))) {
        failed.push(source)
        error ??= doc.error
      } else waiting++
    }
  }
  const total = plan.documents.length
  let state: ItemState
  if (failed.length > 0) state = 'failed'
  else if (ready === total) state = 'ready'
  else if (ai?.state !== 'ready' || waiting > 0) state = 'waiting'
  else state = 'installing'
  if (ai?.state === 'failed') return { state: 'failed', total, ready, failed, error: 'The AI Assistant did not install.' }
  return { state, total, ready, failed, error }
}

export type NextAction =
  | { kind: 'install'; service: string }
  | { kind: 'models'; models: string[] }
  | { kind: 'library' }
  | { kind: 'documents'; sources: string[] }

/**
 * What to start now. Apps install strictly one at a time; a failed app does not
 * hold up the ones after it. Model downloads start only once the AI engine
 * answers; library downloads once the library app is installed.
 */
export function nextActions(plan: SetupPlan, status: SetupStatus): NextAction[] {
  const rows = appRows(plan, status)
  const actions: NextAction[] = []

  const busy = rows.some((r) => r.services.some((s) => s.state === 'installing'))
  if (!busy) {
    for (const row of rows) {
      if (row.state === 'failed') continue
      const next = row.services.find((s) => s.state === 'waiting')
      if (next) {
        actions.push({ kind: 'install', service: next.name })
        break
      }
    }
  }

  if (status.aiReady && !plan.remoteAi) {
    const models = plan.models.filter(
      (m) => !status.models[m]?.installed && !plan.started.includes(modelKey(m))
    )
    if (models.length > 0) actions.push({ kind: 'models', models })
  }

  if (rows.find((r) => r.key === 'ai')?.state === 'ready') {
    const sources = plan.documents.filter((source) => {
      const state = status.documents[source]?.state
      return (state === 'failed' || state === 'stalled') && !plan.started.includes(docKey(source))
    })
    if (sources.length > 0) actions.push({ kind: 'documents', sources })
  }

  const library = rows.find((r) => r.key === 'library')
  if (
    library?.state === 'ready' &&
    planHasLibraryContent(plan) &&
    !plan.started.includes(LIBRARY_KEY) &&
    !plan.errors[LIBRARY_KEY]
  ) {
    actions.push({ kind: 'library' })
  }

  return actions
}

/** Forget that a failed item was started, so the next pass starts it again. */
export function retryItem(
  plan: SetupPlan,
  row: {
    services?: Array<{ name: string; state: ItemState }>
    model?: string
    documents?: string[]
    library?: boolean
  }
): SetupPlan {
  const forget = new Set<string>()
  for (const s of row.services ?? []) if (s.state === 'failed') forget.add(svcKey(s.name))
  if (row.model) forget.add(modelKey(row.model))
  for (const source of row.documents ?? []) forget.add(docKey(source))
  if (row.library) forget.add(LIBRARY_KEY)
  const errors = Object.fromEntries(Object.entries(plan.errors).filter(([k]) => !forget.has(k)))
  return { ...plan, started: plan.started.filter((k) => !forget.has(k)), errors, finishedAt: null }
}

export type RetryTarget =
  | { kind: 'app'; app: SetupAppKey }
  | { kind: 'model'; model: string }
  | { kind: 'documents' }
  | { kind: 'library' }

/**
 * Apply a Retry from the progress page. A failed library row is retried by
 * retrying the library app when the app is what failed, otherwise by starting
 * the downloads again.
 */
export function applyRetry(plan: SetupPlan, status: SetupStatus, target: RetryTarget): SetupPlan {
  switch (target.kind) {
    case 'app':
      return retryItem(plan, { services: appRows(plan, status).find((r) => r.key === target.app)?.services })
    case 'model':
      return retryItem(plan, { model: target.model })
    case 'documents':
      return retryItem(plan, { documents: documentsRow(plan, status)?.failed ?? [] })
    case 'library': {
      const app = appRows(plan, status).find((r) => r.key === 'library')
      return app?.state === 'failed' ? retryItem(plan, { services: app.services }) : retryItem(plan, { library: true })
    }
  }
}

export function isSetupDone(plan: SetupPlan, status: SetupStatus): boolean {
  const states = [
    ...appRows(plan, status).map((r) => r.state),
    ...modelRows(plan, status).map((r) => r.state),
    ...[libraryRow(plan, status), documentsRow(plan, status)]
      .filter((r) => r !== null)
      .map((r) => r!.state),
  ]
  return states.every((s) => s === 'ready' || s === 'failed')
}

/** Parse a stored plan; anything malformed is treated as "no plan". */
export function parseSetupPlan(raw: string | null | undefined): SetupPlan | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (p?.version !== 1 || !Array.isArray(p.apps) || !Array.isArray(p.models)) return null
    return {
      version: 1,
      apps: p.apps.filter((a: unknown) => SETUP_APP_KEYS.includes(a as SetupAppKey)),
      remoteAi: Boolean(p.remoteAi),
      models: p.models.filter((m: unknown) => typeof m === 'string'),
      library: {
        wikipedia: typeof p.library?.wikipedia === 'string' ? p.library.wikipedia : null,
        tiers: Array.isArray(p.library?.tiers) ? p.library.tiers : [],
      },
      started: Array.isArray(p.started) ? p.started : [],
      documents: Array.isArray(p.documents) ? p.documents.filter((d: unknown) => typeof d === 'string') : [],
      uploadFailures: Array.isArray(p.uploadFailures) ? p.uploadFailures : [],
      errors: p.errors && typeof p.errors === 'object' && !Array.isArray(p.errors) ? p.errors : {},
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      finishedAt: typeof p.finishedAt === 'string' ? p.finishedAt : null,
    }
  } catch {
    return null
  }
}
