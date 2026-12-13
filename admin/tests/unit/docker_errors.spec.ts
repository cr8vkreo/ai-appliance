import * as assert from 'node:assert/strict'
import { test } from 'node:test'

import { findPortConflict } from '../../app/utils/docker_errors.js'

test('findPortConflict reads the port from each Docker wording', () => {
  assert.equal(findPortConflict('driver failed: Bind for 0.0.0.0:11434 failed: port is already allocated'), '11434')
  assert.equal(findPortConflict('listen tcp 0.0.0.0:8090: bind: address already in use'), '8090')
  assert.equal(
    findPortConflict(
      '(HTTP code 500) server error - failed to set up container networking: driver failed programming external connectivity on endpoint nomad_filebrowser (e3dd): failed to bind host port 0.0.0.0:8410/tcp: address already in use'
    ),
    '8410'
  )
  assert.equal(findPortConflict('failed to bind host port [::]:8410/tcp: address already in use'), '8410')
})

test('findPortConflict: an unreadable conflict gives "", anything else null', () => {
  assert.equal(findPortConflict('address already in use'), '')
  assert.equal(findPortConflict('no such image: foo'), null)
})
