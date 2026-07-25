// JSON serialization: GET /json?items=N makes the server build an N-item array and
// encode it to JSON. Stresses the JSON encoder and allocation. ITEMS/VUS via env.
// Real-world: list/search/feed endpoints and public REST/GraphQL APIs, data-export &
// reporting responses, autocomplete results, and BI/dashboard backends shipping big arrays.
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: Number(__ENV.VUS || 50),
  duration: __ENV.DURATION || '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
}

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/json?items=${__ENV.ITEMS || 1000}`)
  check(res, { 'status is 200': (r) => r.status === 200 })
}
