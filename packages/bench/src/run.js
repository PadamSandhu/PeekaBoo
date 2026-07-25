import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { loadConfig } from './config.js'
import { composeCreate, composeUp, composeStop, composeUpProfile, containerLogs, statsSnapshot, startStatsSampler } from './docker.js'
import { waitForHealth } from './health.js'
import { verifyContract } from './contract.js'
import { runK6 } from './k6.js'
import { collectMeta } from './meta.js'

const only = (list, name) => (name ? list.filter((x) => x.name === name) : list)

export async function runBench({ configPath = 'bench.config.yaml', quick = false, target, scenario, live = false } = {}) {
  const config = await loadConfig(configPath, { quick })
  const targets = only(config.targets, target)
  const scenarios = only(config.scenarios, scenario)
  if (targets.length === 0) throw new Error(`no target named "${target}" in ${configPath}`)
  if (scenarios.length === 0) throw new Error(`no scenario named "${scenario}" in ${configPath}`)

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const outDir = path.join('results', stamp)
  await mkdir(outDir, { recursive: true })
  await writeFile(path.join(outDir, 'run-meta.json'), JSON.stringify(await collectMeta(config, { quick }), null, 2))
  console.log(`results -> ${outDir}`)

  await composeCreate()

  if (live) {
    await composeUpProfile('monitoring', 'prometheus', 'grafana')
    console.log('live metrics -> Grafana http://localhost:3000  (dashboard: "PeekaBoo — k6 load test (live)")')
  }

  for (const t of targets) {
    const result = { target: t.name, port: t.port, coldStartMs: null, idleMemMB: null, error: null, scenarios: {} }
    let sampler
    try {
      console.log(`\n=== ${t.name} ===`)
      const coldStartBegin = Date.now()
      await composeUp(t.name)
      result.coldStartMs = await waitForHealth(`http://localhost:${t.port}/health`, 120000, coldStartBegin)
      console.log(`  cold start: ${result.coldStartMs}ms`)
      await verifyContract(`http://localhost:${t.port}`)
      console.log('  contract: OK')
      result.idleMemMB = (await statsSnapshot(t.name)).memMB

      for (const s of scenarios) {
        console.log(`  ${s.name}: warmup ${config.settings.warmup} + measure ${config.settings.duration}`)
        await runK6({ script: s.script, targetName: t.name, env: s.env, duration: config.settings.warmup })
        sampler = startStatsSampler(t.name)
        const summaryFile = `${stamp}/${t.name}-${s.name}.summary.json`
        await runK6({ script: s.script, targetName: t.name, env: s.env, duration: config.settings.duration, summaryPath: summaryFile, live })
        sampler.stop()
        result.scenarios[s.name] = { summaryFile: path.basename(summaryFile), samples: sampler.samples }
        sampler = undefined
      }
    } catch (err) {
      result.error = err.message
      console.error(`  FAILED: ${err.message}`)
      console.error(await containerLogs(t.name).catch(() => '(no logs)'))
    } finally {
      sampler?.stop()
      await composeStop(t.name).catch(() => {})
      await writeFile(path.join(outDir, `${t.name}.json`), JSON.stringify(result, null, 2))
    }
  }
  console.log(`\ndone -> ${outDir}`)
  return outDir
}

export async function runContract({ configPath = 'bench.config.yaml', target } = {}) {
  const config = await loadConfig(configPath)
  const targets = only(config.targets, target)
  if (targets.length === 0) throw new Error(`no target named "${target}" in ${configPath}`)
  for (const t of targets) {
    await composeUp(t.name)
    try {
      await waitForHealth(`http://localhost:${t.port}/health`)
      await verifyContract(`http://localhost:${t.port}`)
      console.log(`${t.name}: contract OK`)
    } finally {
      await composeStop(t.name).catch(() => {})
    }
  }
}
