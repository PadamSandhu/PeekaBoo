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
export async function runK6({ script, targetName, env, duration, summaryPath, cwd = process.cwd() }) {
  const args = [
    'run', '--rm', '--network', NETWORK,
    '-v', `${cwd}/scenarios:/scripts:ro`,
    '-v', `${cwd}/results:/results`,
    '-e', `BASE_URL=http://${targetName}:3000`,
    '-e', `DURATION=${duration}`,
  ]
  for (const [key, value] of Object.entries(env)) args.push('-e', `${key}=${value}`)
  if (typeof process.getuid === 'function') args.push('--user', String(process.getuid()))
  args.push(K6_IMAGE, 'run')
  if (summaryPath) args.push('--summary-export', `/results/${summaryPath}`)
  args.push(`/scripts/${path.basename(script)}`)
  await exec('docker', args, { maxBuffer: 64 * 1024 * 1024 })
}
