import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { listRuns, loadRun } from './src/server/runs.js'

const RESULTS_ROOT = fileURLToPath(new URL('../../results', import.meta.url))

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

function resultsApi() {
  const handler = async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/api/runs') {
      try {
        sendJson(res, 200, await listRuns(RESULTS_ROOT))
      } catch (err) {
        sendJson(res, 500, { error: err.message })
      }
      return
    }
    const match = url.pathname.match(/^\/api\/runs\/([^/]+)$/)
    if (match) {
      try {
        sendJson(res, 200, await loadRun(RESULTS_ROOT, decodeURIComponent(match[1])))
      } catch (err) {
        sendJson(res, err.code === 'ENOENT' ? 404 : 500, { error: err.message })
      }
      return
    }
    next()
  }
  return {
    name: 'peekaboo-results-api',
    configureServer(server) { server.middlewares.use(handler) },
    configurePreviewServer(server) { server.middlewares.use(handler) },
  }
}

// `base` is '/' for local dev/preview; CI sets PAGES_BASE=/PeekaBoo/ for the project page.
export default defineConfig({ base: process.env.PAGES_BASE ?? '/', plugins: [react(), resultsApi()] })
