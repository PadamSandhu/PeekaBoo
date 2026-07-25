import Chart from '../components/Chart.jsx'
import { coldStartBars, memoryLines } from '../lib/chartOptions.js'

export default function MemoryView({ run, scenario, enabled, log }) {
  return (
    <>
      {scenario && <Chart option={memoryLines(run, scenario, enabled, log)} exportName={`${run.id}-${scenario}-memory`} />}
      <Chart option={coldStartBars(run, enabled, log)} exportName={`${run.id}-coldstart`} />
    </>
  )
}
