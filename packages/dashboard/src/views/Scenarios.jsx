import Chart from '../components/Chart.jsx'
import { scenarioTargetBars } from '../lib/chartOptions.js'

export default function Scenarios({ run, metric, scenario, enabled, log }) {
  if (!scenario) return null
  return <Chart option={scenarioTargetBars(run, scenario, metric, enabled, log)} exportName={`${run.id}-${scenario}-${metric}`} />
}
