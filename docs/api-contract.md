# API Contract

Every server in PeekaBoo must implement this contract exactly. The endpoints are identical across all four implementations — that is the point.

**Executable source of truth:** `packages/bench/src/contract.js`

The contract checker runs automatically before each benchmark (`pnpm bench`) and can be invoked standalone:

```bash
pnpm contract              # checks all four targets
pnpm contract --target go-gin  # checks one target
```

---

## Common rules

- All responses use `Content-Type: application/json`, **except** `GET /render` (which returns `text/html; charset=utf-8`) and `GET /stream` (which returns a chunked `application/x-ndjson` body). These two are the documented non-JSON endpoints.
- For `GET` endpoints with numeric query parameters: missing, non-numeric, or negative values fall back to the documented default; `0` is valid; values above the documented maximum are clamped to the maximum.
- The body size limit for `POST /parse` is **10 MB** on all four servers. Note: integer prices (e.g. `i * 1.5` where `i = 0`) may serialize as `0` or `0.0` depending on the language — both are acceptable.

---

## Endpoints

### `GET /health`

Liveness probe. Used by the runner to detect when a container is ready (cold-start timing) and to verify the server is alive before benchmarking.

**Response — 200**

```json
{ "status": "ok" }
```

---

### `GET /ping`

Framework routing baseline. The handler does no meaningful work — it exists to measure the raw overhead of the router, middleware stack, and HTTP layer.

**Response — 200**

```json
{ "ok": true }
```

---

### `GET /json?items=N`

Serialization benchmark. The server generates an array of `N` items in memory and serializes them to JSON.

**Query parameter**

| Param | Type | Default | Maximum |
|-------|------|---------|---------|
| `items` | integer | 100 | 100 000 |

**Response — 200**

```json
{
  "count": 3,
  "items": [
    { "id": 0, "name": "item-0", "price": 0.0,  "active": true,  "tags": ["alpha", "beta"] },
    { "id": 1, "name": "item-1", "price": 1.5,  "active": false, "tags": ["alpha", "beta"] },
    { "id": 2, "name": "item-2", "price": 3.0,  "active": true,  "tags": ["alpha", "beta"] }
  ]
}
```

**Item object shape**

| Field | Type | Formula |
|-------|------|---------|
| `id` | integer | 0-based index `i` |
| `name` | string | `"item-<i>"` |
| `price` | float | `i * 1.5` |
| `active` | boolean | `i % 2 == 0` |
| `tags` | string[] | always `["alpha", "beta"]` |

The benchmark scenario uses `items=1000` (configurable via `ITEMS` in `bench.config.yaml`).

---

### `POST /parse`

Parsing benchmark. The server reads and deserializes the request body, then counts the items.

**Request**

```
Content-Type: application/json
Body size limit: 10 MB
```

```json
{ "items": [ { "id": 0 }, { "id": 1 } ] }
```

**Response — 200**

```json
{ "count": 2 }
```

**Response — 400** (when `items` is not an array)

```json
{ "error": "items must be an array" }
```

The benchmark scenario POSTs 1 000-item arrays (configurable via `ITEMS`).

---

### `GET /compute?n=N`

CPU benchmark. The server computes a chained SHA-256 hash and returns the result.

**Query parameter**

| Param | Type | Default | Maximum |
|-------|------|---------|---------|
| `n` | integer | 1 000 | 10 000 000 |

**Algorithm — chained SHA-256**

Starting from the UTF-8 bytes of the seed string `"peekaboo"`, apply SHA-256 `n` times in sequence, feeding each raw digest binary into the next iteration:

```
digest_0 = SHA256("peekaboo")   # raw bytes
digest_1 = SHA256(digest_0)     # raw bytes
...
digest_n = SHA256(digest_{n-1}) # raw bytes
result   = hex(digest_n)
```

The reference implementation (in Node.js) is in `packages/bench/src/contract.js`:

```js
export function chainedSha256(seed, n) {
  let digest = Buffer.from(seed)
  for (let i = 0; i < n; i++) digest = createHash('sha256').update(digest).digest()
  return digest.toString('hex')
}
```

**Response — 200**

```json
{ "n": 5000, "digest": "<64-char hex string>" }
```

