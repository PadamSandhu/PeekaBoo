import { test } from 'node:test'
import assert from 'node:assert'
import { writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { loadConfig } from '../src/config.js'

const VALID = `
settings: { warmup: 15s, duration: 30s }
quick: { warmup: 3s, duration: 5s }
targets:
  - { name: node-fastify, port: 3001 }
scenarios:
  - { name: ping, env: { VUS: 50 } }
  - { name: custom, script: scenarios/custom.js }
`

async function withConfig(yamlText, fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'bench-'))
  const file = path.join(dir, 'bench.config.yaml')
  await writeFile(file, yamlText)
  try {
    return await fn(file)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('loads targets, scenarios, settings', async () => {
  await withConfig(VALID, async (file) => {
    const cfg = await loadConfig(file)
    assert.deepEqual(cfg.targets, [{ name: 'node-fastify', port: 3001 }])
    assert.equal(cfg.scenarios[0].script, 'scenarios/ping.js')
    assert.equal(cfg.scenarios[1].script, 'scenarios/custom.js')
    assert.deepEqual(cfg.settings, { warmup: '15s', duration: '30s' })
  })
})

test('quick mode overrides durations', async () => {
  await withConfig(VALID, async (file) => {
    const cfg = await loadConfig(file, { quick: true })
    assert.deepEqual(cfg.settings, { warmup: '3s', duration: '5s' })
  })
})

test('rejects config without targets', async () => {
  await withConfig('scenarios: [{ name: ping }]', async (file) => {
    await assert.rejects(() => loadConfig(file), /targets/)
  })
})

test('rejects target missing port', async () => {
  await withConfig('targets: [{ name: x }]\nscenarios: [{ name: ping }]', async (file) => {
    await assert.rejects(() => loadConfig(file), /port/)
  })
})

test('rejects config without scenarios', async () => {
  await withConfig('targets: [{ name: x, port: 3001 }]', async (file) => {
    await assert.rejects(() => loadConfig(file), /scenarios/)
  })
})

test('rejects target missing name', async () => {
  await withConfig('targets: [{ port: 3001 }]\nscenarios: [{ name: ping }]', async (file) => {
    await assert.rejects(() => loadConfig(file), /name/)
  })
})
