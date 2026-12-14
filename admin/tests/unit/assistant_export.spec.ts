/**
 * Assistants export files come from other machines: nothing in them is trusted.
 */
import * as assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { parseExportFile, sha256 } from '../../app/services/assistant_service.js'

const valid = () => ({
  format: 'ai-appliance-assistants',
  version: 1,
  exportedAt: '2026-12-13T00:00:00.000Z',
  assistants: [
    {
      type: 'assistant',
      name: 'Policy Helper',
      icon: 'IconBook',
      description: 'Answers HR questions',
      instructions: 'Be brief.',
      searchMode: 'scoped',
      scopeCollections: ['HR Policies', '__nomad_eval__'],
      scopeFiles: [{ fileName: '../../etc/passwd', sha256: 'not-a-hash', data: null }],
      model: 'llama3.2:3b',
      templateKey: null,
      pins: [{ fileName: 'style.md', sha256: null, data: null, text: 'Write "Ltd."', contentHash: 'x' }],
    },
  ],
})

describe('parseExportFile', () => {
  test('rejects files that are not assistants exports, in plain words', () => {
    for (const raw of [null, 'text', { format: 'other' }, [], { format: 'ai-appliance-assistants', version: 1, assistants: [] }]) {
      const errors: string[] = []
      assert.equal(parseExportFile(raw, errors), null)
      assert.equal(errors.length, 1)
    }
    const errors: string[] = []
    parseExportFile({ ...valid(), version: 99 }, errors)
    assert.match(errors[0], /newer version/)
  })

  test('tidies untrusted values', () => {
    const errors: string[] = []
    const file = parseExportFile(valid(), errors)!
    assert.deepEqual(errors, [])
    const a = file.assistants[0]
    // Collection names are normalised; the reserved eval collection is dropped.
    assert.deepEqual(a.scopeCollections, ['hr policies'])
    // No path tricks in file names; malformed hashes are ignored.
    assert.equal(a.scopeFiles[0].fileName, '.._.._etc_passwd')
    assert.equal(a.scopeFiles[0].sha256, null)
    // The content hash is recomputed, never taken from the file.
    assert.equal(a.pins[0].contentHash, sha256('Write "Ltd."'))
  })

  test('unknown icons and search modes fall back to safe defaults; agents are marked', () => {
    const raw = valid() as any
    raw.assistants[0].icon = 'IconSkull'
    raw.assistants[0].searchMode = 'everything'
    raw.assistants.push({ ...raw.assistants[0], name: 'Bot', type: 'agent' })
    const file = parseExportFile(raw, [])!
    assert.equal(file.assistants[0].icon, 'IconSparkles')
    assert.equal(file.assistants[0].searchMode, 'all')
    assert.equal(file.assistants[1].type, 'agent')
  })
})
