import { createHash } from 'node:crypto'
import assert from 'node:assert'

export function chainedSha256(seed, n) {
  let digest = Buffer.from(seed)
  for (let i = 0; i < n; i++) digest = createHash('sha256').update(digest).digest()
  return digest.toString('hex')
}

async function getJson(baseUrl, path) {
  const res = await fetch(baseUrl + path)
  return { status: res.status, body: await res.json() }
}

async function postJson(baseUrl, path, payload) {
  const res = await fetch(baseUrl + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return { status: res.status, body: await res.json() }
}

async function getText(baseUrl, path) {
  const res = await fetch(baseUrl + path)
  return { status: res.status, body: await res.text() }
}

export async function verifyContract(baseUrl) {
  const health = await getJson(baseUrl, '/health')
  assert.equal(health.status, 200, '/health status')
  assert.equal(health.body.status, 'ok', '/health body')

  const ping = await getJson(baseUrl, '/ping')
  assert.equal(ping.status, 200, '/ping status')
  assert.deepEqual(ping.body, { ok: true }, '/ping body')

  const json = await getJson(baseUrl, '/json?items=3')
  assert.equal(json.status, 200, '/json status')
  assert.equal(json.body.count, 3, '/json count')
  assert.deepEqual(
    json.body.items[1],
    { id: 1, name: 'item-1', price: 1.5, active: false, tags: ['alpha', 'beta'] },
    '/json item shape'
  )

  const parsed = await postJson(baseUrl, '/parse', { items: [{ id: 0 }, { id: 1 }] })
  assert.equal(parsed.status, 200, '/parse status')
  assert.equal(parsed.body.count, 2, '/parse count')

  const bad = await postJson(baseUrl, '/parse', { items: 'nope' })
  assert.equal(bad.status, 400, '/parse non-array must 400')

  const compute = await getJson(baseUrl, '/compute?n=5')
  assert.equal(compute.status, 200, '/compute status')
  assert.equal(compute.body.n, 5, '/compute n echo')
  assert.equal(compute.body.digest, chainedSha256('peekaboo', 5), '/compute digest')

  const render = await getText(baseUrl, '/render?rows=3')
  assert.equal(render.status, 200, '/render status')
  assert.ok(render.body.includes('<!--rows:3-->'), '/render row marker')
  assert.ok(render.body.includes('<td>1</td>'), '/render row content')

  const stream = await getText(baseUrl, '/stream?chunks=3')
  assert.equal(stream.status, 200, '/stream status')
  assert.equal(stream.body.trim().split('\n').length, 3, '/stream chunk count')

  const fanout = await getJson(baseUrl, '/fanout?tasks=5&delay=1')
  assert.equal(fanout.status, 200, '/fanout status')
  assert.equal(fanout.body.tasks, 5, '/fanout tasks echo')
  assert.equal(fanout.body.sum, 10, '/fanout deterministic sum')
}
