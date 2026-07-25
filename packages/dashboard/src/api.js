// In dev, results are served by the Vite middleware (see vite.config.js). In a static
// production build (GitHub Pages) there is no backend, so we fetch the pre-aggregated
// JSON written by scripts/build-data.mjs. BASE_URL is Vite's configured `base` (e.g.
// "/PeekaBoo/"), always trailing-slashed, so data paths are correct under a project page.
const BASE = import.meta.env.BASE_URL
const STATIC = !import.meta.env.DEV

export async function fetchRuns() {
  const url = STATIC ? `${BASE}data/index.json` : '/api/runs'
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} failed (${res.status})`)
  return res.json()
}

export async function fetchRun(id) {
  const url = STATIC ? `${BASE}data/${encodeURIComponent(id)}.json` : `/api/runs/${encodeURIComponent(id)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} failed (${res.status})`)
  return res.json()
}
