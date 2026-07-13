import { test } from 'node:test'
import assert from 'node:assert'
import { parseMemToMB } from '../src/docker.js'

test('parses MiB', () => assert.equal(parseMemToMB('42.5MiB / 512MiB'), 42.5))
test('parses GiB to MB', () => assert.equal(parseMemToMB('1.5GiB / 4GiB'), 1536))
test('parses KiB to MB', () => assert.equal(parseMemToMB('512KiB / 512MiB'), 0.5))
test('returns null on garbage', () => assert.equal(parseMemToMB('--'), null))
