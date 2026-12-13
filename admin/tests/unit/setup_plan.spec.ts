import * as assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  LIBRARY_KEY,
  applyRetry,
  appRows,
  docKey,
  documentsRow,
  isSetupDone,
  libraryRow,
  modelKey,
  modelRows,
  nextActions,
  parseSetupPlan,
  retryItem,
  svcKey,
  type SetupPlan,
  type SetupStatus,
} from '../../app/utils/setup_plan.js'
import { SERVICE_NAMES } from '../../constants/service_names.js'

const { OLLAMA, QDRANT, KIWIX, FILEBROWSER, STIRLING_PDF } = SERVICE_NAMES

function plan(overrides: Partial<SetupPlan> = {}): SetupPlan {
  return {
    version: 1,
    apps: ['ai', 'library', 'files'],
    remoteAi: false,
    models: ['llama3.2:3b', 'qwen2.5:7b'],
    library: { wikipedia: null, tiers: [] },
    started: [],
    documents: [],
    uploadFailures: [],
    errors: {},
    createdAt: '2026-12-13T00:00:00.000Z',
    finishedAt: null,
    ...overrides,
  }
}

type Svc = SetupStatus['services'][string]
const idle: Svc = { installed: false, status: 'idle' }
const installing: Svc = { installed: false, status: 'installing' }
const failed: Svc = { installed: false, status: 'error' }
const ready: Svc = { installed: true, status: 'idle' }

function status(services: Partial<Record<string, Svc>> = {}, extra: Partial<SetupStatus> = {}): SetupStatus {
  return {
    services: {
      [QDRANT]: idle,
      [OLLAMA]: idle,
      [KIWIX]: idle,
      [FILEBROWSER]: idle,
      [STIRLING_PDF]: idle,
      ...(services as Record<string, Svc>),
    },
    aiReady: false,
    models: {},
    documents: {},
    ...extra,
  }
}

test('a fresh plan installs only the first service of the first app', () => {
  assert.deepEqual(nextActions(plan(), status()), [{ kind: 'install', service: QDRANT }])
})

test('nothing new starts while any install is running', () => {
  const p = plan({ started: [svcKey(QDRANT)] })
  assert.deepEqual(nextActions(p, status({ [QDRANT]: installing })), [])
})

test('the AI engine follows its search index, then the next app', () => {
  const p = plan({ started: [svcKey(QDRANT)] })
  assert.deepEqual(nextActions(p, status({ [QDRANT]: ready })), [{ kind: 'install', service: OLLAMA }])

  const p2 = plan({ started: [svcKey(QDRANT), svcKey(OLLAMA)] })
  const s2 = status({ [QDRANT]: ready, [OLLAMA]: ready })
  assert.deepEqual(nextActions(p2, s2), [{ kind: 'install', service: KIWIX }])
})

test('the AI row shows installing until the engine answers, then ready', () => {
  const p = plan({ started: [svcKey(QDRANT), svcKey(OLLAMA)] })
  const installedNotAnswering = status({ [QDRANT]: ready, [OLLAMA]: ready })
  const row = appRows(p, installedNotAnswering)[0]
  assert.equal(row.state, 'installing')
  assert.equal(row.starting, true)
  assert.equal(appRows(p, { ...installedNotAnswering, aiReady: true })[0].state, 'ready')
})

test('model downloads wait for the AI engine to answer, then all start at once', () => {
  const p = plan({ started: [svcKey(QDRANT), svcKey(OLLAMA)] })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready })
  assert.ok(!nextActions(p, s).some((a) => a.kind === 'models'))
  assert.deepEqual(modelRows(p, s).map((r) => r.state), ['waiting', 'waiting'])

  const answering = { ...s, aiReady: true }
  assert.deepEqual(
    nextActions(p, answering).find((a) => a.kind === 'models'),
    { kind: 'models', models: ['llama3.2:3b', 'qwen2.5:7b'] }
  )
})

test('a failed app is reported and does not block the apps after it', () => {
  const p = plan({ started: [svcKey(QDRANT), svcKey(OLLAMA), svcKey(KIWIX)] })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready, [KIWIX]: failed }, { aiReady: true })
  const rows = appRows(p, s)
  assert.equal(rows.find((r) => r.key === 'library')!.state, 'failed')
  assert.deepEqual(nextActions(p, s)[0], { kind: 'install', service: FILEBROWSER })
})

test('an error left over from an earlier attempt is not shown as a failure of this setup', () => {
  const s = status({ [QDRANT]: failed })
  assert.equal(appRows(plan(), s)[0].state, 'waiting')
  assert.deepEqual(nextActions(plan(), s)[0], { kind: 'install', service: QDRANT })
})

