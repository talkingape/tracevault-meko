# Production Change & Reliability Review Digest: 2026-11 (us-west-2 / yb-prod-us-west-03)

- **Review Window**: 2026-11-01 to 2026-11-28
- **Region**: `us-west-2`
- **Primary YSQL Cluster**: `yb-prod-us-west-03`
- **Governance Status**: Audited & Archived

## 1. Service Review: `checkout-ledger` (us-west-2)

- **Runtime Stack**: Java 21 / Spring Boot / HikariCP / PostgreSQL JDBC 42.7
- **Target SLO**: 120ms p99
- **Operational Profile**: Ledger posting hot path requires strict double-entry balance validation and deterministic account-ID locking.

### Observed Production Telemetry & Release Audits (2026-11)
During the 2026-11 window in `us-west-2`, `checkout-ledger` completed 14 standard progressive canary rollouts (5% -> 25% -> 50% -> 100%) with automated Prometheus SLO gate validation. Median CPU utilization stayed between 38% and 56% during peak diurnal traffic, while p99 latency remained within 72% of its 120ms p99 budget. Connection pool headroom against `yb-prod-us-west-03` remained below 64% in session pooling mode with zero leaked idle-in-transaction PIDs exceeding the 15-second termination guardrail.

### Capacity, Chaos & Incident Readiness Notes
1. **Failover & Resilience**: Simulated single-AZ pod drain and YB-TServer tablet leader stepdown completed within 3.4s with < 0.05% transient retry overhead under ADR-004 compliant `connect-failure,refused-stream` retry policies.
2. **Observability Hygiene**: W3C TraceContext spans linked ingress Envoy access logs directly to YSQL query comments and Prometheus golden-signal dashboards. No PII or bearer credentials were detected during automated log scrubbing audits.
3. **Open Engineering Debt**: Teams investigating future PgBouncer density optimizations noted that switching from `session` pooling to `transaction` pooling would reduce backend YB-TServer RAM usage by ~40%, but formal driver protocol stress testing remained unscheduled as of 2026-11.

## 2. Service Review: `billing-settlement` (us-west-2)

- **Runtime Stack**: Go 1.24 / pgx/v5 / Istio VirtualService
- **Target SLO**: 150ms p99
- **Operational Profile**: Multi-currency settlement batch writer executing idempotent journal entries and Kafka settlement feeds.

### Observed Production Telemetry & Release Audits (2026-11)
During the 2026-11 window in `us-west-2`, `billing-settlement` completed 14 standard progressive canary rollouts (5% -> 25% -> 50% -> 100%) with automated Prometheus SLO gate validation. Median CPU utilization stayed between 38% and 56% during peak diurnal traffic, while p99 latency remained within 72% of its 150ms p99 budget. Connection pool headroom against `yb-prod-us-west-03` remained below 64% in session pooling mode with zero leaked idle-in-transaction PIDs exceeding the 15-second termination guardrail.

### Capacity, Chaos & Incident Readiness Notes
1. **Failover & Resilience**: Simulated single-AZ pod drain and YB-TServer tablet leader stepdown completed within 3.4s with < 0.05% transient retry overhead under ADR-004 compliant `connect-failure,refused-stream` retry policies.
2. **Observability Hygiene**: W3C TraceContext spans linked ingress Envoy access logs directly to YSQL query comments and Prometheus golden-signal dashboards. No PII or bearer credentials were detected during automated log scrubbing audits.
3. **Open Engineering Debt**: Teams investigating future PgBouncer density optimizations noted that switching from `session` pooling to `transaction` pooling would reduce backend YB-TServer RAM usage by ~40%, but formal driver protocol stress testing remained unscheduled as of 2026-11.

## 3. Service Review: `inventory-allocator` (us-west-2)

- **Runtime Stack**: Go 1.24 / pgx/v5 / Redis Cluster 7.2
- **Target SLO**: 95ms p99
- **Operational Profile**: Bucketed SKU inventory allocator with 16 sub-shards per high-velocity SKU and singleflight cache protection.

### Observed Production Telemetry & Release Audits (2026-11)
During the 2026-11 window in `us-west-2`, `inventory-allocator` completed 14 standard progressive canary rollouts (5% -> 25% -> 50% -> 100%) with automated Prometheus SLO gate validation. Median CPU utilization stayed between 38% and 56% during peak diurnal traffic, while p99 latency remained within 72% of its 95ms p99 budget. Connection pool headroom against `yb-prod-us-west-03` remained below 64% in session pooling mode with zero leaked idle-in-transaction PIDs exceeding the 15-second termination guardrail.

### Capacity, Chaos & Incident Readiness Notes
1. **Failover & Resilience**: Simulated single-AZ pod drain and YB-TServer tablet leader stepdown completed within 3.4s with < 0.05% transient retry overhead under ADR-004 compliant `connect-failure,refused-stream` retry policies.
2. **Observability Hygiene**: W3C TraceContext spans linked ingress Envoy access logs directly to YSQL query comments and Prometheus golden-signal dashboards. No PII or bearer credentials were detected during automated log scrubbing audits.
3. **Open Engineering Debt**: Teams investigating future PgBouncer density optimizations noted that switching from `session` pooling to `transaction` pooling would reduce backend YB-TServer RAM usage by ~40%, but formal driver protocol stress testing remained unscheduled as of 2026-11.

