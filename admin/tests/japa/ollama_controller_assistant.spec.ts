/**
 * The chat endpoint and assistants: the scope, instructions and model come
 * from the assistant saved on the chat session, never from the request body.
 *
 * Japa (not node:test) because OllamaController needs a booted app.
 */
import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import OllamaController from '../../app/controllers/ollama_controller.js'

function harness(assistantContext: any) {
  const calls: { buildPrompt?: any; chatModel?: string; chatCalled: boolean } = { chatCalled: false }
  const body = {
    model: 'page-model',
    messages: [{ role: 'user', content: 'How many days of leave?' }],
    stream: false,
    sessionId: 7,
  }
  const request = {
    files: () => [],
    // The page asks to search the "sales" collection.
    input: (name: string, fallback?: unknown) => (name === 'collection' ? 'sales' : fallback),
    validateUsing: async (validator: any) => validator.validate(body),
  }
  let statusCode = 200
  let sent: any
  const response = {
    response: { setHeader() {}, flushHeaders() {}, write() {}, end() {}, on() {} },
    status: (code: number) => {
      statusCode = code
      return response
    },
    send: (b: unknown) => {
      sent = b
      return b
    },
  }
  const ollamaService = {
    getModelCapabilities: async () => ({ thinking: false, vision: 'unsupported' as const }),
    getModelInfo: async () => ({ hasThinking: false }),
    chat: async (req: any) => {
      calls.chatCalled = true
      calls.chatModel = req.model
      return { message: { content: 'Twenty-five days.' } }
    },
  }
  const controller = new OllamaController(
    { addMessage: async () => undefined, getMessageCount: async () => 4 } as any,
    {} as any,
    ollamaService as any,
    {
      buildPrompt: async (messages: unknown, _model: string, opts: any) => {
        calls.buildPrompt = opts
        return { messages, numCtx: undefined, numPredict: undefined, retrieved: [], injected: [] }
      },
    } as any,
    {} as any,
    { record: async () => undefined } as any,
    {
      resolveChatContext: async (sessionId: number, model: string) => {
        assert.equal(sessionId, 7)
        assert.equal(model, 'page-model')
        return assistantContext
      },
    } as any
  )
  return {
    run: async () => {
      const result = await controller.chat({ request, response } as any)
      return { result, statusCode, sent, calls }
    },
  }
}

test("an assistant chat uses the assistant's saved scope and ignores the page's collection", async () => {
  const pipeline = {
    systemBlocks: [{ role: 'system', content: 'Instructions for this assistant: be brief.' }],
    scope: { mode: 'scoped', collections: [], sources: ['/kb/leave.txt'] },
    excludeSources: [],
  }
  const { calls } = await harness({ assistantId: 3, model: 'assistant-model', refusal: null, pipeline }).run()
  assert.equal(calls.buildPrompt.collection, undefined, 'the page collection must not reach retrieval')
  assert.deepEqual(calls.buildPrompt.assistant, pipeline)
  assert.equal(calls.chatModel, 'assistant-model')
})

test('when pinned documents no longer fit, nothing is sent and the reason is returned', async () => {
  const { statusCode, sent, calls } = await harness({
    assistantId: 3,
    model: 'tiny-model',
    refusal: 'Policy Helper: Too large for tiny-model. Nothing was sent, so no text was cut off.',
    pipeline: { systemBlocks: [], scope: { mode: 'all' }, excludeSources: [] },
  }).run()
  assert.equal(statusCode, 422)
  assert.match(sent.message, /Too large for tiny-model/)
  assert.equal(calls.chatCalled, false)
  assert.equal(calls.buildPrompt, undefined)
})

test('a normal chat (no assistant) keeps the page collection, exactly as before', async () => {
  const { calls } = await harness(null).run()
  assert.equal(calls.buildPrompt.collection, 'sales')
  assert.equal(calls.buildPrompt.assistant, undefined)
  assert.equal(calls.chatModel, 'page-model')
})
