/**
 * Text-completion (base) models are never offered for chat. Templates below are
 * what Ollama's /api/show actually returned on a dev machine.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  isChatModel,
  looksLikeNonChatName,
  parameterBillions,
  templateIsChat,
} from '../../app/utils/chat_models.js'
import { APPLIANCE_MODELS } from '../../constants/appliance_models.js'

const LLAMA3_CHAT = '<|start_header_id|>system<|end_header_id|>\n\nCutting Knowledge Date: December 2023'
const LLAMA31_CHAT = '{{- if or .System .Tools }}<|start_header_id|>system<|end_header_id|>\n'
const DEEPSEEK_JINJA = '{% if not add_generation_prompt is defined %}{% set add_generation_prompt = false %}'
const BARE = '{{ .Prompt }}'

describe('isChatModel', () => {
  test('text-completion models are not chat models', () => {
    assert.equal(isChatModel({ name: 'llama3.1:8b-text-q4_1', template: BARE, capabilities: ['completion'] }), false)
    assert.equal(isChatModel({ name: 'llama3.2:1b-text-q2_K', template: BARE }), false)
  })

  test('a base model is caught by its bare template even without "-text" in the name', () => {
    assert.equal(isChatModel({ name: 'mycompany/custom-model:latest', template: BARE }), false)
    assert.equal(isChatModel({ name: 'mycompany/custom-model:latest', template: '' }), false)
  })

  test('a "-text" name is enough when the backend reports no template', () => {
    assert.equal(isChatModel({ name: 'llama3.1:8b-text-q4_1' }), false)
    assert.equal(isChatModel({ name: 'qwen2.5:7b-base' }), false)
    assert.equal(isChatModel({ name: 'nomic-embed-text:v1.5' }), false)
  })

  test('chat models pass: Llama 3 templates, Jinja templates, and unknown templates', () => {
    assert.equal(isChatModel({ name: 'llama3.2:latest', template: LLAMA3_CHAT }), true)
    assert.equal(isChatModel({ name: 'llama3.1:latest', template: LLAMA31_CHAT }), true)
    assert.equal(isChatModel({ name: 'deepseek-r1:1.5b', template: DEEPSEEK_JINJA }), true)
    assert.equal(isChatModel({ name: 'gemma3:12b', template: '<start_of_turn>user\n{{ .Prompt }}' }), true)
    assert.equal(isChatModel({ name: 'qwen2.5:7b-instruct', template: '<|im_start|>system' }), true)
    // A remote OpenAI-compatible backend reports nothing: do not hide its models.
    assert.equal(isChatModel({ name: 'gpt-oss:20b' }), true)
  })

  test('names that merely contain the letters "text" or "base" are not misread', () => {
    assert.equal(looksLikeNonChatName('contextual-ai:8b'), false)
    assert.equal(looksLikeNonChatName('database-helper:3b'), false)
    assert.equal(looksLikeNonChatName('llama3.1:8b-text-q4_1'), true)
    assert.equal(templateIsChat(undefined), undefined)
  })

  test("setup's recommended models are all chat models", () => {
    for (const m of APPLIANCE_MODELS) {
      assert.equal(isChatModel({ name: m.model }), true, `${m.model} must be a chat model`)
    }
  })
})

describe('parameterBillions', () => {
  test('reads the reported size, else the tag', () => {
    assert.equal(parameterBillions('3.2B'), 3.2)
    assert.equal(parameterBillions('8.0B'), 8)
    assert.equal(parameterBillions('770M'), 0.77)
    assert.equal(parameterBillions(undefined, 'llama3.1:8b'), 8)
    assert.equal(parameterBillions(undefined, 'qwen2.5:14b-instruct'), 14)
    assert.equal(parameterBillions(undefined, 'llama3.2:latest'), null)
  })
})
