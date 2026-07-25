# Methodology

This document explains how PeekaBoo enforces fairness, what it measures, and what the known limitations are. Read this before drawing conclusions from results.

## Resource limits — identical for every target

Each server container runs with a hard cap applied in `docker-compose.yml`:

```yaml
x-limits: &limits
  cpus: 2
  mem_limit: 512m
```

Every service block references this anchor with `<<: *limits`. No target gets more CPU or memory than another. If a container tries to exceed the memory limit, the kernel OOM-kills it — which shows up as a failed run, not a misleading measurement.

## One target at a time

The orchestrator starts one server, runs all scenarios against it, then stops it before starting the next. This ensures:

- The two CPUs are never shared between competing server processes.
- k6's load does not artificially slow down a concurrent server.
- Memory numbers are for one server at a time, not the whole compose stack.

## k6 inside the Docker network

k6 runs as a container on the `peekaboo_benchnet` Docker network, addressing each server by its compose service name (e.g., `http://node-fastify:3000`). It does **not** go through the host's port-forward (`localhost:3001`).

Why this matters: host port forwarding on macOS adds a userspace proxy hop. Running k6 inside the network removes that hop and reduces the variance introduced by Docker Desktop's networking layer. All four targets are measured under the same conditions.

## Warmup run before every measurement

For each scenario/target pair, the runner executes two k6 runs:

1. **Warmup** — `settings.warmup` duration (default 15 s, quick mode 3 s). Results are discarded.
2. **Measured** — `settings.duration` duration (default 30 s, quick mode 5 s). Results are saved.

The warmup phase is particularly important for Spring Boot. The JVM takes several seconds to JIT-compile hot paths, load classes, and reach steady-state throughput. Without a warmup, the first seconds of measurement would reflect startup overhead rather than production-level performance. The warmup phase is intentional — it gives the JVM (and every other target) a chance to reach steady state before numbers are recorded.

## Release builds

Each server is compiled with production optimizations:

| Target | Optimization flags |
|--------|--------------------|
| `node-fastify` | `NODE_ENV=production` |
| `go-gin` | `-ldflags "-s -w"` (strip debug info and symbol table) |
| `rust-axum` | `--release` + LTO (link-time optimization) via `rust:1.83-alpine` |
| `java-spring` | `-XX:MaxRAMPercentage=75` (JVM heap cap at 75% of container limit) |

Rust's LTO pass merges codegen units across crates for maximum inlining — this produces significantly better numbers than a plain `--release` build for a server workload.

## What is measured

### Cold start

Time from the container start command to the first successful `/health` response, polled in a tight loop. The timer starts immediately before `docker compose up` is called, so it includes both the time Docker takes to start the container and the time the server process takes to become ready. This includes:

- Container start
- Runtime init (JVM class loading, GC threads, Go runtime, Node.js V8 init)
- Framework setup (route registration, middleware, connection pools)
- First successful HTTP response

### Idle memory

A single `docker stats` sample taken after the server is healthy but before any load is applied. This is the baseline RSS with no concurrent requests.

### Under-load memory

`docker stats` is sampled every 1 second throughout the measured k6 run. The maximum observed value (`maxMemMB`) appears in the report. This reflects peak heap usage under concurrent load.

### Throughput (RPS)

k6's `http_reqs` counter divided by the measurement duration. Reported at the configured VU count — see `bench.config.yaml` for per-scenario VU values.

### Latency percentiles

k6 records `http_req_duration` for every request. The report shows `avg`, `med` (p50), `p95`, and `p99`. The `summaryTrendStats` line in each scenario script controls exactly which percentiles are exported.

## Scenario design and fairness exclusions

PeekaBoo's scenarios are chosen so no result is decided by a third-party dependency. Every server implements each scenario with its language's **standard library / platform primitives** — the same principle behind the single shared API contract.

Three otherwise-attractive "real-world" scenarios were **deliberately excluded** because they cannot be built fairly across these four languages:

