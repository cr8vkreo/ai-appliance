import * as assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  activeJobsByPath,
  fileStatus,
  percent,
  recentUploads,
  summarizeKnowledgeBase,
} from '../../inertia/lib/dashboard_summary.js'
import type { StoredFileInfo } from '../../types/rag.js'

function file(partial: Partial<StoredFileInfo> & { source: string }): StoredFileInfo {
  return {
    state: 'indexed',
    chunksEmbedded: 1,
    fileName: partial.source.split('/').at(-1)!,
    size: 100,
    uploadedAt: null,
    isUserUpload: false,
    collection: null,
    active: true,
    ...partial,
  }
}

test('a file with a running job reads as processing even while its state is pending_decision', () => {
  const f = file({ source: '/zim/a.zim', state: 'pending_decision' })
  assert.equal(fileStatus(f, new Map([['/zim/a.zim', {}]])), 'processing')
  assert.equal(fileStatus(f, new Map()), 'needs_approval')
})

test('a job that hit an error reads as retrying, not processing or waiting', () => {
  const f = file({ source: 'u/a.pdf', state: null })
  const jobs = activeJobsByPath([{ filePath: 'u/a.pdf', error: 'Ollama service not ready yet' }])
  assert.equal(fileStatus(f, jobs), 'retrying')
})

test('stalled and failed surface as failed; browse_only as not indexed; no state as queued', () => {
  const none = new Map()
  assert.equal(fileStatus(file({ source: 'x', state: 'stalled' }), none), 'failed')
  assert.equal(fileStatus(file({ source: 'x', state: 'failed' }), none), 'failed')
  assert.equal(fileStatus(file({ source: 'x', state: 'browse_only' }), none), 'not_indexed')
  assert.equal(fileStatus(file({ source: 'x', state: null }), none), 'queued')
})

test('summary separates searchable, switched-off, processing, retrying, approval and failed files', () => {
  const files = [
    file({ source: 'docs/a.md' }),
    file({ source: 'uploads/b.pdf', isUserUpload: true }),
    file({ source: 'uploads/c.pdf', isUserUpload: true, active: false }),
    file({ source: 'zim/d.zim', state: 'pending_decision' }),
    file({ source: 'zim/e.zim', state: 'pending_decision' }),
    file({ source: 'uploads/f.pdf', isUserUpload: true, state: 'failed' }),
    file({ source: 'uploads/g.pdf', isUserUpload: true, state: null }),
  ]
  const summary = summarizeKnowledgeBase(files, [
    { filePath: 'zim/e.zim' },
    { filePath: 'uploads/g.pdf', error: 'connect ECONNREFUSED' },
  ])
  assert.deepEqual(summary, {
    searchable: 2,
    switchedOff: 1,
    processing: 1,
    retrying: 1,
    needsApproval: 1,
    failed: 1,
    documents: 4,
  })
})

test('a running job for a file not yet listed still counts', () => {
  assert.equal(summarizeKnowledgeBase([], [{ filePath: 'uploads/new.pdf' }]).processing, 1)
  assert.equal(summarizeKnowledgeBase([], [{ filePath: 'uploads/new.pdf', error: 'x' }]).retrying, 1)
})

test('recent uploads are user uploads only, newest first, undated last, capped', () => {
  const files = [
    file({ source: 'docs/guide.md', uploadedAt: '2026-12-08T10:00:00Z' }),
    file({ source: 'u/old.pdf', isUserUpload: true, uploadedAt: '2026-12-01T10:00:00Z' }),
    file({ source: 'u/none.pdf', isUserUpload: true, uploadedAt: null }),
    file({ source: 'u/new.pdf', isUserUpload: true, uploadedAt: '2026-12-07T10:00:00Z' }),
  ]
  assert.deepEqual(
    recentUploads(files).map((f) => f.source),
    ['u/new.pdf', 'u/old.pdf', 'u/none.pdf']
  )
  assert.equal(recentUploads(files, 1).length, 1)
})

test('percent rounds and guards against a missing or zero total', () => {
  assert.equal(percent(1, 3), 33)
  assert.equal(percent(5, 0), null)
  assert.equal(percent(null, 10), null)
  assert.equal(percent(20, 10), 100)
})
