import { useEffect, useMemo, useState } from 'react'
import { fetchRun, fetchRuns } from './api.js'
import RunPicker from './components/RunPicker.jsx'
import Controls from './components/Controls.jsx'
import Overview from './views/Overview.jsx'
import Scenarios from './views/Scenarios.jsx'
import MemoryView from './views/MemoryView.jsx'
import Compare from './views/Compare.jsx'
import { scenarioNames } from './lib/chartOptions.js'

const TABS = ['Overview', 'Scenarios', 'Memory & cold start', 'Compare']

export default function App() {
  const [runs, setRuns] = useState(null)
  const [error, setError] = useState(null)
  const [runId, setRunId] = useState(null)
  const [run, setRun] = useState(null)
  const [tab, setTab] = useState(TABS[0])
  const [metric, setMetric] = useState('rps')
  const [enabled, setEnabled] = useState(null)
  const [scenario, setScenario] = useState(null)

  useEffect(() => {
    fetchRuns()
      .then((rs) => {
        setRuns(rs)
        if (rs.length > 0) setRunId(rs[0].id)
      })
      .catch((err) => setError(err.message))
  }, [])

  useEffect(() => {
    if (!runId) return
    setRun(null)
    fetchRun(runId).then(setRun).catch((err) => setError(err.message))
  }, [runId])

  const scenarios = useMemo(() => (run ? scenarioNames(run) : []), [run])

  useEffect(() => {
    if (scenarios.length > 0 && !scenarios.includes(scenario)) setScenario(scenarios[0])
  }, [scenarios, scenario])

  if (error) return <div className="banner error">{error}</div>

  if (runs && runs.length === 0) {
    return (
      <div className="empty">
        <h1>No benchmark runs yet</h1>
        <p>
          Run <code>pnpm bench --quick</code> from the repo root, then refresh this page.
        </p>
      </div>
    )
  }

  const languages = run ? run.targets.map((t) => ({ name: t.name, error: t.error })) : []

  return (
    <div className="layout">
      <aside>
        <h1>PeekaBoo</h1>
        <RunPicker runs={runs ?? []} selected={runId} onSelect={setRunId} />
      </aside>
      <main>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t} className={t === tab ? 'active' : ''} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </nav>
        {run ? (
          <>
            <Controls
              languages={languages}
              enabled={enabled}
              onEnabled={setEnabled}
              metric={metric}
              onMetric={setMetric}
              scenarios={scenarios}
              scenario={scenario}
              onScenario={setScenario}
              showScenario={tab === 'Scenarios' || tab === 'Memory & cold start'}
              showMetric={tab !== 'Memory & cold start'}
            />
            {tab === 'Overview' && <Overview run={run} metric={metric} enabled={enabled} />}
            {tab === 'Scenarios' && <Scenarios run={run} metric={metric} scenario={scenario} enabled={enabled} />}
            {tab === 'Memory & cold start' && <MemoryView run={run} scenario={scenario} enabled={enabled} />}
            {tab === 'Compare' && <Compare runs={runs ?? []} runA={run} metric={metric} enabled={enabled} />}
          </>
        ) : (
          <div className="banner">Loading…</div>
        )}
      </main>
    </div>
  )
}
