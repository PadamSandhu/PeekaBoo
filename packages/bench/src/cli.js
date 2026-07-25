#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { runBench, runContract } from './run.js'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    quick: { type: 'boolean', default: false },
    config: { type: 'string', default: 'bench.config.yaml' },
    target: { type: 'string' },
    scenario: { type: 'string' },
    live: { type: 'boolean', default: false },
  },
})

const command = positionals[0]
const opts = { configPath: values.config, quick: values.quick, target: values.target, scenario: values.scenario, live: values.live }

try {
  if (command === 'run') await runBench(opts)
  else if (command === 'contract') await runContract(opts)
  else {
    console.error('usage: bench <run|contract> [--quick] [--live] [--target <name>] [--scenario <name>] [--config <path>]')
    process.exit(1)
  }
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
