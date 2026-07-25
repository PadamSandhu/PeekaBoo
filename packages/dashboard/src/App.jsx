import { useEffect, useMemo, useState } from 'react'
import { fetchRun, fetchRuns } from './api.js'
import RunPicker from './components/RunPicker.jsx'
import Controls from './components/Controls.jsx'
import Overview from './views/Overview.jsx'
import Scenarios from './views/Scenarios.jsx'
import MemoryView from './views/MemoryView.jsx'
import Compare from './views/Compare.jsx'
import { METRICS, scenarioNames } from './lib/chartOptions.js'

const TABS = ['Overview', 'Scenarios', 'Memory & cold start', 'Compare']

const initialParams = new URLSearchParams(window.location.search)

export default function App() {
  const [runs, setRuns] = useState(null)
  const [error, setError] = useState(null)
  const [runId, setRunId] = useState(null)
  const [run, setRun] = useState(null)
  const [tab, setTab] = useState(() => (TABS.includes(initialParams.get('tab')) ? initialParams.get('tab') : TABS[0]))
  const [metric, setMetric] = useState(() => (METRICS[initialParams.get('metric')] ? initialParams.get('metric') : 'rps'))
  const [enabled, setEnabled] = useState(null)
  const [scenario, setScenario] = useState(() => initialParams.get('scenario'))
  const [log, setLog] = useState(() => initialParams.get('log') === '1')

  useEffect(() => {
    fetchRuns()
      .then((rs) => {
        setRuns(rs)
        if (rs.length > 0) {
          const fromUrl = initialParams.get('run')
          setRunId(rs.some((r) => r.id === fromUrl) ? fromUrl : rs[0].id)
        }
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

  // Keep the URL in sync so a view (run, tab, metric, scenario) is shareable/bookmarkable.
  useEffect(() => {
    const params = new URLSearchParams()
    if (runId) params.set('run', runId)
    if (tab !== TABS[0]) params.set('tab', tab)
    if (metric !== 'rps') params.set('metric', metric)
    if (scenario) params.set('scenario', scenario)
    if (log) params.set('log', '1')
    const qs = params.toString()
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname)
  }, [runId, tab, metric, scenario, log])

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
        <nav className="tabs" role="tablist" aria-label="Views">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'active' : ''} onClick={() => setTab(t)}>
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
              log={log}
              onLog={setLog}
              showScenario={tab === 'Scenarios' || tab === 'Memory & cold start'}
              showMetric={tab !== 'Memory & cold start'}
            />
            {tab === 'Overview' && <Overview run={run} metric={metric} enabled={enabled} log={log} />}
            {tab === 'Scenarios' && <Scenarios run={run} metric={metric} scenario={scenario} enabled={enabled} log={log} />}
            {tab === 'Memory & cold start' && <MemoryView run={run} scenario={scenario} enabled={enabled} log={log} />}
            {tab === 'Compare' && <Compare runs={runs ?? []} runA={run} metric={metric} enabled={enabled} log={log} />}
          </>
        ) : (
          <div className="banner">Loading…</div>
        )}
      </main>
    </div>
  )
}
