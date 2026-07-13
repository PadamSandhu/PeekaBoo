import { readFile } from 'node:fs/promises'
import { parse } from 'yaml'

export async function loadConfig(path, { quick = false } = {}) {
  const raw = parse(await readFile(path, 'utf8'))
  if (!Array.isArray(raw?.targets) || raw.targets.length === 0) {
    throw new Error('bench config: "targets" must be a non-empty list')
  }
  if (!Array.isArray(raw?.scenarios) || raw.scenarios.length === 0) {
    throw new Error('bench config: "scenarios" must be a non-empty list')
  }
  for (const t of raw.targets) {
    if (!t.name) throw new Error(`bench config: target missing name: ${JSON.stringify(t)}`)
    if (!t.port) throw new Error(`bench config: target "${t.name}" missing port`)
  }

  const defaults = { warmup: '15s', duration: '30s' }
  const settings = { ...defaults, ...raw.settings, ...(quick ? raw.quick ?? { warmup: '3s', duration: '5s' } : {}) }

  return {
    targets: raw.targets.map((t) => ({ name: t.name, port: t.port })),
    scenarios: raw.scenarios.map((s) => ({
      name: s.name,
      script: s.script ?? `scenarios/${s.name}.js`,
      env: { ...s.env },
    })),
    settings: { warmup: String(settings.warmup), duration: String(settings.duration) },
  }
}
