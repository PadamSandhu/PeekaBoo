// Chunked streaming: GET /stream?chunks=N streams N ~1 KiB NDJSON lines via chunked
// transfer-encoding. Exercises the response write path / backpressure. CHUNKS/VUS via env.
// Real-world: LLM token streaming (SSE), server-sent event feeds (tickers, notifications),
// and large exports/downloads streamed row-by-row without buffering the whole body in memory.
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: Number(__ENV.VUS || 25),
  duration: __ENV.DURATION || '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
}

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/stream?chunks=${__ENV.CHUNKS || 100}`)
  check(res, { 'status is 200': (r) => r.status === 200 })
}
