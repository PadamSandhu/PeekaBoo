// Pure CPU: GET /compute?n=N chains SHA-256 N times. CPU-bound, so it runs at fewer VUs
// (default 25) to avoid k6 itself starving the server for cores. N/VUS via env.
// Real-world: password hashing (bcrypt/argon2) on login, JWT/webhook-HMAC signing,
// media transforms (image resize, transcode), and inline ML scoring / fraud checks.
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: Number(__ENV.VUS || 25),
  duration: __ENV.DURATION || '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
}

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/compute?n=${__ENV.N || 5000}`)
  check(res, { 'status is 200': (r) => r.status === 200 })
}