| Excluded scenario | Node | Go | Java | Rust | Verdict |
|-------------------|------|----|------|------|---------|
| gzip/deflate compression | `zlib` | `compress/gzip` | `java.util.zip` | **not in std** | Rust would need a crate (`flate2`) the others get for free |
| base64 encode/decode | `Buffer` | `encoding/base64` | `java.util.Base64` | **not in std** | same dependency asymmetry |
| regex-heavy text | `RegExp` | `regexp` (RE2) | `java.util.regex` | **not in std** | dependency asymmetry **and** compares regex-engine classes, not languages |

Including any of these would make the benchmark a proxy for a crate choice rather than a language/runtime comparison. The three scenarios that ship (`/render`, `/stream`, `/fanout`) all have first-class standard-library support in every target.

**Async fan-out (`/fanout`) measures the async model as much as the language.** Node uses the event loop (`Promise.all` + `setTimeout`), Go uses goroutines + `WaitGroup`, Rust uses Tokio's `JoinSet` + `tokio::time::sleep`, and Java uses Java 21 virtual threads. `delay` is held at ≥5 ms so per-platform timer resolution stays negligible relative to the sleep.

**Streaming (`/stream`) uses runtime-level primitives, not third-party utilities.** Node's `stream`, Go's `http.Flusher`, and Java's `StreamingResponseBody` are platform features. Rust's equivalent uses `tokio-stream`'s `ReceiverStream`, which is part of the async runtime already under test — analogous to Node's event loop or the servlet container, not an algorithm library.

## Pinned versions

All tool versions are pinned to ensure reproducibility across machines and over time:

| Tool | Version |
|------|---------|
| k6 | `grafana/k6:0.54.0` |
| Node.js | 22 (node:22-alpine) |
| Go | 1.23 (golang:1.23-alpine) |
| Rust | 1.83 (rust:1.83-alpine) |
| Java | 21 (eclipse-temurin:21-jdk-noble) |
| Gradle | 8.10 (sha256-verified binary) |

## run-meta.json

Every run directory contains a `run-meta.json` recording the conditions under which the run happened:

```json
{
  "startedAt": "2024-01-15T10:30:00.000Z",
  "quick": false,
  "machine": {
    "platform": "darwin 24.6.0",
    "arch": "arm64",
    "cpus": 12,
    "cpuModel": "Apple M3 Pro",
    "totalMemGB": 36
  },
  "dockerVersion": "Docker version 27.3.1, build ce12230",
  "settings": { "warmup": "15s", "duration": "30s" },
  "note": "On macOS, Docker runs in a VM: absolute numbers are lower than Linux bare metal, but the comparison across languages remains fair."
}
```

When sharing results, include this file so readers understand the hardware context.

## Known caveats

### macOS Docker VM

Docker on macOS runs inside a Linux VM (Apple Virtualization Framework or QEMU depending on the Docker Desktop version). The VM adds overhead for:

- CPU context switches crossing the VM boundary
- Network I/O between the k6 container and the server container
- Memory accounting

**Absolute numbers will be lower than on Linux bare metal.** On a comparable Linux machine running Docker natively, throughput will be higher and latency lower. However, the relative ranking across frameworks remains valid — all four servers run inside the same VM under the same constraints.

### Laptop thermal throttling

A full benchmark run (`pnpm bench`, no `--quick`) takes roughly ~15–20 minutes. Sustained CPU load at 2 vCPUs per container for that duration will cause a laptop to throttle, especially on battery. For results you intend to share:

- Run on mains power.
- Close other applications (especially browsers, Slack, and anything that does periodic CPU work).
- Let the machine cool down between runs if you are comparing two configurations.

### k6 container competing for host CPU

k6 itself consumes CPU to generate load and track statistics. It runs as a Docker container on the same host as the server under test. On a machine with few cores, k6's CPU use can starve the server container.

