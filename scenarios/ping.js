// Routing baseline: hits GET /ping, whose handler does no work. Isolates the raw
// overhead of the router, middleware stack, and HTTP layer. VUS via env (default 50).
// Real-world: API gateways / reverse proxies, k8s health & readiness probes, and
// high-QPS telemetry beacons (analytics pixels, IoT heartbeats) where per-request
// framework overhead is the entire cost.
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: Number(__ENV.VUS || 50),
  duration: __ENV.DURATION || '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
}

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/ping`)
  check(res, { 'status is 200': (r) => r.status === 200 })
}
