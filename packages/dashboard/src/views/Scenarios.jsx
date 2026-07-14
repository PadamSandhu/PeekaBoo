import Chart from '../components/Chart.jsx'
import { scenarioTargetBars } from '../lib/chartOptions.js'

export default function Scenarios({ run, metric, scenario, enabled }) {
  if (!scenario) return null
  return <Chart option={scenarioTargetBars(run, scenario, metric, enabled)} exportName={`${run.id}-${scenario}-${metric}`} />
}