The `compute` scenario runs at 25 VUs instead of 50 to reduce this effect — CPU-bound responses take longer, so fewer concurrent VUs are needed to saturate the server. If you see k6 consuming more CPU than the server in `docker stats`, reduce VUs in `bench.config.yaml`.

### Node.js single event loop

Node.js runs a single event-loop process with no cluster mode. On a compute-bound scenario it can use at most 1 of the 2 allocated CPUs by design — the second CPU sits idle. This is a deliberate choice: single-threaded event-loop performance is the core of the Node story, and adding cluster mode would make it a different program. The compute scenario results reflect that constraint accurately; it is part of the story being taught.

### JVM first-run behavior

Even with the warmup phase, the first full benchmark run after a fresh `pnpm build` may show slightly different Spring Boot numbers than subsequent runs because the JVM's profile-guided optimizations accumulate over time. For representative JVM numbers, consider running the benchmark twice and using the second result.

## Framework defaults we explicitly changed (and why)

Some framework/runtime defaults create unfair asymmetries. The following table documents every non-default setting we applied and the reason.

| Setting | Target | Default | Changed to | Why |
|---------|--------|---------|------------|-----|
| `GOMAXPROCS` | `go-gin` | host CPU count | `2` | Go 1.23's runtime is not cgroup-aware and sizes its thread pool to all host CPUs, not the 2 CPUs the container is limited to. |
| `server.tomcat.max-keep-alive-requests` | `java-spring` | `100` | `-1` (unlimited) | Tomcat closes keep-alive connections after 100 requests by default, causing connection churn that the other servers do not experience. |
| `-XX:MaxRAMPercentage` | `java-spring` | 25% | `75` | The JVM's default heap cap is far below the container's 512 MB limit; without this flag the JVM would run with ~128 MB heap inside a 512 MB container. |
| `NODE_ENV` | `node-fastify` | unset | `production` | Fastify and its middleware enable development-mode logging and checks when `NODE_ENV` is not `production`, which adds overhead not present in production deployments. |
| `sha2` `asm` feature | `rust-axum` | software SHA on aarch64 | `features = ["asm"]` (hardware SHA) | RustCrypto's `sha2` 0.10 only compiles the aarch64 hardware-SHA-extension path when the `asm` feature is enabled — otherwise it silently falls back to a pure-software backend. Go (`crypto/sha256`) and Java (`MessageDigest`) both auto-detect and use the CPU's SHA instructions at runtime; without this feature Rust was the lone target running software SHA on the `compute` scenario. Enabling it restores parity (output digests are byte-identical). |
| Global allocator (`mimalloc`) | `rust-axum` | musl `malloc` | `mimalloc` via `#[global_allocator]` | Rust is the only target built against musl libc, whose default allocator is markedly slower under allocation churn (e.g. deserializing a 1000-item JSON body). Go, Node (V8), and the JVM all ship their own allocators and never touch musl `malloc`. Linking mimalloc gives Rust a comparable production allocator **without changing the base image** (the binary grows a few hundred KB; the image stays the same alpine size class), restoring parity on allocation-heavy scenarios (`parse`, `serialize`, `render`, `stream`). |
| Body limit on `POST /parse` | all four | varies | 10 MB | Axum and Fastify enforce 10 MB by default or by explicit config; Gin and Spring required explicit enforcement to match. |
| Graceful shutdown | all four | none (SIGKILL after 5 s) | drain on SIGTERM/SIGINT | Servers were previously SIGKILLed 5 s after `docker compose stop`. Each now traps SIGTERM/SIGINT and drains in-flight requests (Fastify `app.close`, Go `http.Server.Shutdown`, axum `with_graceful_shutdown`, Spring `server.shutdown=graceful`). Teardown only — the measured request path is unchanged. |
| `PORT` / `HOST` / body limit | all four | hardcoded | env-overridable | Read from env at startup with the previous hardcoded values as defaults, so fairness is unchanged; makes each server runnable outside the compose stack. |
