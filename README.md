# PeekaBoo

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25399113.svg)](https://doi.org/10.5281/zenodo.25399113)

A fair, reproducible HTTP performance comparison of four popular server frameworks — **Fastify** (Node.js), **Gin** (Go), **Axum** (Rust), and **Spring Boot** (Java) — and a toolkit for running your own comparisons.

Every server implements an identical API contract, runs inside an identical Docker resource envelope (2 CPUs, 512 MB), and is exercised by k6 running inside the same Docker network to eliminate host port-forward noise. The result is a set of latency, throughput, cold-start, and memory measurements that you can reproduce on your own hardware in under an hour.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/architecture-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/architecture-light.svg" />
  <img alt="PeekaBoo isolated Docker benchmark and reporting architecture" src="./docs/architecture-light.svg" />
</picture>

## Requirements

| Tool | Version | Notes |
|------|---------|-------|
| Docker Desktop (or Engine) | any recent | Required to build and run servers |
| Node.js | 20+ | Runs the CLI and report generator |
| pnpm | 9+ | `npm i -g pnpm` |

Go, Rust, and a JDK are **not** required — all server builds happen inside Docker.

## Quickstart

All commands must be run from the **repository root**. The CLI resolves `docker-compose.yml`, `results/`, and `scenarios/` relative to the current working directory.

```bash
git clone <repo-url> && cd PeekaBoo
pnpm install
pnpm build          # builds all four Docker images via Turborepo
pnpm contract       # verifies every server implements the identical API
pnpm bench --quick  # smoke run (~7 min); drop --quick for the full 30s runs
pnpm report         # renders charts + report.html from the latest run
```

`pnpm bench --quick` uses 3 s warmup / 5 s measurement per scenario per target. Omitting `--quick` uses 15 s / 30 s.

### Selective runs

```bash
pnpm bench --target rust-axum               # one target, all scenarios
pnpm bench --scenario ping                  # all targets, one scenario
pnpm bench --target go-gin --scenario ping  # one target, one scenario
pnpm bench --config path/to/bench.config.yaml  # custom config file
pnpm contract --target node-fastify         # contract check for one target
pnpm report results/2024-01-15T10-30-00     # report from a specific run dir
```

### CPU-cap variants (1 / 4 / 8)

Re-run the whole suite with every container capped to a different CPU budget (Go's `GOMAXPROCS` is matched each time) by layering an override file:

```bash
COMPOSE_FILE="docker-compose.yml:docker-compose.1cpu.yml" pnpm bench   # 1 CPU
COMPOSE_FILE="docker-compose.yml:docker-compose.4cpu.yml" pnpm bench   # 4 CPU
COMPOSE_FILE="docker-compose.yml:docker-compose.8cpu.yml" pnpm bench   # 8 CPU
```

All four targets get the same cap, so the comparison stays fair — it just adds hardware points next to the default 2-CPU results. `pnpm summary` turns these into a 1→8 scaling study (below).

## Endpoints at a glance

| Method | Path | What it stresses |
|--------|------|-----------------|
| `GET` | `/health` | Liveness check; used for cold-start timing |
| `GET` | `/ping` | Framework routing baseline — minimal work |
| `GET` | `/json?items=N` | JSON serialization at scale |
| `POST` | `/parse` | JSON deserialization + body parsing |
| `GET` | `/compute?n=N` | Pure CPU — chained SHA-256 hashing |
| `GET` | `/render?rows=N` | String building — HTML table assembly (non-JSON) |
| `GET` | `/stream?chunks=N` | Chunked streaming — response write path (non-JSON) |
| `GET` | `/fanout?tasks=M&delay=D` | Async concurrency — parallel sleeping subtasks |

Full contract details (defaults, maxes, response shapes, error cases): [docs/api-contract.md](docs/api-contract.md)

## Servers

| Target name | Language | Framework | Base image |
|-------------|----------|-----------|------------|
| `node-fastify` | Node.js 22 | Fastify 5 | node:22-alpine |
| `go-gin` | Go 1.23 | Gin 1.10 | golang:1.23-alpine |
| `rust-axum` | Rust 1.83 | Axum 0.7 | rust:1.83-alpine (LTO) |
| `java-spring` | Java 21 | Spring Boot 3.3.5 | eclipse-temurin:21-jdk-noble + Gradle 8.10 |

> **Apple Silicon note:** the official `gradle:8.10-jdk21` image triggers SIGILL on M-series chips. The Java server's Dockerfile installs a sha256-verified Gradle 8.10 binary directly into the build stage.

## Reading the results

`pnpm report` writes `results/<run>/report/report.html` plus a set of PNG charts. The key metrics:

- **RPS (requests/second):** raw throughput at the configured VU count. Higher is better, but compare within a scenario — VU counts differ between scenarios.
- **p95 / p99 latency:** the response time that 95% / 99% of requests fell under. p99 shows tail latency; frameworks with tight p95–p99 gaps handle load more consistently.
- **Cold start:** milliseconds from `docker compose up` to the first successful `/health` response. Includes JVM class loading, GC init, and framework startup.
- **Memory (idle / peak):** RSS sampled via `docker stats` at rest and during load. Rust and Go have near-zero idle overhead; the JVM pre-allocates.

### macOS Docker caveat

Docker on macOS runs inside a Linux VM. **Absolute numbers will be lower than Linux bare metal**, but the relative comparison across all four frameworks remains valid — they all run in the same VM under the same constraints.

## Interactive dashboard

For interactive exploration of benchmark runs, use the live dashboard:

```bash
pnpm dashboard
```

Open http://localhost:5173 in your browser. The dashboard automatically discovers every run in `results/` and provides:

- **Overview tab:** headline cards (RPS, p50/p95/p99 latency, memory) and metric bars across all scenarios and targets.
- **Scenarios tab:** drill down into individual scenarios with detailed charts and hover tooltips.
- **Memory & cold start tab:** dedicated views for startup time and memory (idle / peak).
- **Compare tab:** side-by-side comparison of two runs with a delta table showing absolute and percent changes.

All charts support language toggles (click a framework chip to hide/show it) and a metric switcher to view Requests/sec, p50/p95/p99 latency, or memory. Every chart has an **Export PNG** button that downloads a 2× resolution image for reports or presentations.

The dashboard runs entirely on your machine and requires only Node and pnpm — no Docker or additional build steps. You can browse historical runs without re-running benchmarks, and quickly compare results across configurations. Views are reflected in the URL, so a specific run/tab/metric is shareable, and the Compare delta table has an **Export CSV** button.

![Interactive benchmark dashboard](docs/demo.gif)

### Live metrics with Grafana

To watch a load test unfold in real time, run the bench with `--live`:

```bash
pnpm bench:live --quick --target go-gin --scenario ping
```

This starts an opt-in Prometheus + Grafana stack (the Docker Compose `monitoring` profile) alongside the run and streams k6 metrics to it. Open **http://localhost:3000** and pick the *PeekaBoo — k6 load test (live)* dashboard for live RPS, p95/p99 latency, VU count, and error rate. A normal `pnpm bench` never starts this stack, and the committed results pipeline (`--summary-export`) is unaffected. Tear it down when done:

```bash
docker compose --profile monitoring down
```

## Published dashboard (GitHub Pages)

The dashboard is published as a static site on every push to `main`: **https://padamsandhu.github.io/PeekaBoo/**

CI only builds and deploys — it never runs Docker or benchmarks, because shared CI runners are not comparable across languages. The published numbers come from committed runs: the demo `results/sample`, plus any curated runs you commit under `results/published/<run-id>/`. To publish your own machine's numbers, run the bench locally, copy the run directory into `results/published/`, and push.

> One-time setup: in the repo **Settings → Pages**, set **Source** to **GitHub Actions**.

## Sample results

**Run details**

| | |
|---|---|
| Machine | Apple M4 Max (Mac16,6) · 14 cores = 10 performance + 4 efficiency · 36 GB RAM · arm64 |
| OS / Docker | macOS 15.7 · Docker Desktop (runs in an Apple Virtualization VM) |
| Per-container limits | **2 CPUs · 512 MB**, identical for every target |
| Load generator | k6 0.54.0, run **inside** the Docker network (no host port-forward hop) |
| Per scenario | 15 s warmup (discarded) + 30 s measured, one target at a time |
| Runtimes | Node 22 · Go 1.23 · Rust 1.83 · Java 21 (Temurin) |
| Date | 2026-07-25 |

> macOS runs Docker inside a VM, so absolute numbers sit below Linux bare metal — but all four targets run under the same VM and the same caps, so the **relative** comparison holds. Full fairness rules (resource caps, warmup rationale, every non-default setting) are in [docs/methodology.md](docs/methodology.md).

One chart per scenario, bars sorted fastest→slowest on a linear scale. Each workload stresses a different subsystem:

### `ping` — request floor
Trivial `{ok:true}` handler: raw routing + JSON-encode overhead, nothing else.

![ping throughput](results/sample/report/scenario-ping.png)

### `serialize` — JSON encoder
Encode a 1,000-item array to JSON via each framework's serializer.

![serialize throughput](results/sample/report/scenario-serialize.png)

### `parse` — JSON parser + allocator
Deserialize and count a 1,000-item JSON request body (allocation-heavy).

![parse throughput](results/sample/report/scenario-parse.png)

### `compute` — CPU-bound (SHA-256)
5,000 chained SHA-256 hashes — uses the CPU's hardware SHA where the runtime exposes it. (Node is single-event-loop by design, so it uses one core here.)

![compute throughput](results/sample/report/scenario-compute.png)

### `render` — string building
Assemble a 200-row HTML table with the native string builder (not the JSON encoder).

![render throughput](results/sample/report/scenario-render.png)

### `stream` — chunked response
Flush 100 × ~1 KiB chunks without buffering the whole body (`http.Flusher` / `StreamingResponseBody` / `ReceiverStream` / Node streams).

![stream throughput](results/sample/report/scenario-stream.png)

### `fanout` — async concurrency
Launch 20 concurrent 5 ms async tasks and await them all — the event loop / goroutines / Tokio / virtual threads.

![fanout throughput](results/sample/report/scenario-fanout.png)

### Cold start & idle memory

![Cold-start time and idle memory per target](results/sample/report/startup.png)

> **p95 / p99 latency, memory-under-load, and the sortable raw table** live in the interactive dashboard and the generated HTML report. Regenerate locally with `pnpm report results/sample`, then open `results/sample/report/report.html`. (That writes into the committed sample dir; to avoid dirtying git: `cp -r results/sample /tmp/peekaboo-sample && pnpm report /tmp/peekaboo-sample`.)

## Full summary (all runs on one page)

`pnpm summary` aggregates every committed run into one self-contained page — [`results/summary.html`](results/summary.html) — covering the machine spec, the Rust fairness-fix before/after, the per-scenario framework comparison, and a **1→8 CPU scaling study** (throughput-vs-cores curves: Node stays flat, the others climb).

```bash
pnpm summary   # regenerate results/summary.html from results/sample + results/published/
```

## Going further

- [docs/methodology.md](docs/methodology.md) — how fairness is enforced, k6 setup, warmup rationale, known caveats
- [docs/adding-a-scenario.md](docs/adding-a-scenario.md) — add a new k6 workload (e.g., file upload, WebSocket, mixed)
- [docs/adding-a-language.md](docs/adding-a-language.md) — add a new server implementation in any language

## Project layout

```
PeekaBoo/
├── servers/
│   ├── node-fastify/   Fastify server + Dockerfile
│   ├── go-gin/         Gin server + Dockerfile
│   ├── rust-axum/      Axum server + Dockerfile
│   └── java-spring/    Spring Boot server + Dockerfile
├── scenarios/          k6 scripts (ping, serialize, parse, compute, render, stream, fanout)
├── packages/
│   ├── bench/          Orchestrator: config, docker lifecycle, k6 runner, CLI
│   ├── report/         Aggregator, chart renderer, report.html + cross-run summary.html
│   └── dashboard/      Interactive React dashboard (also the GitHub Pages site)
├── monitoring/         Prometheus + Grafana config for the live (--live) stack
├── docs/               Guides and reference
├── .github/workflows/  GitHub Pages deploy (build-only, no benchmarks)
├── bench.config.yaml   Targets, scenarios, timing settings
├── docker-compose.yml  Service definitions with pinned resource limits
└── docker-compose.{1,4,8}cpu.yml  Overrides to run every target under a 1/4/8-CPU cap
```
