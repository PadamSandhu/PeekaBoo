import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'

const exec = promisify(execFile)
const K6_IMAGE = 'grafana/k6:0.54.0'
const NETWORK = 'peekaboo_benchnet'

/**
 * Runs a k6 scenario in a container on the compose network.
 * summaryPath is relative to results/ — omit it for warmup runs.
 */
export async function runK6({ script, targetName, env, duration, summaryPath, live = false, cwd = process.cwd() }) {
  const args = [
    'run', '--rm', '--network', NETWORK,
    '-v', `${cwd}/scenarios:/scripts:ro`,
    '-v', `${cwd}/results:/results`,
    '-e', `BASE_URL=http://${targetName}:3000`,
    '-e', `DURATION=${duration}`,
  ]
  for (const [key, value] of Object.entries(env)) args.push('-e', `${key}=${value}`)
  // Opt-in real-time metrics stream to Prometheus (added alongside --summary-export,
  // never replacing it — the committed results pipeline is unaffected).
  if (live) {
    args.push('-e', 'K6_PROMETHEUS_RW_SERVER_URL=http://prometheus:9090/api/v1/write')
    args.push('-e', 'K6_PROMETHEUS_RW_TREND_STATS=p(95),p(99),avg,min,max')
  }
  if (typeof process.getuid === 'function') args.push('--user', String(process.getuid()))
  args.push(K6_IMAGE, 'run')
  if (summaryPath) args.push('--summary-export', `/results/${summaryPath}`)
  if (live) args.push('-o', 'experimental-prometheus-rw')
  args.push(`/scripts/${path.basename(script)}`)
  await exec('docker', args, { maxBuffer: 64 * 1024 * 1024 })
}
