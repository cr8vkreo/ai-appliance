import * as assert from 'node:assert/strict'
import { test } from 'node:test'

import { APPLIANCE_MODELS } from '../../constants/appliance_models.js'
import { detectUsableGpu, modelFits, recommendModel } from '../../app/utils/model_recommendation.js'

const GB = 1024 ** 3
const cpu = (gb: number) => ({ memoryBytes: gb * GB * 0.97, gpu: null })
const gpu = (memGb: number, vramGb: number | null) => ({
  memoryBytes: memGb * GB,
  gpu: { name: 'card', vramBytes: vramGb === null ? null : vramGb * GB },
})

test('every offered model is a chat-tuned tag, never a raw text-completion variant', () => {
  for (const m of APPLIANCE_MODELS) assert.doesNotMatch(m.model, /text/)
})

test('no graphics card: small fast model unless memory is plentiful', () => {
  assert.equal(recommendModel(APPLIANCE_MODELS, cpu(8)), 'llama3.2:3b')
  assert.equal(recommendModel(APPLIANCE_MODELS, cpu(16)), 'llama3.2:3b')
  assert.equal(recommendModel(APPLIANCE_MODELS, cpu(32)), 'qwen2.5:7b')
})

test('graphics card: larger models by card memory; unknown card memory assumes a mid-size card', () => {
  assert.equal(recommendModel(APPLIANCE_MODELS, gpu(16, 4)), 'llama3.2:3b')
  assert.equal(recommendModel(APPLIANCE_MODELS, gpu(16, 8)), 'qwen2.5:7b')
  assert.equal(recommendModel(APPLIANCE_MODELS, gpu(32, 12)), 'gemma3:12b')
  assert.equal(recommendModel(APPLIANCE_MODELS, gpu(16, null)), 'qwen2.5:7b')
})

test('fits: by card memory or by system memory', () => {
  const big = APPLIANCE_MODELS.find((m) => m.model === 'gemma3:12b')!
  const small = APPLIANCE_MODELS.find((m) => m.model === 'llama3.2:3b')!
  assert.equal(modelFits(big, cpu(16)), false)
  assert.equal(modelFits(big, cpu(32)), true)
  assert.equal(modelFits(big, gpu(16, 12)), true)
  assert.equal(modelFits(small, cpu(8)), true)
})

test('a graphics card counts only when the AI can actually use it', () => {
  const controllers = [
    { vendor: 'Microsoft', model: 'Basic Render Driver', vram: null },
    { vendor: 'NVIDIA Corporation', model: 'GeForce RTX 4070', vram: 12282 },
  ]
  assert.equal(detectUsableGpu({ controllers }), null)
  assert.deepEqual(detectUsableGpu({ hasNvidiaRuntime: true, controllers }), {
    name: 'GeForce RTX 4070',
    vramBytes: 12282 * 1024 * 1024,
  })
  assert.deepEqual(detectUsableGpu({ hasRocmRuntime: true, controllers: [] }), {
    name: 'AMD graphics card',
    vramBytes: null,
  })
})

import { applianceModelCatalog, OLLAMA_MODEL_NAME } from '../../app/utils/model_catalog.js'

test('settings catalog groups the built-in models by family, every model listed once', () => {
  const catalog = applianceModelCatalog()
  const tags = catalog.flatMap((f) => f.tags.map((t) => t.name))
  assert.deepEqual([...tags].sort(), APPLIANCE_MODELS.map((m) => m.model).sort())
  const qwen = catalog.find((f) => f.name === 'qwen2.5')!
  assert.deepEqual(qwen.tags.map((t) => t.name), ['qwen2.5:7b', 'qwen2.5:14b'])
  assert.ok(catalog.every((f) => f.description.length > 0))
})

test('typed model names: Ollama format only', () => {
  for (const ok of ['mistral', 'mistral:7b', 'qwen2.5:14b-instruct-q4_K_M', 'library/phi3:mini', 'hf.co/org/Model-GGUF:Q4_K_M'])
    assert.match(ok, OLLAMA_MODEL_NAME)
  for (const bad of ['', ' mistral', 'a b', 'x;rm -rf /', 'model:', '../etc'])
    assert.doesNotMatch(bad, OLLAMA_MODEL_NAME)
})
