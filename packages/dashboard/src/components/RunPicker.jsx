export default function RunPicker({ runs, selected, onSelect }) {
  return (
    <ul className="runs">
      {runs.map((r) => (
        <li key={r.id}>
          <button className={r.id === selected ? 'active' : ''} aria-current={r.id === selected ? 'true' : undefined} onClick={() => onSelect(r.id)}>
            <span className="stamp">{r.id}</span>
            <span className="meta">
              {r.machine?.cpuModel ?? 'unknown machine'}
              {r.quick && <em className="badge">QUICK</em>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
