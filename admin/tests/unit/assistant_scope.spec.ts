/**
 * Assistants: search scope, pinned-text budget and export-file parsing.
 *
 * The scope tests run every filter through a small re-implementation of
 * Qdrant's filter rules (match value / match any, must / should / must_not,
 * nested filters) over a sample knowledge base. That proves what each filter
 * actually lets through, rather than only what it looks like. The last group
 * runs the real RagService.searchSimilarDocuments against a fake Qdrant that
 * applies the same rules, so the plumbing from scope to search is covered too.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  INACTIVE_CONDITION,
  assessPinnedBudget,
  buildAssistantSystemBlocks,
  buildSearchFilter,
  capacityFor,
  describeScope,
  displayFileName,
  isWithinScope,
  scopeFromAssistant,
  type QdrantFilter,
} from '../../app/utils/assistant_scope.js'
import type { RetrievalScope } from '../../types/assistant.js'

// ---------------------------------------------------------------------------
// A tiny Qdrant filter evaluator and a sample knowledge base

type Payload = Record<string, unknown>
type Point = { id: string; payload: Payload }

function matchCondition(cond: Record<string, any>, payload: Payload): boolean {
  if ('must' in cond || 'should' in cond || 'must_not' in cond) return matchFilter(cond, payload)
  const value = payload[cond.key]
  if (value === undefined) return false
  if ('value' in cond.match) return value === cond.match.value
  if ('any' in cond.match) return (cond.match.any as unknown[]).includes(value)
  throw new Error(`unsupported condition ${JSON.stringify(cond)}`)
}

function matchFilter(filter: Record<string, any>, payload: Payload): boolean {
  const must: any[] = filter.must ?? []
  const mustNot: any[] = filter.must_not ?? []
  const should: any[] = filter.should ?? []
  if (!must.every((c) => matchCondition(c, payload))) return false
  if (mustNot.some((c) => matchCondition(c, payload))) return false
  if (should.length > 0 && !should.some((c) => matchCondition(c, payload))) return false
  return true
}

const point = (source: string, collection: string | null, extra: Payload = {}): Point => ({
  id: `${source}#${Math.random().toString(36).slice(2, 8)}`,
  payload: { source, text: `passage from ${source}`, ...(collection ? { collection } : {}), ...extra },
})

const HANDBOOK = '/kb/handbook.pdf-aaaaaaaaaaaa.pdf'
const LEAVE = '/kb/leave-policy.txt-bbbbbbbbbbbb.txt'
const PRICES = '/kb/price-list.xlsx.txt-cccccccccccc.txt'
const CONTRACT = '/kb/contract.docx-dddddddddddd.docx'
const OLD_MEMO = '/kb/old-memo.txt-eeeeeeeeeeee.txt'
const STYLE = '/kb/style-guide.md-ffffffffffff.md'

function sampleKb(): Point[] {
  return [
    point(HANDBOOK, 'hr', { active: true }),
    point(HANDBOOK, 'hr', { active: true }),
    point(LEAVE, 'hr', { active: true }),
    point(PRICES, 'sales', { active: true }),
    point(CONTRACT, null), // uncategorized, `active` not yet backfilled
    point(OLD_MEMO, 'hr', { active: false }), // switched off
    point(STYLE, 'marketing', { active: true }),
  ]
}

function sourcesFound(filter: QdrantFilter | null, kb = sampleKb()): string[] {
  if (filter === null) return []
  return [...new Set(kb.filter((p) => matchFilter(filter, p.payload)).map((p) => p.payload.source as string))].sort()
}

// ---------------------------------------------------------------------------

describe('buildSearchFilter', () => {
  test('"All documents" searches everything except switched-off files', () => {
    const f = buildSearchFilter({ scope: { mode: 'all' } })
    assert.deepEqual(f, { must_not: [INACTIVE_CONDITION] })
    assert.deepEqual(sourcesFound(f), [CONTRACT, HANDBOOK, LEAVE, PRICES, STYLE].sort())
  })

  test('a normal chat with no assistant behaves exactly as before', () => {
    assert.deepEqual(buildSearchFilter({}), { must_not: [INACTIVE_CONDITION] })
    assert.deepEqual(buildSearchFilter({ collection: 'hr' }), {
      must: [{ key: 'collection', match: { value: 'hr' } }],
      must_not: [INACTIVE_CONDITION],
    })
  })

  test('"None" searches nothing at all', () => {
    assert.equal(buildSearchFilter({ scope: { mode: 'none' } }), null)
  })

  test('a scope with nothing left in it searches nothing (fails closed, never open)', () => {
    assert.equal(buildSearchFilter({ scope: { mode: 'scoped', collections: [], sources: [] } }), null)
    assert.equal(buildSearchFilter({ scope: { mode: 'scoped', collections: ['  '], sources: [''] } }), null)
  })

  test('scoped to one file: nothing from any other file can be retrieved', () => {
    const f = buildSearchFilter({ scope: { mode: 'scoped', collections: [], sources: [LEAVE] } })
    assert.deepEqual(sourcesFound(f), [LEAVE])
  })

  test('scoped to a collection plus a file: only those', () => {
    const f = buildSearchFilter({ scope: { mode: 'scoped', collections: ['sales'], sources: [CONTRACT] } })
    assert.deepEqual(sourcesFound(f), [CONTRACT, PRICES].sort())
  })

  test('the chat page cannot widen or redirect a scoped search with "Search in"', () => {
    const scope: RetrievalScope = { mode: 'scoped', collections: [], sources: [LEAVE] }
    const f = buildSearchFilter({ scope, collection: 'sales' })
    assert.deepEqual(sourcesFound(f), [LEAVE])
  })

  test('collection scopes are live: a file added to the collection later is included', () => {
    const f = buildSearchFilter({ scope: { mode: 'scoped', collections: ['hr'], sources: [] } })
    const before = sourcesFound(f)
    assert.deepEqual(before, [HANDBOOK, LEAVE].sort())

    const NEW_FILE = '/kb/expenses-policy.pdf-111111111111.pdf'
    const later = [...sampleKb(), point(NEW_FILE, 'hr', { active: true })]
    assert.deepEqual(sourcesFound(f, later), [HANDBOOK, LEAVE, NEW_FILE].sort())
  })

  test('inactive files are always excluded, in every mode', () => {
    const scopes: RetrievalScope[] = [
      { mode: 'all' },
      { mode: 'scoped', collections: ['hr'], sources: [] },
      { mode: 'scoped', collections: [], sources: [OLD_MEMO] },
      { mode: 'scoped', collections: ['hr'], sources: [OLD_MEMO] },
    ]
    for (const scope of scopes) {
      const f = buildSearchFilter({ scope })
      assert.ok(!sourcesFound(f).includes(OLD_MEMO), `found a switched-off file with ${JSON.stringify(scope)}`)
    }
    // A file switched off after the assistant was set up drops out too.
    const kb = sampleKb().map((p) =>
      p.payload.source === LEAVE ? { ...p, payload: { ...p.payload, active: false } } : p
    )
    const f = buildSearchFilter({ scope: { mode: 'scoped', collections: ['hr'], sources: [LEAVE] } })
    assert.deepEqual(sourcesFound(f, kb), [HANDBOOK])
  })

  test("pinned documents' own passages are excluded from the search", () => {
    const f = buildSearchFilter({
      scope: { mode: 'scoped', collections: ['hr', 'marketing'], sources: [] },
      excludeSources: [STYLE],
    })
    assert.deepEqual(sourcesFound(f), [HANDBOOK, LEAVE].sort())
    const all = buildSearchFilter({ scope: { mode: 'all' }, excludeSources: [STYLE, HANDBOOK] })
    assert.deepEqual(sourcesFound(all), [CONTRACT, LEAVE, PRICES].sort())
  })
})

describe('isWithinScope (the check after the search)', () => {
  const scope: RetrievalScope = { mode: 'scoped', collections: ['hr'], sources: [CONTRACT] }
  test('keeps only in-scope, active, unpinned passages', () => {
    assert.equal(isWithinScope({ source: LEAVE, collection: 'hr' }, scope), true)
    assert.equal(isWithinScope({ source: CONTRACT }, scope), true)
    assert.equal(isWithinScope({ source: PRICES, collection: 'sales' }, scope), false)
    assert.equal(isWithinScope({ source: LEAVE, collection: 'hr', active: false }, scope), false)
    assert.equal(isWithinScope({ source: LEAVE, collection: 'hr' }, scope, [LEAVE]), false)
    assert.equal(isWithinScope({ source: LEAVE }, { mode: 'none' }), false)
    assert.equal(isWithinScope(undefined, scope), false)
  })
})

describe('scopeFromAssistant and wording', () => {
  test('maps the saved fields and tidies them', () => {
    assert.deepEqual(scopeFromAssistant({ search_mode: 'all', scope_collections: ['x'], scope_sources: [] }), { mode: 'all' })
    assert.deepEqual(scopeFromAssistant({ search_mode: 'none', scope_collections: [], scope_sources: [] }), { mode: 'none' })
    assert.deepEqual(
      scopeFromAssistant({ search_mode: 'scoped', scope_collections: ['hr', 'hr', ' '], scope_sources: [LEAVE] }),
      { mode: 'scoped', collections: ['hr'], sources: [LEAVE] }
    )
  })

  test('describes what is searched in plain words', () => {
    assert.equal(describeScope({ mode: 'all' }, displayFileName), 'All documents')
    assert.match(describeScope({ mode: 'none' }, displayFileName), /^Nothing/)
    assert.equal(
      describeScope({ mode: 'scoped', collections: ['hr'], sources: [LEAVE] }, displayFileName, () => 3),
      'hr (3 files), leave-policy.txt'
    )
  })

  test('displayFileName strips the upload suffix', () => {
    assert.equal(displayFileName('/x/policy.txt-5e94a5553431.txt'), 'policy.txt')
    assert.equal(displayFileName('docs/about.md'), 'about.md')
  })
})

describe('pinned-text budget', () => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i % 50}`).join(' ')
  const budget = (pinWords: number, contextWindow = 8192) =>
    assessPinnedBudget({
      model: 'test-model',
      contextWindow,
      baseSystemTexts: ['Be helpful.'],
      instructions: 'Answer briefly.',
      pins: pinWords > 0 ? [{ source: STYLE, fileName: 'style-guide.md', content: words(pinWords) }] : [],
    })

  test('capacity holds back the same answer reserve as the prompt planner', () => {
    assert.equal(capacityFor(8192), 8192 - 2048)
    assert.equal(capacityFor(131072), 131072 - 8192)
  })

  test('small pins are fine, large ones warn, oversized ones are refused', () => {
    assert.equal(budget(0).level, 'ok')
    assert.equal(budget(300).level, 'ok')
    assert.equal(budget(3500).level, 'warn')
    assert.equal(budget(6000).level, 'over')
  })

  test('the same pins can fit one model and not a smaller one', () => {
    assert.equal(budget(3000, 32768).level, 'ok')
    assert.equal(budget(3000, 4096).level, 'over')
    assert.match(budget(3000, 4096).message, /Too large for test-model/)
  })

  test('room left goes down as pins are added', () => {
    const a = budget(200)
    const b = budget(2000)
    assert.ok(b.roomLeftFraction < a.roomLeftFraction)
    assert.equal(b.perPin.length, 1)
    assert.ok(b.pinnedTokens > a.pinnedTokens)
  })

  test('system blocks: instructions first, then the pinned documents in full', () => {
    const blocks = buildAssistantSystemBlocks('Use bullet points.', [
      { fileName: 'style-guide.md', content: 'Always write "Ltd."' },
    ])
    assert.equal(blocks.length, 2)
    assert.match(blocks[0].content, /Use bullet points\./)
    assert.match(blocks[1].content, /=== Pinned document: style-guide\.md ===\nAlways write "Ltd\."/)
    assert.deepEqual(buildAssistantSystemBlocks('  ', []), [])
  })
})

// ---------------------------------------------------------------------------
// The real search function, against a fake Qdrant

describe('RagService.searchSimilarDocuments with an assistant scope', async () => {
  const { RagService } = await import('../../app/services/rag_service.js')

  function makeService(kb: Point[]) {
    const searches: any[] = []
    const fakeQdrant = new Proxy(
      {
        getCollections: async () => ({ collections: [{ name: RagService.CONTENT_COLLECTION_NAME }] }),
        getCollection: async () => ({ points_count: kb.length }),
        search: async (_name: string, req: any) => {
          searches.push(req)
          return kb
            .filter((p) => matchFilter(req.filter ?? {}, p.payload))
            .slice(0, req.limit)
            .map((p, i) => ({ id: p.id, score: 0.9 - i * 0.01, payload: p.payload }))
        },
        scroll: async () => ({ points: [], next_page_offset: null }),
        count: async () => ({ count: 0 }),
      } as Record<string, any>,
      { get: (t, k: string) => t[k] ?? (async () => ({})) }
    )
    const ollama = {
      getModels: async () => [{ name: 'nomic-embed-text:v1.5' }],
      embed: async () => ({ embeddings: [[0.1, 0.2, 0.3]] }),
    }
    const svc = new RagService({} as any, ollama as any) as any
    svc.qdrant = fakeQdrant
    svc.qdrantInitPromise = Promise.resolve()
    return { svc, searches }
  }

  const search = (svc: any, scopeOpts?: { scope?: RetrievalScope; excludeSources?: string[] }, collection?: string) =>
    svc.searchSimilarDocuments('how many days of leave', 10, 0.1, collection, undefined, 0, undefined, scopeOpts)

  const sourcesOf = (results: Array<{ metadata?: Record<string, any> }>) =>
    [...new Set(results.map((r) => r.metadata?.source))].sort()

  test('an assistant scoped to one file never gets a passage from another file', async () => {
    const { svc, searches } = makeService(sampleKb())
    const results = await search(svc, { scope: { mode: 'scoped', collections: [], sources: [LEAVE] } }, 'sales')
    assert.ok(results.length > 0)
    assert.deepEqual(sourcesOf(results), [LEAVE])
    // The limit is applied inside the search engine, not only afterwards.
    assert.deepEqual(searches[0].filter.must, [{ should: [{ key: 'source', match: { any: [LEAVE] } }] }])
  })

  test('even if the search engine ignored the filter, out-of-scope passages are dropped', async () => {
    const { svc } = makeService(sampleKb())
    svc.qdrant.search = async () =>
      sampleKb().map((p, i) => ({ id: p.id, score: 0.9 - i * 0.01, payload: p.payload }))
    const results = await search(svc, { scope: { mode: 'scoped', collections: ['sales'], sources: [] } })
    assert.deepEqual(sourcesOf(results), [PRICES])
  })

  test('"None" and an emptied scope do not search at all', async () => {
    const scopes: RetrievalScope[] = [{ mode: 'none' }, { mode: 'scoped', collections: [], sources: [] }]
    for (const scope of scopes) {
      const { svc, searches } = makeService(sampleKb())
      assert.deepEqual(await search(svc, { scope }), [])
      assert.equal(searches.length, 0)
    }
  })

  test('a collection scope picks up files added later, and skips switched-off ones', async () => {
    const NEW_FILE = '/kb/expenses-policy.pdf-111111111111.pdf'
    const kb = [...sampleKb(), point(NEW_FILE, 'hr', { active: true })]
    const { svc } = makeService(kb)
    const results = await search(svc, { scope: { mode: 'scoped', collections: ['hr'], sources: [] } })
    assert.deepEqual(sourcesOf(results), [HANDBOOK, LEAVE, NEW_FILE].sort())
  })

  test('pinned documents are excluded from the results', async () => {
    const { svc } = makeService(sampleKb())
    const results = await search(svc, { scope: { mode: 'all' }, excludeSources: [HANDBOOK] })
    assert.ok(!sourcesOf(results).includes(HANDBOOK))
    assert.ok(sourcesOf(results).includes(LEAVE))
  })

  test('a normal chat (no assistant) still searches everything that is switched on', async () => {
    const { svc } = makeService(sampleKb())
    const results = await search(svc)
    assert.deepEqual(sourcesOf(results), [CONTRACT, HANDBOOK, LEAVE, PRICES, STYLE].sort())
  })
})
