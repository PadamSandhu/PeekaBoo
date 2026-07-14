import Chart from '../components/Chart.jsx'
import { coldStartBars, memoryLines } from '../lib/chartOptions.js'

export default function MemoryView({ run, scenario, enabled }) {
  return (
    <>
      {scenario && <Chart option={memoryLines(run, scenario, enabled)} exportName={`${run.id}-${scenario}-memory`} />}
      <Chart option={coldStartBars(run, enabled)} exportName={`${run.id}-coldstart`} />
    </>
  )
}