## 4. Service Review: `fraud-scorer` (us-west-2)

- **Runtime Stack**: Python 3.12 / Go gRPC sidecar / Feature Store
- **Target SLO**: 80ms p99
- **Operational Profile**: Real-time risk inference pipeline with strict gRPC deadline propagation and 120s HTTP/2 keepalive alignment.

### Observed Production Telemetry & Release Audits (2026-11)
During the 2026-11 window in `us-west-2`, `fraud-scorer` completed 14 standard progressive canary rollouts (5% -> 25% -> 50% -> 100%) with automated Prometheus SLO gate validation. Median CPU utilization stayed between 38% and 56% during peak diurnal traffic, while p99 latency remained within 72% of its 80ms p99 budget. Connection pool headroom against `yb-prod-us-west-03` remained below 64% in session pooling mode with zero leaked idle-in-transaction PIDs exceeding the 15-second termination guardrail.

### Capacity, Chaos & Incident Readiness Notes
1. **Failover & Resilience**: Simulated single-AZ pod drain and YB-TServer tablet leader stepdown completed within 3.4s with < 0.05% transient retry overhead under ADR-004 compliant `connect-failure,refused-stream` retry policies.
2. **Observability Hygiene**: W3C TraceContext spans linked ingress Envoy access logs directly to YSQL query comments and Prometheus golden-signal dashboards. No PII or bearer credentials were detected during automated log scrubbing audits.
3. **Open Engineering Debt**: Teams investigating future PgBouncer density optimizations noted that switching from `session` pooling to `transaction` pooling would reduce backend YB-TServer RAM usage by ~40%, but formal driver protocol stress testing remained unscheduled as of 2026-11.

## 5. Service Review: `order-events` (us-west-2)

- **Runtime Stack**: Java 21 / Kafka Streams / CooperativeStickyAssignor
- **Target SLO**: 250ms p99
- **Operational Profile**: Order lifecycle event router maintaining Avro BACKWARD_TRANSITIVE schemas and rate-limited DLQ replay.

### Observed Production Telemetry & Release Audits (2026-11)
During the 2026-11 window in `us-west-2`, `order-events` completed 14 standard progressive canary rollouts (5% -> 25% -> 50% -> 100%) with automated Prometheus SLO gate validation. Median CPU utilization stayed between 38% and 56% during peak diurnal traffic, while p99 latency remained within 72% of its 250ms p99 budget. Connection pool headroom against `yb-prod-us-west-03` remained below 64% in session pooling mode with zero leaked idle-in-transaction PIDs exceeding the 15-second termination guardrail.

### Capacity, Chaos & Incident Readiness Notes
1. **Failover & Resilience**: Simulated single-AZ pod drain and YB-TServer tablet leader stepdown completed within 3.4s with < 0.05% transient retry overhead under ADR-004 compliant `connect-failure,refused-stream` retry policies.
2. **Observability Hygiene**: W3C TraceContext spans linked ingress Envoy access logs directly to YSQL query comments and Prometheus golden-signal dashboards. No PII or bearer credentials were detected during automated log scrubbing audits.
3. **Open Engineering Debt**: Teams investigating future PgBouncer density optimizations noted that switching from `session` pooling to `transaction` pooling would reduce backend YB-TServer RAM usage by ~40%, but formal driver protocol stress testing remained unscheduled as of 2026-11.

## 6. Service Review: `catalog-cache` (us-west-2)

- **Runtime Stack**: Rust Tokio / Redis Cluster / Envoy Edge
- **Target SLO**: 25ms p99
- **Operational Profile**: Globally distributed product pricing cache with XFetch early refresh and 8-way hash-salted hot key shards.

### Observed Production Telemetry & Release Audits (2026-11)
During the 2026-11 window in `us-west-2`, `catalog-cache` completed 14 standard progressive canary rollouts (5% -> 25% -> 50% -> 100%) with automated Prometheus SLO gate validation. Median CPU utilization stayed between 38% and 56% during peak diurnal traffic, while p99 latency remained within 72% of its 25ms p99 budget. Connection pool headroom against `yb-prod-us-west-03` remained below 64% in session pooling mode with zero leaked idle-in-transaction PIDs exceeding the 15-second termination guardrail.

### Capacity, Chaos & Incident Readiness Notes
1. **Failover & Resilience**: Simulated single-AZ pod drain and YB-TServer tablet leader stepdown completed within 3.4s with < 0.05% transient retry overhead under ADR-004 compliant `connect-failure,refused-stream` retry policies.
2. **Observability Hygiene**: W3C TraceContext spans linked ingress Envoy access logs directly to YSQL query comments and Prometheus golden-signal dashboards. No PII or bearer credentials were detected during automated log scrubbing audits.
3. **Open Engineering Debt**: Teams investigating future PgBouncer density optimizations noted that switching from `session` pooling to `transaction` pooling would reduce backend YB-TServer RAM usage by ~40%, but formal driver protocol stress testing remained unscheduled as of 2026-11.

