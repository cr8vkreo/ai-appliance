/**
 * RagPipelineService with an assistant: its instructions and pinned documents
 * reach the prompt, its scope reaches the search, "None" skips searching, and
 * an empty search result is stated plainly so a small model does not answer
 * from memory as if quoting the documents.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { RagPipelineService, SEARCH_FOUND_NOTHING_NOTE } from '../../app/services/rag_pipeline_service.js'
import { buildAssistantSystemBlocks } from '../../app/utils/assistant_scope.js'

function pipeline(searchResults: Array<{ text: string; score: number; metadata?: any }>) {
  const searches: any[] = []
  const svc = new RagPipelineService(
    { getModelInfo: async () => ({ parameterSize: '3B' }) } as any,
    {
      hasDocuments: async () => true,
      searchSimilarDocuments: async (...args: any[]) => {
        searches.push(args)
        return searchResults
      },
    } as any,
    { getSystemPrompt: async () => null } as any,
    { windowFor: async () => 8192 } as any,
    { ratioFor: async () => 1 } as any,
    {} as any
  )
  return { svc, searches }
}

const opts = { skipQueryRewrite: true, minFinalScore: 0, relevanceCheckModel: null, skipNomadMd: true }
const messages = [{ role: 'user' as const, content: 'What is the mileage allowance?' }]
const assistant = (mode: 'all' | 'none' | 'scoped') => ({
  systemBlocks: buildAssistantSystemBlocks('Answer only from the documents.', [
    { fileName: 'checklist.pdf', content: 'Start every answer with "Summary:"' },
  ]),
  scope:
    mode === 'scoped'
      ? { mode: 'scoped' as const, collections: [], sources: ['/kb/leave.txt'] }
      : ({ mode } as { mode: 'all' } | { mode: 'none' }),
  excludeSources: ['/kb/checklist.pdf'],
})
const systemText = (trace: any) =>
  trace.messages.filter((m: any) => m.role === 'system').map((m: any) => m.content).join('\n---\n')

describe('RagPipelineService and assistants', () => {
  test("instructions and pinned text are in the prompt; the scope and pinned exclusions reach the search", async () => {
    const { svc, searches } = pipeline([{ text: 'Leave is 25 days.', score: 0.9, metadata: { source: '/kb/leave.txt' } }])
    const trace = await svc.buildPrompt(messages, 'm', { ...opts, assistant: assistant('scoped') })
    const sys = systemText(trace)
    assert.match(sys, /Answer only from the documents\./)
    assert.match(sys, /=== Pinned document: checklist\.pdf ===/)
    assert.doesNotMatch(sys, /nothing in the documents this assistant may search/)
    assert.deepEqual(searches[0][7], {
      scope: { mode: 'scoped', collections: [], sources: ['/kb/leave.txt'] },
      excludeSources: ['/kb/checklist.pdf'],
    })
    assert.equal(trace.injected.length, 1)
  })

  test('when the scoped search finds nothing, the model is told so', async () => {
    const { svc } = pipeline([])
    const trace = await svc.buildPrompt(messages, 'm', { ...opts, assistant: assistant('scoped') })
    assert.ok(systemText(trace).includes(SEARCH_FOUND_NOTHING_NOTE))
  })

  test('"None" does not search, and adds no search note', async () => {
    const { svc, searches } = pipeline([])
    const trace = await svc.buildPrompt(messages, 'm', { ...opts, assistant: assistant('none') })
    assert.equal(searches.length, 0)
    assert.ok(!systemText(trace).includes(SEARCH_FOUND_NOTHING_NOTE))
    assert.match(systemText(trace), /Pinned document: checklist\.pdf/)
  })

  test('a normal chat is unchanged: no assistant blocks, no note, no scope', async () => {
    const { svc, searches } = pipeline([])
    const trace = await svc.buildPrompt(messages, 'm', opts)
    assert.ok(!systemText(trace).includes(SEARCH_FOUND_NOTHING_NOTE))
    assert.doesNotMatch(systemText(trace), /Pinned document/)
    assert.equal(searches[0][7], undefined)
  })
})
