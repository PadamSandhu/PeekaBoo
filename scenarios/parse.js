// JSON deserialization + body parsing: POSTs an ITEMS-item array to /parse; the server
// reads, deserializes, and counts it. The payload is built once at init. ITEMS/VUS via env.
// Real-world: webhook receivers (Stripe/GitHub/Segment), bulk-import & batch-upload APIs,
// log/metrics/event ingestion pipelines, and mobile offline-sync pushing accumulated data.
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: Number(__ENV.VUS || 50),
  duration: __ENV.DURATION || '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
}

const count = Number(__ENV.ITEMS || 1000)
const payload = JSON.stringify({
  items: Array.from({ length: count }, (_, i) => ({
    id: i,
    name: `item-${i}`,
    price: i * 1.5,
    active: i % 2 === 0,
    tags: ['alpha', 'beta'],
  })),
})
const params = { headers: { 'Content-Type': 'application/json' } }

export default function () {
  const res = http.post(`${__ENV.BASE_URL}/parse`, payload, params)
  check(res, { 'status is 200': (r) => r.status === 200 })
}
