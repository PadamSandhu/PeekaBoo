import Fastify from 'fastify'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'

const PORT = Number(process.env.PORT) || 3000
const HOST = process.env.HOST || '0.0.0.0'
const BODY_LIMIT = Number(process.env.BODY_LIMIT_BYTES) || 10 * 1024 * 1024

const app = Fastify({ logger: false, bodyLimit: BODY_LIMIT })

function clampQuery(value, def, max) {
  const n = Number.parseInt(value ?? '', 10)
  if (Number.isNaN(n) || n < 0) return def
  return Math.min(n, max)
}

function makeItems(n) {
  const items = new Array(n)
  for (let i = 0; i < n; i++) {
    items[i] = { id: i, name: `item-${i}`, price: i * 1.5, active: i % 2 === 0, tags: ['alpha', 'beta'] }
  }
  return items
}

app.get('/health', async () => ({ status: 'ok' }))

app.get('/ping', async () => ({ ok: true }))

app.get('/json', async (req) => {
  const items = makeItems(clampQuery(req.query.items, 100, 100000))
  return { count: items.length, items }
})

app.post('/parse', async (req, reply) => {
  const items = req.body?.items
  if (!Array.isArray(items)) {
    reply.code(400)
    return { error: 'items must be an array' }
  }
  return { count: items.length }
})

app.get('/compute', async (req) => {
  const n = clampQuery(req.query.n, 1000, 10000000)
  let digest = Buffer.from('peekaboo')
  for (let i = 0; i < n; i++) digest = createHash('sha256').update(digest).digest()
  return { n, digest: digest.toString('hex') }
})

// Serialization via string building (not the JSON encoder): assemble an HTML table.
app.get('/render', async (req, reply) => {
  const rows = clampQuery(req.query.rows, 50, 5000)
  let html = '<!doctype html><html><head><title>PeekaBoo</title></head><body><table>'
  for (let i = 0; i < rows; i++) html += `<tr><td>${i}</td><td>item-${i}</td><td>${i * 1.5}</td></tr>`
  html += `</table><!--rows:${rows}--></body></html>`
  reply.type('text/html; charset=utf-8')
  return html
})

// Chunked streaming: write many ~1 KiB lines without buffering the whole body.
app.get('/stream', async (req, reply) => {
  const chunks = clampQuery(req.query.chunks, 100, 10000)
  const pad = 'x'.repeat(1000)
  reply.type('application/x-ndjson')
  return Readable.from(
    (function* () {
      for (let i = 0; i < chunks; i++) yield `{"seq":${i},"pad":"${pad}"}\n`
    })()
  )
})

// Async fan-out: launch M concurrent sleeping subtasks and await them all.
app.get('/fanout', async (req) => {
  const tasks = clampQuery(req.query.tasks, 10, 1000)
  const delay = clampQuery(req.query.delay, 5, 100)
  const results = await Promise.all(
    Array.from({ length: tasks }, (_, i) => new Promise((resolve) => setTimeout(() => resolve(i), delay)))
  )
  return { tasks, delay, sum: results.reduce((a, b) => a + b, 0) }
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await app.close()
    process.exit(0)
  })
}

try {
  await app.listen({ port: PORT, host: HOST })
} catch (err) {
  console.error(err)
  process.exit(1)
}