test('an install that ended without installing counts as failed', () => {
  const p = plan({ started: [svcKey(QDRANT)] })
  assert.equal(appRows(p, status())[0].state, 'failed')
})

test('retry forgets only the failed services, so the next pass installs them again', () => {
  const p = plan({ started: [svcKey(QDRANT), svcKey(OLLAMA), svcKey(KIWIX)] })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready, [KIWIX]: failed }, { aiReady: true })
  const row = appRows(p, s).find((r) => r.key === 'library')!
  const next = retryItem(p, row)
  assert.deepEqual(next.started, [svcKey(QDRANT), svcKey(OLLAMA)])
  assert.equal(appRows(next, s).find((r) => r.key === 'library')!.state, 'waiting')
})

test('a model whose AI engine failed is failed too; retrying the AI brings it back to waiting', () => {
  const p = plan({ started: [svcKey(QDRANT)] })
  const s = status({ [QDRANT]: failed })
  assert.deepEqual(modelRows(p, s).map((r) => r.state), ['failed', 'failed'])
  const next = retryItem(p, appRows(p, s)[0])
  assert.deepEqual(modelRows(next, s).map((r) => r.state), ['waiting', 'waiting'])
})

test('model rows follow the download job', () => {
  const started = [svcKey(QDRANT), svcKey(OLLAMA), modelKey('llama3.2:3b'), modelKey('qwen2.5:7b')]
  const p = plan({ started })
  const s = status(
    { [QDRANT]: ready, [OLLAMA]: ready },
    {
      aiReady: true,
      models: {
        'llama3.2:3b': { installed: true, job: 'completed' },
        'qwen2.5:7b': { installed: false, job: 'failed', error: 'manifest not found' },
      },
    }
  )
  assert.deepEqual(modelRows(p, s), [
    { model: 'llama3.2:3b', state: 'ready' },
    { model: 'qwen2.5:7b', state: 'failed', error: 'manifest not found' },
  ])
  // A delayed job is BullMQ waiting before an automatic retry: still in progress.
  const delayed = { ...s, models: { ...s.models, 'qwen2.5:7b': { installed: false, job: 'delayed' as const, error: 'timeout' } } }
  assert.equal(modelRows(p, delayed)[1].state, 'installing')
  assert.equal(modelRows(p, delayed)[1].retrying, true)
})

test('with a remote AI server only the search index is installed and nothing is downloaded', () => {
  const p = plan({ remoteAi: true, apps: ['ai'], models: [] })
  assert.deepEqual(appRows(p, status())[0].services.map((s) => s.name), [QDRANT])
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready }, { aiReady: true })
  assert.equal(appRows(p, s)[0].state, 'ready')
  assert.deepEqual(nextActions(p, s), [])
  assert.equal(isSetupDone(p, s), true)
})

test('library downloads start once the library app is installed', () => {
  const p = plan({
    apps: ['ai', 'library'],
    models: [],
    library: { wikipedia: 'top-mini', tiers: [] },
    started: [svcKey(QDRANT), svcKey(OLLAMA), svcKey(KIWIX)],
  })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready, [KIWIX]: installing }, { aiReady: true })
  assert.equal(libraryRow(p, s)!.state, 'waiting')
  assert.deepEqual(nextActions(p, s), [])

  const s2 = status({ [QDRANT]: ready, [OLLAMA]: ready, [KIWIX]: ready }, { aiReady: true })
  assert.deepEqual(nextActions(p, s2), [{ kind: 'library' }])
  const p2 = { ...p, started: [...p.started, LIBRARY_KEY] }
  assert.equal(libraryRow(p2, s2)!.state, 'ready')
  assert.equal(isSetupDone(p2, s2), true)
})

test('setup is done only when every row is ready or failed', () => {
  const p = plan({ apps: ['ai'], models: ['llama3.2:3b'], started: [svcKey(QDRANT), svcKey(OLLAMA)] })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready }, { aiReady: true })
  assert.equal(isSetupDone(p, s), false)
  const p2 = { ...p, started: [...p.started, modelKey('llama3.2:3b')] }
  const s2 = { ...s, models: { 'llama3.2:3b': { installed: true, job: 'completed' as const } } }
  assert.equal(isSetupDone(p2, s2), true)
})

