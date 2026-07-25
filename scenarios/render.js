// String building: GET /render?rows=N makes the server assemble an HTML table of N rows
// with its native string builder (not the JSON encoder). ROWS/VUS via env.
// Real-world: server-side-rendered web apps (Rails/Django/Spring MVC, htmx fragments),
// transactional email HTML, and generated reports/invoices (HTML, or HTML-to-PDF).
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: Number(__ENV.VUS || 50),
  duration: __ENV.DURATION || '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
}

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/render?rows=${__ENV.ROWS || 200}`)
  check(res, { 'status is 200': (r) => r.status === 200 })
}
