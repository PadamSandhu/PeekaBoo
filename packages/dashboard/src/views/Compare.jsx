import { useEffect, useState } from 'react'
import Chart from '../components/Chart.jsx'
import { fetchRun } from '../api.js'
import { compareBars, deltaRows } from '../lib/chartOptions.js'

export default function Compare({ runs, runA, metric, enabled }) {
  const others = runs.filter((r) => r.id !== runA.id)
  const [bId, setBId] = useState(others[0]?.id ?? null)
  const [runB, setRunB] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    setBId((current) => {
      const valid = others.some((r) => r.id === current)
      return valid ? current : others[0]?.id ?? null
    })
  }, [runA.id])

  useEffect(() => {
    if (!bId) return
    setRunB(null)
    setError(null)
    fetchRun(bId).then(setRunB).catch((err) => setError(err.message))
  }, [bId])

  if (others.length === 0) {
    return <div className="banner">Need at least two runs to compare — run the bench again after a change.</div>
  }
  if (error) return <div className="banner error">{error}</div>

  return (
    <>
      <div className="controls">
        <label>
          Compare <strong>{runA.id}</strong> (A) against{' '}
          <select value={bId ?? ''} onChange={(e) => setBId(e.target.value)}>
            {others.map((r) => (
              <option key={r.id} value={r.id}>{r.id}</option>
            ))}
          </select>{' '}
          (B)
        </label>
      </div>
      {runB ? (
        <>
          <Chart option={compareBars(runA, runB, metric, enabled)} exportName={`compare-${metric}`} height={460} />
          <table className="delta">
            <thead>
              <tr><th>target</th><th>scenario</th><th>A</th><th>B</th><th>Δ%</th></tr>
            </thead>
            <tbody>
              {deltaRows(runA, runB, metric).map((r) => (
                <tr key={`${r.target}-${r.scenario}`}>
                  <td>{r.target}</td>
                  <td>{r.scenario}</td>
                  <td>{r.a.toFixed(1)}</td>
                  <td>{r.b.toFixed(1)}</td>
                  <td className={r.deltaPct >= 0 ? 'up' : 'down'}>
                    {r.deltaPct >= 0 ? '+' : ''}{r.deltaPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <div className="banner">Loading run B…</div>
      )}
    </>
  )
}
