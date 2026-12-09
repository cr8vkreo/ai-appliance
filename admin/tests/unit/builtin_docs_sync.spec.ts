import * as assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseDocsManifest, planBuiltinDocsSync } from '../../app/utils/builtin_docs_sync.js'

const A = '/app/docs/a.md'
const B = '/app/docs/b.md'
const OLD = '/app/docs/drug-reference.md'

test('first sync on an upgraded install: forget everything indexed, learn every guide once', () => {
  const plan = planBuiltinDocsSync({ onDisk: { [A]: 'h1', [B]: 'h2' }, manifest: null, indexed: [A, OLD] })
  assert.deepEqual(plan.embed, [A, B])
  assert.deepEqual(plan.purge, [A, OLD])
})

test('nothing changed: nothing to do, so no duplicates on repeated syncs', () => {
  const plan = planBuiltinDocsSync({
    onDisk: { [A]: 'h1', [B]: 'h2' },
    manifest: { [A]: 'h1', [B]: 'h2' },
    indexed: [A, B],
  })
  assert.deepEqual(plan, { embed: [], purge: [] })
})

test('an edited guide is replaced; a removed guide is forgotten', () => {
  const plan = planBuiltinDocsSync({
    onDisk: { [A]: 'h1-new' },
    manifest: { [A]: 'h1', [B]: 'h2' },
    indexed: [A, B],
  })
  assert.deepEqual(plan.embed, [A])
  assert.deepEqual(plan.purge, [A, B])
})

test('a guide missing from the index (after a reset, or still queued) is embedded again', () => {
  const plan = planBuiltinDocsSync({ onDisk: { [A]: 'h1' }, manifest: { [A]: 'h1' }, indexed: [] })
  assert.deepEqual(plan, { embed: [A], purge: [] })
})

test('force re-embeds every guide and clears its old chunks', () => {
  const plan = planBuiltinDocsSync({
    onDisk: { [A]: 'h1' },
    manifest: { [A]: 'h1' },
    indexed: [A],
    force: true,
  })
  assert.deepEqual(plan, { embed: [A], purge: [A] })
})

test('manifest parsing tolerates missing or damaged values', () => {
  assert.equal(parseDocsManifest(null), null)
  assert.equal(parseDocsManifest('not json'), null)
  assert.equal(parseDocsManifest('[1,2]'), null)
  assert.deepEqual(parseDocsManifest('{"a":"x","b":3}'), { a: 'x' })
})
