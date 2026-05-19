# API Rate Limiting Platform

A distributed rate-limiting and abuse-detection platform built with Node.js, TypeScript, MySQL, Redis, Nginx, Docker, Prometheus, and Grafana.

Enforces **per-user, per-API-key, and per-IP quotas** with versioned policies, dynamic updates, and instant rollback — all propagated across services within milliseconds.

---

## Tech Stack

| Concern | Technology |
|---|---|
| Services | Node.js 20 + TypeScript |
| Rate-limit counters | Redis 7 — atomic `INCR`/`EXPIRE` fixed-window counters |
| Policy store | MySQL 8 — versioned policy history |
| Reverse proxy | Nginx |
| Metrics collection | Prometheus |
| Observability | Grafana (auto-provisioned dashboard) |
| Packaging | Docker + Docker Compose |

---

## Architecture

```
                        ┌─────────────────────────────────────────┐
                        │            Docker Compose Network        │
                        │                                          │
 Client ──► Nginx :80   │   Routes:                               │
              │         │   /api/*    → Gateway :3000             │
              │         │   /admin/*  → Policy API :3001          │
              │         │                                          │
              ├──────────────────────────────────────────────┐    │
              │         │                                     │    │
              ▼         │                                     ▼    │
         Gateway :3000  │                          Policy API :3001│
              │         │   ┌── in-memory policy cache (TTL 30s)  │
              │  checks  │   │   invalidated via Redis pub/sub     │
              ├─────────────► Redis :6379                     │    │
              │         │   │   INCR/EXPIRE counters          │    │
              │  reads   │   └── policy:invalidate channel ───┘    │
              ├─────────────► MySQL :3306                          │
              │         │       policies + version history         │
              │  proxies │                                          │
              └─────────────► Mock Backend :3002                   │
                        │       (swap for your real service)       │
                        │                                          │
         Prometheus :9090 ◄── scrapes /metrics from Gateway       │
         Grafana    :3030 ──► reads from Prometheus               │
                        └─────────────────────────────────────────┘
```

---

## Quick Start

```bash
git clone <this-repo>
cd rate-limiter
docker compose up --build
```

MySQL takes ~30 seconds on first boot. Services wait for its healthcheck automatically.

| URL | What |
|---|---|
| `http://localhost/api/users` | Rate-limited API (through Nginx → Gateway) |
| `http://localhost:3001/policies` | Policy management REST API |
| `http://localhost:3030` | Grafana dashboards — **admin / admin** |
| `http://localhost:9090` | Prometheus |

---

## How Rate Limiting Works

### Subject identification (priority order)

Every incoming request is classified by the first matching rule:

| Priority | Header | Subject type |
|---|---|---|
| 1 | `X-Api-Key: <value>` | `api_key` |
| 2 | `X-User-Id: <value>` | `user` |
| 3 | Client IP | `ip` |

### Policy matching

All active policies are checked against the request's subject type, subject value, and path. The **highest-priority** matching policy wins.

### Fixed-window counter (Redis)

```
INCR  rl:{policy_id}:{subject_type}:{subject_value}
                       ↑ atomic, no race condition
EXPIRE key windowSeconds   ← only on first request (count == 1)
```

`INCR` is atomic in Redis — no two requests ever read the same pre-increment value. The window resets when the key expires. This avoids the complexity of Lua scripting while still being race-condition-free.

> **Trade-off vs sliding window:** a burst at the end of one window + start of the next can momentarily allow up to 2× the per-window limit. For most APIs this is acceptable. To enforce strict per-second limits, replace `checkSlidingWindow` in [services/gateway/src/services/slidingWindow.ts](services/gateway/src/services/slidingWindow.ts) with a sorted-set sliding window.

### Rate-limit response headers

Every response includes:

```http
X-RateLimit-Policy:    Standard User
X-RateLimit-Limit:     200
X-RateLimit-Remaining: 197
X-RateLimit-Reset:     1716000060
X-RateLimit-Window:    60
```

When the limit is exceeded:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 42
Content-Type: application/json

{
  "error": "Too Many Requests",
  "message": "Rate limit exceeded. Retry in 42s.",
  "retryAfter": 42,
  "policy": "Standard User",
  "limit": 200,
  "window": "60s"
}
```

---

## Policy Management API

Base URL: `http://localhost:3001`

### List all policies

```bash
GET /policies
GET /policies?active=true
```

### Get a policy

```bash
GET /policies/:id
```

### Get version history

```bash
GET /policies/:id/versions
```

### Create a policy

```bash
POST /policies
Content-Type: application/json

{
  "name":             "Strict Orders Endpoint",
  "subject_type":     "user",
  "subject_value":    null,
  "resource_pattern": "/api/orders",
  "limit_count":      10,
  "window_seconds":   60,
  "priority":         20
}
```

