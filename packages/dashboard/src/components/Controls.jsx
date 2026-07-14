import { METRICS } from '../lib/chartOptions.js'

export default function Controls({
  languages, enabled, onEnabled,
  metric, onMetric,
  scenarios, scenario, onScenario,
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
            <button key={l.name} className={`chip ${isOn(l.name) ? 'on' : 'off'}`} onClick={() => toggle(l.name)}>
              {l.name}
            </button>
          )
        )}
      </div>
      {showMetric && (
        <select value={metric} onChange={(e) => onMetric(e.target.value)}>
          {Object.entries(METRICS).map(([key, m]) => (
            <option key={key} value={key}>{m.label}</option>
          ))}
        </select>
      )}
      {showScenario && (
        <select value={scenario ?? ''} onChange={(e) => onScenario(e.target.value)}>
          {scenarios.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      )}
    </div>
  )
}
