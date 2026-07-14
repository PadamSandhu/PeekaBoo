export async function fetchRuns() {
  const res = await fetch('/api/runs')
  if (!res.ok) throw new Error(`GET /api/runs failed (${res.status})`)
  return res.json()
}

export async function fetchRun(id) {
  const res = await fetch(`/api/runs/${encodeURIComponent(id)}`)
  if (!res.ok) throw new Error(`GET /api/runs/${id} failed (${res.status})`)
  return res.json()
}
