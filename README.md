# PeekaBoo

A fair, reproducible HTTP performance comparison of four popular server frameworks — **Fastify** (Node.js), **Gin** (Go), **Axum** (Rust), and **Spring Boot** (Java) — and a toolkit for running your own comparisons.

Every server implements an identical API contract, runs inside an identical Docker resource envelope (2 CPUs, 512 MB), and is exercised by k6 running inside the same Docker network to eliminate host port-forward noise. The result is a set of latency, throughput, cold-start, and memory measurements that you can reproduce on your own hardware in under an hour.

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

## Endpoints at a glance

| Method | Path | What it stresses |
|--------|------|-----------------|
| `GET` | `/health` | Liveness check; used for cold-start timing |
| `GET` | `/ping` | Framework routing baseline — minimal work |
| `GET` | `/json?items=N` | JSON serialization at scale |
| `POST` | `/parse` | JSON deserialization + body parsing |
| `GET` | `/compute?n=N` | Pure CPU — chained SHA-256 hashing |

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

The dashboard runs entirely on your machine and requires only Node and pnpm — no Docker or additional build steps. You can browse historical runs without re-running benchmarks, and quickly compare results across configurations.

## Sample results

These charts are from a **quick-mode run** (3 s warmup, 5 s load) on an Apple M4 Max MacBook with Docker Desktop (Apple Silicon). Absolute numbers reflect the macOS VM overhead — run the full bench yourself for bare-metal figures.

### Requests per second

![RPS by target and scenario](results/sample/report/rps.png)

### Latency p95 (ms)

![p95 latency by target and scenario](results/sample/report/latency-p95.png)

### Cold-start time (ms)

![Cold-start time per target](results/sample/report/startup.png)

> For the full interactive report (p99 latency, memory, sortable table) run `pnpm report results/sample` and open `results/sample/report/report.html`. Note: running `pnpm report results/sample` writes files inside the committed sample directory. To avoid dirtying git, use: `cp -r results/sample /tmp/peekaboo-sample && pnpm report /tmp/peekaboo-sample`.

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
├── scenarios/          k6 scripts (ping, serialize, parse, compute)
├── packages/
│   ├── bench/          Orchestrator: config, docker lifecycle, k6 runner, CLI
│   └── report/         Aggregator, chart renderer, HTML report generator
├── docs/               Guides and reference
├── bench.config.yaml   Targets, scenarios, timing settings
└── docker-compose.yml  Service definitions with pinned resource limits
```
