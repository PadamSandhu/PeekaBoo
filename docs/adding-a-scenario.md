# Adding a Scenario

A scenario is a k6 script that defines what load to send and at what concurrency. Adding one to PeekaBoo means it will run against every target (or a target you specify) and appear in the HTML report.

## Step 1 — Write the k6 script

Create `scenarios/<name>.js`. The simplest starting point is to copy an existing script:

```bash
cp scenarios/ping.js scenarios/mixed.js
```

A minimal script looks like this:

```js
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
```

### Rules you must follow

**Keep the `summaryTrendStats` line exactly as shown.** The report aggregator (`packages/report/src/aggregate.js`) reads the keys `p(95)` and `p(99)` from the k6 summary JSON. If you remove or rename those stats, those columns will be blank in the report.

**Use `__ENV.BASE_URL` for the server address.** The runner injects `BASE_URL=http://<service-name>:3000` so k6 reaches the server through the Docker network. Never hardcode a `localhost` address.

**Use `__ENV.DURATION` for the test duration.** The runner injects the warmup and measurement durations from `bench.config.yaml`. Never hardcode a duration in `options`.

### Injected environment variables

| Variable | Injected by | Description |
|----------|------------|-------------|
| `BASE_URL` | runner | `http://<service-name>:3000` — address of the server inside the Docker network |
| `DURATION` | runner | warmup or measurement duration from `bench.config.yaml` |

Any additional variables you reference in the script should be listed in `bench.config.yaml` under the scenario's `env:` block (see Step 2).

### VU count guidance

- **I/O-bound scenarios** (ping, serialize, parse): 50 VUs saturates most servers without generating so much load that k6 itself becomes the bottleneck.
- **CPU-bound scenarios** (compute): use fewer VUs (25) — each request holds a CPU core for longer, and high VU counts cause excessive context switching.
- For unusual workloads, start at 25 and watch `docker stats` to confirm the server is the bottleneck, not k6.

## Step 2 — Register the scenario in bench.config.yaml

Open `bench.config.yaml` and add an entry under `scenarios:`:

```yaml
scenarios:
  - name: ping
    env: { VUS: 50 }
  - name: serialize
    env: { VUS: 50, ITEMS: 1000 }
  - name: parse
    env: { VUS: 50, ITEMS: 1000 }
  - name: compute
    env: { VUS: 25, N: 5000 }
  - name: mixed          # <-- your new scenario
    env: { VUS: 40 }
```

The `name` field must match the filename (without `.js`) in `scenarios/`. Variables listed under `env:` are passed to k6 as `-e KEY=VALUE` flags — use them in your script via `__ENV.KEY`.

## Step 3 — Smoke test

```bash
pnpm bench --quick --scenario mixed
```

This runs the warmup (3 s) + measured (5 s) cycle against all four targets. Confirm:

- k6 exits with 0 failures
- A `results/<timestamp>/` directory was created
- The `results/<timestamp>/` directory contains a `<target>-mixed.summary.json` file for each target

Once the quick run passes, run the full benchmark:

```bash
pnpm bench --scenario mixed
pnpm report
```

## Full example — a "headers" scenario

Suppose you want to benchmark how each framework handles requests with many custom headers:

**`scenarios/headers.js`**

```js
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  vus: Number(__ENV.VUS || 50),
  duration: __ENV.DURATION || '30s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'] },
}

const count = Number(__ENV.HEADER_COUNT || 10)
const headers = Object.fromEntries(
  Array.from({ length: count }, (_, i) => [`x-custom-${i}`, `value-${i}`])
)

export default function () {
  const res = http.get(`${__ENV.BASE_URL}/ping`, { headers })
  check(res, { 'status is 200': (r) => r.status === 200 })
}
```

**`bench.config.yaml` addition:**

```yaml
  - name: headers
    env: { VUS: 50, HEADER_COUNT: 20 }
```

**Test:**

```bash
pnpm bench --quick --scenario headers
```
