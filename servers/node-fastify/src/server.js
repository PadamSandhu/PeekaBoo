import Fastify from 'fastify'
import { createHash } from 'node:crypto'

const app = Fastify({ logger: false, bodyLimit: 10 * 1024 * 1024 })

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

app.listen({ port: 3000, host: '0.0.0.0' })
