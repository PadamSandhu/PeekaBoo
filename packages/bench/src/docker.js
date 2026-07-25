import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const COMPOSE_PROJECT = 'peekaboo'

export async function composeCreate() {
  await exec('docker', ['compose', 'create'])
}

export async function composeUp(service) {
  await exec('docker', ['compose', 'up', '-d', service])
}

export async function composeStop(service) {
  await exec('docker', ['compose', 'stop', '-t', '5', service])
}

// Start named services from a compose profile (e.g. the opt-in monitoring stack).
// Profiled services are inert during composeCreate()/composeUp(), so the default
// benchmark path never touches them.
export async function composeUpProfile(profile, ...services) {
  await exec('docker', ['compose', '--profile', profile, 'up', '-d', ...services])
}

export async function containerLogs(service) {
  const { stdout, stderr } = await exec('docker', ['compose', 'logs', '--no-color', '--tail', '50', service])
  return stdout + stderr
}

export function parseMemToMB(memUsage) {
  const m = /^([\d.]+)\s*([KMG])iB/.exec(memUsage)
  if (!m) return null
  const value = Number.parseFloat(m[1])
  return { K: value / 1024, M: value, G: value * 1024 }[m[2]]
}

export async function statsSnapshot(service) {
  const { stdout } = await exec('docker', [
    'stats', '--no-stream', '--format', '{{json .}}', `${COMPOSE_PROJECT}-${service}-1`,
  ])
  const s = JSON.parse(stdout)
  return { memMB: parseMemToMB(s.MemUsage), cpuPercent: Number.parseFloat(s.CPUPerc) || 0 }
}

export function startStatsSampler(service, intervalMs = 1000) {
  const samples = []
  const t0 = Date.now()
  const timer = setInterval(async () => {
    try {
      const s = await statsSnapshot(service)
      samples.push({ t: Date.now() - t0, ...s })
    } catch {
      // container stopping/gone between ticks — skip the sample
    }
  }, intervalMs)
  return { samples, stop: () => clearInterval(timer) }
}
