import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)

export async function collectMeta(config, { quick }) {
  let dockerVersion = 'unknown'
  try {
    dockerVersion = (await exec('docker', ['--version'])).stdout.trim()
  } catch {
    // docker missing is reported when compose fails; meta stays 'unknown'
  }
  return {
    startedAt: new Date().toISOString(),
    quick,
    machine: {
      platform: `${os.platform()} ${os.release()}`,
      arch: os.arch(),
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      totalMemGB: Math.round(os.totalmem() / 1024 ** 3),
    },
    dockerVersion,
    settings: config.settings,
    note: 'On macOS, Docker runs in a VM: absolute numbers are lower than Linux bare metal, but the comparison across languages remains fair.',
  }
}
