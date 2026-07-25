import { METRICS } from '../lib/chartOptions.js'

export default function Controls({
  languages, enabled, onEnabled,
  metric, onMetric,
  scenarios, scenario, onScenario,
  log, onLog,
  showScenario, showMetric,
}) {
  const allOk = languages.filter((l) => !l.error).map((l) => l.name)
  const isOn = (name) => !enabled || enabled.includes(name)
  const toggle = (name) => {
    const current = enabled ?? allOk
    const next = isOn(name) ? current.filter((n) => n !== name) : [...current, name]
    onEnabled(next.length === allOk.length ? null : next)
  }

  return (
    <div className="controls">
      <div className="chips">
        {languages.map((l) =>
          l.error ? (
            <span key={l.name} className="chip error" title={l.error}>
              {l.name} ✗
            </span>
          ) : (
            <button
              key={l.name}
              className={`chip ${isOn(l.name) ? 'on' : 'off'}`}
              aria-pressed={isOn(l.name)}
              onClick={() => toggle(l.name)}
            >
              {l.name}
            </button>
          )
        )}
      </div>
      {showMetric && (
        <select value={metric} aria-label="Metric" onChange={(e) => onMetric(e.target.value)}>
          {Object.entries(METRICS).map(([key, m]) => (
            <option key={key} value={key}>{m.label}</option>
          ))}
        </select>
      )}
      {showScenario && (
        <select value={scenario ?? ''} aria-label="Scenario" onChange={(e) => onScenario(e.target.value)}>
          {scenarios.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      )}
      <label className="toggle" title="Use a logarithmic value axis (helps when values span orders of magnitude)">
        <input type="checkbox" checked={log} onChange={(e) => onLog(e.target.checked)} />
        Log scale
      </label>
    </div>
  )
}
