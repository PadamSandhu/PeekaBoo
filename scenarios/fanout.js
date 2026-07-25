// Async concurrency: GET /fanout?tasks=M&delay=D launches M parallel sleeping subtasks
// and awaits them all — measures the async runtime/scheduler. TASKS/DELAY/VUS via env.
// Real-world: API-aggregation / BFF layers assembling a screen from many microservices,
// checkout orchestration (inventory + pricing + tax + payment in parallel), and
// scatter-gather search fanning one request out to many backends before merging.
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: Number(__ENV.VUS || 25),
  duration: __ENV.DURATION || '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
}

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/fanout?tasks=${__ENV.TASKS || 20}&delay=${__ENV.DELAY || 5}`)
  check(res, { 'status is 200': (r) => r.status === 200 })
}