test('parseSetupPlan rejects malformed input and drops unknown apps', () => {
  assert.equal(parseSetupPlan(null), null)
  assert.equal(parseSetupPlan('not json'), null)
  assert.equal(parseSetupPlan(JSON.stringify({ version: 2, apps: [], models: [] })), null)
  const parsed = parseSetupPlan(JSON.stringify({ ...plan(), apps: ['ai', 'maps'] }))
  assert.deepEqual(parsed!.apps, ['ai'])
})

test('documents uploaded before the AI existed are queued again once the AI Assistant is ready', () => {
  const doc = '/app/storage/kb_uploads/policy.txt-abc.txt'
  const p = plan({ apps: ['ai'], models: [], documents: [doc], started: [svcKey(QDRANT), svcKey(OLLAMA)] })
  const skipped = { [doc]: { state: 'failed', error: 'Ollama service is not installed.' } }

  // AI not answering yet: the old failure is just "waiting", and nothing is queued.
  const notYet = status({ [QDRANT]: ready, [OLLAMA]: ready }, { documents: skipped })
  assert.equal(documentsRow(p, notYet)!.state, 'waiting')
  assert.ok(!nextActions(p, notYet).some((a) => a.kind === 'documents'))

  const aiUp = { ...notYet, aiReady: true }
  assert.deepEqual(nextActions(p, aiUp), [{ kind: 'documents', sources: [doc] }])

  // Queued again: reading, then ready.
  const p2 = { ...p, started: [...p.started, docKey(doc)] }
  assert.equal(documentsRow(p2, { ...aiUp, documents: { [doc]: { state: 'pending_decision' } } })!.state, 'installing')
  const done = { ...aiUp, documents: { [doc]: { state: 'indexed' } } }
  assert.equal(documentsRow(p2, done)!.state, 'ready')
  assert.equal(isSetupDone(p2, done), true)

  // Failing after being queued again is a real failure, with Retry.
  const row = documentsRow(p2, { ...aiUp, documents: { [doc]: { state: 'failed', error: 'Unsupported file' } } })!
  assert.equal(row.state, 'failed')
  assert.equal(row.error, 'Unsupported file')
  assert.deepEqual(retryItem(p2, { documents: row.failed }).started, p.started)
})

test('documents already read (AI installed before setup) need nothing more', () => {
  const doc = '/app/storage/kb_uploads/a.pdf'
  const p = plan({ apps: ['ai'], models: [], documents: [doc] })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready }, { aiReady: true, documents: { [doc]: { state: 'indexed' } } })
  assert.equal(documentsRow(p, s)!.state, 'ready')
  assert.deepEqual(nextActions(p, s), [])
})

test('applyRetry clears the error and the finished mark so the runner picks the step up again', () => {
  const p = plan({
    apps: ['ai', 'library'],
    started: [svcKey(QDRANT), svcKey(OLLAMA), svcKey(KIWIX)],
    errors: { [svcKey(KIWIX)]: 'name taken' },
    finishedAt: '2026-12-13T01:00:00.000Z',
  })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready, [KIWIX]: failed }, { aiReady: true })
  const next = applyRetry(p, s, { kind: 'app', app: 'library' })
  assert.deepEqual(next.started, [svcKey(QDRANT), svcKey(OLLAMA)])
  assert.deepEqual(next.errors, {})
  assert.equal(next.finishedAt, null)
  assert.deepEqual(nextActions(next, s)[0], { kind: 'install', service: KIWIX })
})

test('a library download that could not start is failed, not retried in a loop, until Retry', () => {
  const p = plan({
    apps: ['ai', 'library'],
    models: [],
    library: { wikipedia: 'top-mini', tiers: [] },
    started: [svcKey(QDRANT), svcKey(OLLAMA), svcKey(KIWIX)],
    errors: { [LIBRARY_KEY]: 'catalog unreachable' },
  })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready, [KIWIX]: ready }, { aiReady: true })
  assert.equal(libraryRow(p, s)!.state, 'failed')
  assert.deepEqual(nextActions(p, s), [])
  const next = applyRetry(p, s, { kind: 'library' })
  assert.deepEqual(nextActions(next, s), [{ kind: 'library' }])
})

test('retrying the library row retries the library app when that is what failed', () => {
  const p = plan({
    apps: ['ai', 'library'],
    models: [],
    library: { wikipedia: 'top-mini', tiers: [] },
    started: [svcKey(QDRANT), svcKey(OLLAMA), svcKey(KIWIX)],
  })
  const s = status({ [QDRANT]: ready, [OLLAMA]: ready, [KIWIX]: failed }, { aiReady: true })
  assert.equal(libraryRow(p, s)!.state, 'failed')
  assert.ok(!applyRetry(p, s, { kind: 'library' }).started.includes(svcKey(KIWIX)))
})
