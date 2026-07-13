import { test } from 'node:test'
import assert from 'node:assert'
import { chainedSha256 } from '../src/contract.js'

test('chainedSha256 with 0 rounds returns hex of the seed itself', () => {
  assert.equal(chainedSha256('peekaboo', 0), Buffer.from('peekaboo').toString('hex'))
})

test('chainedSha256 one round matches sha256 of seed', async () => {
  const { createHash } = await import('node:crypto')
  const expected = createHash('sha256').update('peekaboo').digest('hex')
  assert.equal(chainedSha256('peekaboo', 1), expected)
})
