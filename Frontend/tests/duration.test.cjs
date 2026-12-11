const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const { formatDuration } = load('src/utils/time.ts')

test('durations read as people say them (H5)', () => {
  assert.equal(formatDuration(0), '0 s')
  assert.equal(formatDuration(38), '38 s')
  assert.equal(formatDuration(278), '4 min 38 s')
  assert.equal(formatDuration(300), '5 min')
  assert.equal(formatDuration(12309), '3 h 25 min')
  assert.equal(formatDuration(7200), '2 h')
})
