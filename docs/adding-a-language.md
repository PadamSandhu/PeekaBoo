# Adding a Language

PeekaBoo is designed to accept any language or framework that can serve HTTP on port 3000 inside a Docker container. This guide walks through adding a new target from scratch.

You do **not** need to install anything beyond Docker, Node.js, and pnpm — the new server builds entirely inside Docker.

## Overview

1. Create `servers/<name>/` with a Dockerfile implementing the API contract
2. Add a `package.json` wrapper so Turborepo can build the image
3. Add a service block to `docker-compose.yml`
4. Register the target in `bench.config.yaml`
5. Validate with `pnpm contract --target <name>`

---

## Step 1 — Implement the server

Create `servers/<name>/` and add a Dockerfile. The server must:

- Listen on **port 3000** inside the container (the compose file maps this to a host port)
- Implement all five endpoints defined in [docs/api-contract.md](api-contract.md) exactly
- Enforce a **10 MB body limit** on `POST /parse`
- Return `400 {"error":"items must be an array"}` when `items` is not an array
- Apply parameter clamping for `/json` and `/compute` (missing/invalid/negative → default; 0 valid; above max → cap at max)

The contract checker will verify all of this automatically.

**Example — Python (FastAPI)**

```
servers/python-fastapi/
├── Dockerfile
├── main.py
└── requirements.txt
```

```dockerfile
# servers/python-fastapi/Dockerfile
FROM python:3.13-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py .
EXPOSE 3000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "3000", "--workers", "1"]
```

Keep your Dockerfile focused: multi-stage builds are fine and often improve image size, but are not required.

---

## Step 2 — Add a package.json wrapper

Turborepo discovers build tasks through `package.json` files. Create `servers/<name>/package.json`:

```json
{
  "name": "@peekaboo/python-fastapi",
  "version": "0.1.0",
  "scripts": {
    "build": "docker build -t peekaboo/python-fastapi ."
  }
}
```

The `build` script must produce an image tagged `peekaboo/<name>`. Turborepo runs this as part of `pnpm build` from the repo root.

---

## Step 3 — Add the compose service

Open `docker-compose.yml` and add a service block. Three things are required:

1. Reference the `<<: *limits` anchor — this applies the identical 2 CPU / 512 MB cap
2. Use the next free host port (existing: 3001–3004; the next is 3005)
3. Join the `benchnet` network so k6 can reach the server by service name

The compose-internal key `benchnet` is exposed externally as `peekaboo_benchnet` — that's the name the k6 runner attaches to; you don't need to change either.

```yaml
  python-fastapi:
    build: ./servers/python-fastapi
    image: peekaboo/python-fastapi
    <<: *limits
    ports: ["3005:3000"]
    networks: [benchnet]
```

The full updated `docker-compose.yml` services section will look like:

```yaml
services:
  node-fastify:
    build: ./servers/node-fastify
    image: peekaboo/node-fastify
    <<: *limits
    ports: ["3001:3000"]
    networks: [benchnet]

  go-gin:
    build: ./servers/go-gin
    image: peekaboo/go-gin
    <<: *limits
    ports: ["3002:3000"]
    networks: [benchnet]

  rust-axum:
    build: ./servers/rust-axum
    image: peekaboo/rust-axum
    <<: *limits
    ports: ["3003:3000"]
    networks: [benchnet]

  java-spring:
    build: ./servers/java-spring
    image: peekaboo/java-spring
    <<: *limits
    ports: ["3004:3000"]
    networks: [benchnet]

  python-fastapi:                          # <-- new service
    build: ./servers/python-fastapi
    image: peekaboo/python-fastapi
    <<: *limits
    ports: ["3005:3000"]
    networks: [benchnet]
```

**Do not skip the `<<: *limits` anchor.** Omitting it gives your server more resources than the others, which makes the comparison unfair.

---

## Step 4 — Register in bench.config.yaml

Add the new target to `bench.config.yaml`:

```yaml
targets:
  - name: node-fastify
    port: 3001
  - name: go-gin
    port: 3002
  - name: rust-axum
    port: 3003
  - name: java-spring
    port: 3004
  - name: python-fastapi   # <-- new target
    port: 3005
```

The `name` must exactly match the compose service name. The `port` must match the host-side port you assigned in `docker-compose.yml`.

---

## Step 5 — Build and validate

```bash
pnpm build --filter @peekaboo/python-fastapi   # build just the new image
pnpm contract --target python-fastapi           # run the six contract assertions
```

If the contract check passes, run a quick benchmark:

```bash
pnpm bench --quick --target python-fastapi
pnpm report
```

A full run:

```bash
pnpm bench --target python-fastapi
```

---

## Contract checklist

Before submitting a new language implementation, confirm:

- [ ] `GET /health` returns `200 {"status":"ok"}`
- [ ] `GET /ping` returns `200 {"ok":true}`
- [ ] `GET /json?items=3` returns the correct item at index 1: `{"id":1,"name":"item-1","price":1.5,"active":false,"tags":["alpha","beta"]}`
- [ ] `POST /parse` with a 2-item array returns `200 {"count":2}`
- [ ] `POST /parse` with `{"items":"nope"}` returns `400 {"error":"items must be an array"}`
- [ ] `GET /compute?n=5` returns the correct digest (verified against the reference implementation)
- [ ] Parameter clamping works: missing/invalid/negative → default; 0 valid; above max → capped
- [ ] Body limit is enforced: `POST /parse` with a >10 MB body returns an error (4xx or 5xx)

`pnpm contract --target <name>` checks the first six items automatically. Test the body limit manually:

```bash
# generate ~12 MB of JSON
python3 -c "import json,sys; sys.stdout.write(json.dumps({'items': list(range(1500000))}))" > /tmp/big.json
curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:3005/parse \
  -H 'content-type: application/json' --data-binary @/tmp/big.json
# expect 413 or similar (not 200)
```

---

## Tips

- **Hot reload during development:** mount your source into the container with a `docker run -v` command while iterating; switch to a clean multi-stage build for the final Dockerfile.
- **Matching the JVM note:** if your runtime has a warmup story similar to the JVM (e.g., PyPy, GraalVM), document it in a comment in your Dockerfile and mention it when sharing results.
- **Build time:** long build times (Rust, Java) are fine — they only happen once per `pnpm build`. The benchmark itself uses pre-built images.