| Field | Type | Description |
|---|---|---|
| `subject_type` | `user` \| `api_key` \| `ip` \| `global` | Who the policy applies to |
| `subject_value` | string \| `null` | Specific value to match; `null` = all subjects of that type |
| `resource_pattern` | glob string | Path glob: `*`, `**`, `/api/*`, `/api/v1/**`, or exact path |
| `priority` | number | Higher value wins when multiple policies match |

### Update a policy (auto-versions)

```bash
PUT /policies/:id
Content-Type: application/json

{ "limit_count": 50 }
```

Every update creates a new version snapshot in MySQL. The gateway's in-memory cache is invalidated via Redis pub/sub within milliseconds.

### Instant rollback

```bash
POST /policies/:id/rollback
Content-Type: application/json

{ "version": 2 }
```

Rolls back to any prior version by creating a new version from the old snapshot. The gateway sees the change immediately.

### Delete a policy

```bash
DELETE /policies/:id
```

---

## Default Policies (seeded on first boot)

| Name | Subject | Pattern | Limit | Window | Priority |
|---|---|---|---|---|---|
| Global Default | `global` (everyone) | `*` | 1 000 req | 60 s | 0 |
| IP Strict | `ip` (all IPs) | `*` | 50 req | 60 s | 1 |
| Standard User | `user` (all users) | `/api/*` | 200 req | 60 s | 5 |
| Premium API Key | `api_key`: `premium-key-1` | `*` | 10 000 req | 60 s | 10 |

---

## Observability

### Prometheus metrics (exposed at `GET /metrics` on the gateway)

| Metric | Type | Labels |
|---|---|---|
| `gateway_requests_total` | Counter | `method`, `path`, `status` |
| `gateway_requests_blocked_total` | Counter | `subject_type`, `policy_name`, `resource` |
| `gateway_request_duration_seconds` | Histogram | `method`, `path` |
| `gateway_policy_violations_total` | Counter | `policy_id`, `policy_name`, `subject_type` |
| `gateway_active_connections` | Gauge | — |

### Grafana dashboard panels

Open [http://localhost:3030](http://localhost:3030) (admin / admin). The **Rate Limiter Platform** dashboard is auto-provisioned with:

- **Request rate** — req/s by HTTP status code
- **Block rate** — blocked req/s by policy name
- **Block %** — share of requests that were rejected
- **Active connections** — real-time gauge
- **Latency percentiles** — p50 / p95 / p99 end-to-end
- **Policy violations** — by policy and subject type
- **Requests by method / subject type** — pie charts

---

## Load Test

Run the included script to trigger rate limiting in real time:

```bash
# requires curl
chmod +x scripts/load-test.sh
./scripts/load-test.sh
```

Sends 120 rapid requests as `user-42`. Once the 200 req/min quota is hit, you'll see HTTP 429s. Watch the Grafana block-rate panel respond in ~10 seconds.

**With a premium key (10 000 req/min — won't be blocked):**

```bash
curl -H "X-Api-Key: premium-key-1" http://localhost/api/users
```

---

## Project Structure

```
rate-limiter/
├── docker-compose.yml
├── nginx/
│   └── nginx.conf
├── mysql/
│   └── init.sql                  ← schema + seed policies
├── prometheus/
│   └── prometheus.yml
├── grafana/
│   └── provisioning/
│       ├── datasources/          ← Prometheus auto-wired
│       └── dashboards/           ← dashboard JSON auto-provisioned
├── scripts/
│   └── load-test.sh
└── services/
    ├── gateway/                  ← rate-limit enforcement + proxy
    │   └── src/
    │       ├── middleware/
    │       │   ├── rateLimiter.ts   ← subject extraction, policy matching, 429
    │       │   └── metrics.ts       ← Prometheus counters / histograms
    │       └── services/
    │           ├── slidingWindow.ts ← Redis INCR/EXPIRE fixed-window counter
    │           ├── policyCache.ts   ← in-memory cache + pub/sub invalidation
    │           └── redis.ts
    ├── policy-api/               ← CRUD, versioning, rollback
    │   └── src/
    │       ├── routes/policies.ts
    │       ├── services/policyService.ts
    │       └── db/mysql.ts
    └── mock-backend/             ← sample target API
```

---

## Failure Behavior

| Failure | Behavior |
|---|---|
| Redis down | Gateway **fails open** — requests pass through, error is logged |
| Policy API unreachable | Gateway serves stale cached policies until TTL expires (30 s) |
| MySQL down | Policy API returns 500; gateway continues on cached policies |
