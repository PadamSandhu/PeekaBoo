import { useEffect, useState } from 'react'
import Chart from '../components/Chart.jsx'
import { fetchRun } from '../api.js'
import { compareBars, deltaRows } from '../lib/chartOptions.js'

const csvCell = (v) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export default function Compare({ runs, runA, metric, enabled, log }) {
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

  const exportCsv = () => {
    const header = ['target', 'scenario', `A (${runA.id})`, `B (${runB.id})`, 'delta_pct']
    const lines = [header, ...deltaRows(runA, runB, metric).map((r) => [r.target, r.scenario, r.a, r.b, r.deltaPct.toFixed(2)])]
    const csv = lines.map((cols) => cols.map(csvCell).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `compare-${metric}-${runA.id}-vs-${runB.id}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <div className="controls">
        <label>
          Compare <strong>{runA.id}</strong> (A) against{' '}
          <select value={bId ?? ''} aria-label="Run B" onChange={(e) => setBId(e.target.value)}>
            {others.map((r) => (
              <option key={r.id} value={r.id}>{r.id}</option>
            ))}
          </select>{' '}
          (B)
        </label>
      </div>
      {runB ? (
        <>
          <Chart option={compareBars(runA, runB, metric, enabled, log)} exportName={`compare-${metric}`} height={460} />
          <div className="table-actions">
            <button onClick={exportCsv} title="Download the comparison table as CSV">Export CSV</button>
          </div>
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