The benchmark scenario uses `n=5000` (configurable via `N` in `bench.config.yaml`). Lower VUs (25 vs 50 for other scenarios) because this endpoint is intentionally CPU-bound.

---

### `GET /render?rows=N`

String-building benchmark. The server assembles an HTML `<table>` of `N` rows using the platform's native string builder (not the JSON encoder) and returns it as `text/html`. This exercises a serialization path distinct from `/json`: raw string concatenation and UTF-8 encoding without a structured encoder.

**Query parameter**

| Param | Type | Default | Maximum |
|-------|------|---------|---------|
| `rows` | integer | 50 | 5 000 |

**Response — 200** (`Content-Type: text/html; charset=utf-8`)

```html
<!doctype html><html><head><title>PeekaBoo</title></head><body><table><tr><td>0</td><td>item-0</td><td>0</td></tr>...</table><!--rows:N--></body></html>
```

Each row `i` is `<tr><td>{i}</td><td>item-{i}</td><td>{i*1.5}</td></tr>`. The document ends with the marker `<!--rows:N-->`, which the contract checker uses to assert completeness. The float cell (`i*1.5`) may render as `0` or `0.0` across languages — only the integer `id` cell and the row marker are asserted.

The benchmark scenario uses `rows=200` (configurable via `ROWS`).

---

### `GET /stream?chunks=N`

Streaming benchmark. The server writes `N` newline-delimited JSON lines (each ~1 KiB) to the response using **HTTP chunked transfer-encoding**, without buffering the whole body in memory. This exercises the response write path and backpressure — a subsystem no other scenario touches.

**Query parameter**

| Param | Type | Default | Maximum |
|-------|------|---------|---------|
| `chunks` | integer | 100 | 10 000 |

**Response — 200** (`Content-Type: application/x-ndjson`, chunked)

```
{"seq":0,"pad":"xxxx…(1000 chars)"}
{"seq":1,"pad":"xxxx…(1000 chars)"}
...
```

Exactly `chunks` lines, each terminated by `\n`. The contract checker asserts the line count.

The benchmark scenario uses `chunks=100` at 25 VUs (configurable via `CHUNKS`).

---

### `GET /fanout?tasks=M&delay=D`

Async concurrency benchmark. The server launches `M` concurrent subtasks — each sleeps `D` milliseconds (simulating `M` parallel I/O calls with no external service), awaits them all, and returns an aggregate. This measures the platform's async runtime and scheduler: event loop, goroutines, Tokio tasks, or Java virtual threads.

**Query parameters**

| Param | Type | Default | Maximum |
|-------|------|---------|---------|
| `tasks` | integer | 10 | 1 000 |
| `delay` | integer (ms) | 5 | 100 |

**Response — 200**

```json
{ "tasks": 5, "delay": 1, "sum": 10 }
```

`sum` is the deterministic reduction `0 + 1 + … + (M-1) = M*(M-1)/2` — each subtask returns its index and the handler sums them, so the result is verifiable regardless of completion order.

The benchmark scenario uses `tasks=20 delay=5` at 25 VUs (configurable via `TASKS`, `DELAY`). `delay` is kept at ≥5 ms to stay above per-platform timer resolution.

---

## Verification

The contract checker (`packages/bench/src/contract.js`) asserts:

1. `/health` returns `200` with `{ "status": "ok" }`
2. `/ping` returns `200` with `{ "ok": true }`
3. `/json?items=3` returns a correctly shaped item at index 1: `{ id: 1, name: "item-1", price: 1.5, active: false, tags: ["alpha", "beta"] }`
4. `POST /parse` with a 2-item array returns `{ "count": 2 }`
5. `POST /parse` with `items` as a string returns `400`
6. `/compute?n=5` returns the correct digest (computed locally and compared)
7. `/render?rows=3` returns `200` containing the `<!--rows:3-->` marker and the `<td>1</td>` row cell
8. `/stream?chunks=3` returns `200` with exactly 3 newline-delimited lines
9. `/fanout?tasks=5&delay=1` returns `200` with `{ "tasks": 5, "sum": 10 }`

All nine assertions must pass before a target participates in benchmarking.
