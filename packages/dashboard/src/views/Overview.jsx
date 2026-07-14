import Chart from '../components/Chart.jsx'
import { headline, metricBars } from '../lib/chartOptions.js'

export default function Overview({ run, metric, enabled }) {
  return (
    <>
      <div className="cards">
        {headline(run).map(({ scenario, winner }) => (
          <div className="card" key={scenario}>
            <h3>{scenario}</h3>
            {winner ? (
              <p>
                <strong>{winner.name}</strong>
                <span>{Math.round(winner.rps).toLocaleString()} req/s</span>
              </p>
            ) : (
              <p>no data</p>
            )}
          </div>
        ))}
      </div>
      <Chart option={metricBars(run, metric, enabled)} exportName={`${run.id}-${metric}`} />
    </>
  )
}
