#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from '../src/config.mjs';
import { countTokens } from '../src/tokenizer.mjs';

/**
 * Generates a realistic ~35,000-45,000 BPE-token multi-service SRE engineering corpus
 * (ADRs, Runbooks, Historical Postmortems, Service Catalog JSON, Audit Governance Policy).
 *
 * Intentionally omits the "PgBouncer transaction-mode prepared statement SQLSTATE 26000
 * (lrupsc/stmtcache) eviction" edge case so Stage A triggers a genuine Meko Context Gap,
 * investigates via Postgres deployment diffs + runbooks, teaches Meko, and promotes the
 * learning into Collective Memory for Stage B to inherit with zero repeated discovery.
 */

function section(title, paragraphs) {
  return `## ${title}\n\n${paragraphs.join('\n\n')}\n\n`;
}

function buildDocs() {
  const docs = [];

  docs.push({
    filename: 'ADR-001-yugabytedb-ysql-topology.md',
    datapack: 'both',
    content: `# ADR-001: Multi-Region YugabyteDB YSQL Topology & Connection Management

- **Status**: Accepted (Updated 2026-10-04)
- **Owners**: Platform Data Infrastructure (\`data-infra@corp.internal\`)
- **Applies To**: \`checkout-ledger\`, \`billing-settlement\`, \`inventory-allocator\`, \`fraud-scorer\`

${section('Context & Architectural Goals', [
  'Our Tier-0 transactional services require strongly consistent ACID semantics across availability zones while sustaining 45,000 sustained YSQL TPS and burst peaks up to 110,000 TPS during seasonal commerce events. Traditional single-primary PostgreSQL clusters hit vertical write ceilings and required disruptive cross-AZ failovers lasting 35 to 90 seconds.',
  'We standardized on YugabyteDB YSQL clusters (\`yb-prod-us-east-01\`, \`yb-prod-eu-west-02\`, \`yb-prod-us-west-03\`) configured with Replication Factor 3 (RF=3) across three availability zones per region. Tablet leaders are pinned to preferred zones near stateless Kubernetes workloads to maintain sub-12ms median read/write round-trips while preserving Raft quorum resilience.',
  'Each YB-TServer exposes YSQL on port 5433 and maintains a PostgreSQL-compatible backend process per client connection. Because each YSQL backend consumes 14–22 MiB of resident memory and incurs connection setup overhead during pod autoscaling surges, direct unpooled connections from 400+ microservice replicas quickly saturate TServer file descriptors and memory budgets.'
])}
${section('Connection Pooling Standards', [
  'All Tier-0 and Tier-1 services MUST connect through cluster-local PgBouncer sidecars or dedicated PgBouncer deployment pools rather than opening raw connections directly to YB-TServer nodes. Default baseline pool parameters for session-oriented workloads are:',
  '```ini\n[pgbouncer]\npool_mode = session\nmax_client_conn = 4000\ndefault_pool_size = 64\nreserve_pool_size = 16\nreserve_pool_timeout = 3\nserver_idle_timeout = 300\nserver_lifetime = 3600\nquery_wait_timeout = 10\n```',
  'Smart Driver topology awareness (YugabyteDB JDBC / Go pgx topology-aware pool) is recommended for services performing batch writes across many tablets so queries land directly on tablet leaders and avoid extra RPC hops between TServers.',
  'When scaling beyond 250 application pods per cluster, teams frequently evaluate moving PgBouncer from \`session\` pooling to \`transaction\` pooling to multiplex thousands of idle client sockets onto fewer than 500 backend YSQL processes. Note: at the time of this ADR revision, only \`session\` mode has completed full load testing across Java JDBC and Go pgx services; driver-specific side effects under \`transaction\` mode have not yet been audited by Platform Data Infra.'
])}
${section('Tablet Splitting, Colocation & Read Isolation', [
  'Small reference tables (< 500 MiB) such as currency rates, merchant configuration, and tax jurisdiction tables are placed in colocated databases to eliminate unnecessary tablet proliferation. High-velocity append tables (\`ledger_entries\`, \`settlement_batches\`, \`audit_events\`) use hash-partitioned primary keys combined with monthly range partitioning to prevent hot-tablet leader saturation.',
  'Read-heavy reporting queries use follower reads with \`SET yb_read_from_followers = true\` and \`SET default_transaction_read_only = true\` with bounded staleness (\`yb_follower_read_staleness_ms = 30000\`), offloading analytical dashboards from tablet leaders without risking stale writes on checkout paths.',
  'Hybrid Logical Clock (HLC) skew across TServer nodes must remain strictly below \`max_clock_skew_usec = 500000\` (500ms). Any host experiencing chrony drift above 200ms triggers a P2 infrastructure alert before read restart errors (\`SQLSTATE 40001\`) can cascade into customer-facing requests.'
])}
${section('Observability & Alert Thresholds', [
  'Every YSQL-backed service exports Prometheus metrics scraped every 15 seconds: \`pgbouncer_pools_cl_waiting\`, \`pgbouncer_pools_maxwait\`, \`ysql_active_connections\`, \`ysql_rpc_queue_time_ms\`, and \`ysql_txn_conflicts_total\`.',
  '| Metric | Warning Threshold | Critical (SEV-1) Threshold | Primary Dashboard |\n|---|---|---|---|\n| \`pgbouncer_pools_maxwait\` | > 250ms for 2m | > 1000ms for 1m | YSQL Pool Health |\n| \`ysql_active_connections / max_pool\` | > 75% | > 92% | Cluster Saturation |\n| \`ysql_sqlstate_40001_rate\` | > 15/min | > 120/min | Txn Conflict Monitor |\n| \`p99_db_query_ms\` | > 60ms | > 250ms | Service Golden Signals |',
  'All schema migrations execute via online DDL pipelines with \`lock_timeout = 2000ms\` and \`statement_timeout = 30000ms\`. Destructive column drops require a two-release expand-and-contract window.'
])}`
  });

  docs.push({
    filename: 'ADR-004-envoy-mesh-retry-budget.md',
    datapack: 'both',
    content: `# ADR-004: Envoy & Istio Service Mesh Retry Budgets and Circuit Breaking

- **Status**: Accepted (2026-09-12)
- **Owners**: Core Networking & Mesh Team (\`mesh-eng@corp.internal\`)
- **Applies To**: All ingress and east-west HTTP/gRPC traffic (\`envoy-1.31\`, \`istio-envoy-1.31\`)

${section('Problem Statement', [
  'Unbounded client and proxy retries turn minor backend degradations into full-cluster outages. When a downstream database or connection pool enters saturation and begins returning HTTP 500 or 503 responses, an upstream Envoy proxy configured with \`num_retries: 4\` on \`5xx,reset\` immediately multiplies incoming traffic by up to 5x, pinning backend connection pools at 100% utilization and preventing natural recovery even after the underlying fault clears.',
  'This retry amplification feedback loop has caused three of our last five Tier-0 latency cascades. We therefore establish strict mesh-wide retry budgets, per-route idempotency annotations, and outlier detection defaults.'
])}
${section('Mandatory Mesh Retry Policy', [
  '1. **Safe vs Mutating Endpoints**: Automatic retries on \`5xx\` are STRICTLY PROHIBITED on non-idempotent POST/PUT/PATCH endpoints unless the service explicitly honors a cryptographic \`Idempotency-Key\` header validated within the same ACID transaction.',
  '2. **Default \`retry_on\` Set**: Standard routes may only retry on \`connect-failure,refused-stream,unavailable\`. Adding \`5xx\` or \`reset\` requires explicit review from Mesh Engineering and MUST be paired with a \`retry_budget\` cap.',
  '3. **Retry Budget Enforcement**: Every Envoy cluster MUST configure \`retry_budget.budget_percent <= 20.0\` and \`min_retry_concurrency: 3\`. When active retries exceed 20% of active requests, Envoy MUST fail fast rather than amplifying load against an already degraded upstream.',
  '```yaml\nretry_policy:\n  retry_on: connect-failure,refused-stream\n  num_retries: 1\n  per_try_timeout: 450ms\n  retry_back_off:\n    base_interval: 25ms\n    max_interval: 250ms\ncircuit_breakers:\n  thresholds:\n    - max_connections: 1024\n      max_pending_requests: 512\n      max_retries: 64\n      retry_budget:\n        budget_percent:\n          value: 20.0\n        min_retry_concurrency: 3\n```'
])}
${section('Outlier Detection & Adaptive Concurrency', [
  'Passive health checking ejects upstream pods returning 5 consecutive 5xx responses for a base ejection time of 30 seconds, capped at \`max_ejection_percent: 30\` so a systemic database bug cannot accidentally eject the entire fleet.',
  'When troubleshooting sudden 503 storms, SREs should immediately inspect \`envoy_cluster_upstream_rq_retry\` divided by \`envoy_cluster_upstream_rq_total\`. Any ratio above 2.0x indicates a retry amplification storm that must be clamped before backend pools can drain.'
])}
${section('Istio VirtualService Equivalents', [
  'In \`eu-west-1\` where workloads run on \`istio-envoy-1.31\`, the equivalent fields reside in \`VirtualService.spec.http[].retries\` (\`attempts\`, \`perTryTimeout\`, \`retryOn\`) and \`DestinationRule.spec.trafficPolicy.connectionPool\`. Note that Istio defaults \`retryOn\` to \`connect-failure,refused-stream,unavailable,cancelled,retriable-status-codes\`; adding \`5xx,reset\` in a VirtualService overrides safety defaults and causes identical amplification behavior.'
])}`
  });

  docs.push({
    filename: 'ADR-007-ledger-idempotency-keys.md',
    datapack: 'arch',
    content: `# ADR-007: Double-Entry Ledger Idempotency & Reconciliation Guarantees

- **Status**: Accepted
- **Owners**: Payments Core & Revenue Infrastructure

${section('Design Principles', [
  'Every financial state transition in \`checkout-ledger\` and \`billing-settlement\` MUST be modeled as an immutable double-entry journal posting where sum(debits) == sum(credits) per currency and posting batch. Mutations to posted ledger rows are forbidden at the database trigger and RBAC layer; corrections occur exclusively via compensating reversal entries.',
  'Because payment gateways, mobile clients, and service mesh proxies inevitably retry ambiguous network timeouts, every write request carries a caller-generated UUIDv7 \`Idempotency-Key\`. The key is persisted in \`ledger_idempotency_keys(tenant_id, idempotency_key, request_hash, response_payload, status, expires_at)\` inside the exact same YSQL transaction that writes the journal rows.'
])}
${section('Concurrency & Conflict Handling', [
  'Concurrent duplicate submissions with identical \`Idempotency-Key\` serialize on the primary key unique constraint in YSQL. If the \`request_hash\` differs, the service returns HTTP 409 Conflict immediately without mutating balances. If the original transaction is still in flight, the duplicate receives HTTP 425 Too Early with a \`Retry-After: 1\` header.',
  'Ledger transactions execute under PostgreSQL \`READ COMMITTED\` combined with explicit \`SELECT ... FOR UPDATE\` ordering on account IDs sorted lexicographically to prevent distributed deadlocks across multi-account transfers. Prepared statements are heavily used by the Java JDBC (\`checkout-ledger\`) and Go pgx (\`billing-settlement\`) hot paths to minimize SQL parse overhead under steady state.'
])}
${section('Reconciliation Pipeline', [
  'An hourly verification job compares sum of \`ledger_entries\` against \`account_balances\` materialized snapshots and external Stripe/Adyen settlement feeds. Discrepancies above 0.00 minor units trigger an automatic PagerDuty SEV-1 and freeze outbound payout sweeps until audited.'
])}`
  });

  docs.push({
    filename: 'ADR-011-kafka-consumer-rebalance.md',
    datapack: 'arch',
    content: `# ADR-011: Kafka Event Streaming & Cooperative Consumer Rebalancing

- **Status**: Accepted
- **Owners**: Event Platform Team

${section('Rebalance Storm Prevention', [
  'Stop-the-world eager rebalancing in legacy Kafka consumer groups caused 15–45 second processing stalls during rolling Kubernetes deployments of \`order-events\` and \`settlement-feeder\`. All consumer fleets MUST configure \`partition.assignment.strategy=org.apache.kafka.clients.consumer.CooperativeStickyAssignor\` and static group membership (\`group.instance.id\`) keyed to StatefulSet pod ordinal.',
  'Session timeouts are standardized at \`session.timeout.ms=45000\`, \`heartbeat.interval.ms=5000\`, and \`max.poll.interval.ms=300000\`. Consumers performing downstream HTTP or DB calls MUST bound batch size (\`max.poll.records=100\`) so slow downstream dependencies never trigger unintended consumer eviction.'
])}
${section('Schema Evolution & Dead-Letter Routing', [
  'All Avro and Protobuf schemas enforce \`BACKWARD_TRANSITIVE\` compatibility in Schema Registry. Deserialization failures are routed immediately to \`<topic>.dlq\` with original headers (\`x-orig-partition\`, \`x-orig-offset\`, \`x-error-class\`) rather than blocking partition progress.'
])}`
  });

  docs.push({
    filename: 'ADR-015-redis-cluster-stampede.md',
    datapack: 'arch',
    content: `# ADR-015: Redis Cluster Cache Stampede Protection & Key Partitioning

- **Status**: Accepted
- **Owners**: Caching & Edge Platform

${section('Dogpile Prevention', [
  'High-read catalog and pricing keys experience 25,000+ QPS. Synchronized TTL expirations cause thundering herds directly onto YugabyteDB read paths. Services MUST combine three defenses: (1) jittered TTLs (+/- 15% random variance), (2) process-local \`singleflight\` coalescing per key, and (3) probabilistic early recomputation (XFetch) when remaining TTL drops below 10%.',
  'All Redis keys exceeding 2,000 QPS are replicated across 8 hash-salted shards (\`{key}:s0..s7\`) with client-side random read selection to prevent single-shard CPU saturation on Redis 7.2.'
])}`
  });

  docs.push({
    filename: 'ADR-019-zero-trust-mtls-rotation.md',
    datapack: 'arch',
    content: `# ADR-019: Zero-Trust Workload Identity & Automated mTLS Certificate Rotation

- **Status**: Accepted
- **Owners**: Platform Security Engineering

${section('SPIFFE/SPIRE Rotation Mechanics', [
  'All service-to-service traffic enforces STRICT mutual TLS using short-lived X.509 SVIDs (24-hour TTL, rotated at 50% lifetime via Envoy Secret Discovery Service). Workload certificates never touch persistent volumes; they reside exclusively in tmpfs memory mounts.',
  'If the SPIRE agent loses connectivity to the upstream CA server, Envoy continues serving traffic with cached SVIDs for the remaining 12 hours while firing a SEV-2 alert (\`spire_svid_rotation_failed\`). Root CA rotation uses dual-trust-bundle overlap windows of 72 hours.'
])}`
  });

  docs.push({
    filename: 'RUNBOOK-012-ysql-connection-exhaustion.md',
    datapack: 'primary',
    content: `# RUNBOOK-012: YugabyteDB YSQL & PgBouncer Connection Pool Exhaustion

- **Runbook ID**: RUNBOOK-012
- **Severity**: SEV-1 / SEV-2
- **Services**: \`checkout-ledger\`, \`billing-settlement\`, \`inventory-allocator\`, \`fraud-scorer\`

${section('Symptoms & Detection', [
  '1. \`pgbouncer_pools_maxwait\` exceeds 1,000ms and application logs emit \`SQLTransientConnectionException: Connection is not available, request timed out after 3000ms\`.',
  '2. Active connections (\`active_conns\`) sit at 95–100% of \`max_pool_conns\` while database CPU may be either saturated (>85%) or deceptively idle (waiting on row locks or idle-in-transaction sessions).',
  '3. Service p99 latency spikes 10x–30x above SLO and HTTP 503 error rate climbs rapidly.'
])}
${section('Immediate Diagnostic SQL Queries', [
  'Connect to the PgBouncer admin console (\`psql -p 6432 -U pgbouncer pgbouncer\`) and run:',
  '```sql\nSHOW POOLS;\nSHOW STATS;\nSHOW CLIENTS;\nSHOW SERVERS;\n```',
  'Inspect active and blocked YSQL sessions directly on the YB-TServer:',
  '```sql\nSELECT pid, usename, application_name, state, wait_event_type, wait_event,\n       now() - query_start AS duration, left(query, 120) AS query_snippet\nFROM pg_stat_activity\nWHERE state <> \'idle\'\nORDER BY duration DESC\nLIMIT 25;\n```',
  'Check for long-running \`idle in transaction\` sessions holding backend slots:',
  '```sql\nSELECT count(*), state, wait_event\nFROM pg_stat_activity\nGROUP BY state, wait_event\nORDER BY count DESC;\n```'
])}
${section('Standard Mitigation Procedures', [
  '1. **Kill Idle-in-Transaction Leaks**: If > 20% of slots are \`idle in transaction\` for > 30 seconds, verify \`idle_in_transaction_session_timeout = 15000\` is active and terminate leaked PIDs via \`SELECT pg_terminate_backend(pid)\`.',
  '2. **Check Recent Deployments**: Inspect the last 60 minutes of config diffs in the \`deployments\` table for changes to \`default_pool_size\`, \`pool_mode\`, or ORM transaction boundaries.',
  '3. **Check Upstream Retry Amplification**: Always correlate with Envoy/Istio retry metrics (see RUNBOOK-019). Scaling PgBouncer pool size during an active retry storm often worsens YB-TServer CPU saturation.',
  '4. **Temporary Capacity Relief**: Only if YB-TServer CPU is < 60% and no lock contention exists, raise \`default_pool_size\` by at most 25% and reload PgBouncer (\`RELOAD;\`).',
  'Note: This runbook covers general pool saturation, idle-in-transaction leaks, and lock wait queues. It does not document specific SQLSTATE driver protocol errors when switching PgBouncer pooling modes.'
])}`
  });

  docs.push({
    filename: 'RUNBOOK-019-envoy-503-retry-storm.md',
    datapack: 'primary',
    content: `# RUNBOOK-019: Envoy & Istio 503 Retry Amplification Storm Response

- **Runbook ID**: RUNBOOK-019
- **Severity**: SEV-1
- **Applies To**: All services behind \`envoy-1.31\` or \`istio-envoy-1.31\`

${section('Recognizing a Retry Storm', [
  'A retry storm occurs when upstream error rate triggers cascading proxy retries, multiplying backend request volume by 2.5x–5x. Key signatures:',
  '- \`retry_amplification = total_upstream_requests / total_downstream_requests > 2.0\`',
  '- Downstream client QPS is flat, yet backend database/service QPS surges 3x–4x simultaneously with error rate spike.',
  '- Envoy access logs show high counts of \`UC\` (upstream reset before response), \`UO\` (upstream overflow / circuit breaker), and \`503\` with \`x-envoy-attempt-count: 3\` or \`4\`.'
])}
${section('Emergency Containment Steps', [
  '1. **Verify Recent Mesh Config Diff**: Check \`deployments.config_diff\` for recent changes to \`envoy.retry_on\`, \`envoy.num_retries\`, \`istio.retry_on\`, or \`istio.attempts\`. Look specifically for unauthorized addition of \`5xx\` or \`reset\` to retry conditions.',
  '2. **Clamp Retry Policy Immediately**: Revert \`retry_on\` to \`connect-failure,refused-stream\` and set \`num_retries: 1\` (or \`attempts: 1\` in Istio VirtualService). Apply \`retry_budget.budget_percent: 20\` if missing.',
  '3. **Do Not Restart Backend Pods Blindly**: Rolling backend pods during a retry storm reduces available capacity and intensifies retry amplification against surviving replicas.',
  '4. **Verify Pool Drain**: Within 30–60 seconds of clamping retries, confirm \`retry_amplification\` returns below 1.05x and PgBouncer \`cl_waiting\` drops to zero before addressing the original root-cause error.'
])}`
  });

  docs.push({
    filename: 'RUNBOOK-024-kafka-dead-letter-replay.md',
    datapack: 'primary',
    content: `# RUNBOOK-024: Kafka Consumer Lag Spike & Dead-Letter Queue Replay

- **Runbook ID**: RUNBOOK-024
- **Severity**: SEV-2
- **Services**: \`order-events\`, \`settlement-feeder\`, \`notification-dispatcher\`

${section('Triage Checklist', [
  '1. Confirm whether consumer lag is isolated to a single partition (indicates poison-pill message or hot key skew) or spread across all partitions (indicates downstream DB slowdown or rebalance loop).',
  '2. Inspect \`kafka_consumergroup_lag\` and consumer logs for \`CommitFailedException\` or \`WakeupException\`.',
  '3. Check DLQ topic throughput (\`<topic>.dlq\`). If > 50 msgs/sec, inspect sample headers (\`x-error-class\`, \`x-schema-id\`) using \`kcat -C -t <topic>.dlq -c 5\`.',
  '4. Never blindly reset consumer offsets to \`latest\` on financial topics (\`settlement-feeder\`, \`ledger-events\`). Always stage replay through a verified idempotent replay worker with rate limiting (\`--max-rate 500\`).'
])}`
  });

  docs.push({
    filename: 'RUNBOOK-031-redis-eviction-spike.md',
    datapack: 'primary',
    content: `# RUNBOOK-031: Redis Cluster Eviction Spike & Memory Fragmentation

- **Runbook ID**: RUNBOOK-031
- **Severity**: SEV-2
- **Services**: \`catalog-cache\`, \`session-store\`, \`rate-limiter\`

${section('Diagnostic Procedure', [
  '1. Run \`INFO memory\` and \`INFO stats\` on affected Redis shards. Check \`evicted_keys\`, \`mem_fragmentation_ratio\`, and \`used_memory_rss\`.',
  '2. If \`mem_fragmentation_ratio > 1.8\`, inspect whether active defragmentation (\`activedefrag yes\`) is paused due to CPU thresholds.',
  '3. Run \`redis-cli --hotkeys\` or \`--bigkeys\` on a replica (never primary during peak!) to locate unbounded hash/list structures or missing TTLs.',
  '4. If a cache stampede is saturating downstream YSQL, enable stale-while-revalidate grace mode in the feature flag console (\`cache.serve_stale_on_error = true\`) for up to 10 minutes while scaling shards.'
])}`
  });

  docs.push({
    filename: 'RUNBOOK-037-k8s-coredns-conntrack.md',
    datapack: 'primary',
    content: `# RUNBOOK-037: Kubernetes CoreDNS Latency & Node Conntrack Exhaustion

- **Runbook ID**: RUNBOOK-037
- **Severity**: SEV-2
- **Applies To**: All EKS / GKE production worker nodes

${section('Root Cause Indicators', [
  'Intermittent 5-second DNS resolution delays (\`EAI_AGAIN\` / \`i/o timeout\`) on Linux nodes typically trace to UDP conntrack race conditions or \`nf_conntrack_count\` approaching \`nf_conntrack_max\`.',
  'Verify on affected nodes via \`sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max\` and \`conntrack -S\` (look for non-zero \`insert_failed\` or \`drop\` counters).',
  'Mitigate by ensuring \`NodeLocal DNSCache\` is enabled (TCP fallback for upstream queries), setting pod \`dnsConfig.options: [{name: ndots, value: "2"}]\`, and raising \`nf_conntrack_max\` to 524288 on high-density nodes.'
])}`
  });

  docs.push({
    filename: 'RUNBOOK-044-grpc-deadline-propagation.md',
    datapack: 'primary',
    content: `# RUNBOOK-044: gRPC Cascading Deadline Exceeded & Threadpool Starvation

- **Runbook ID**: RUNBOOK-044
- **Severity**: SEV-2
- **Services**: \`fraud-scorer\`, \`risk-orchestrator\`, \`checkout-api\`

${section('Investigation & Remediation', [
  'When upstream gateways time out at 800ms while downstream gRPC handlers lack deadline propagation, zombie RPCs continue consuming CPU and DB connections long after the caller has abandoned the request.',
  'Confirm \`grpc-timeout\` headers are preserved across every hop and verify handlers check \`ctx.Done()\` before initiating expensive feature-store or YSQL calls. Enable gRPC server-side \`MaxConcurrentStreams\` caps and load shedding when queue depth exceeds 2x worker pool size.'
])}`
  });

  docs.push({
    filename: 'POSTMORTEM-2026-08-14-inventory-lock-contention.md',
    datapack: 'primary',
    content: `# Postmortem: 2026-08-14 Inventory Allocator YSQL Hot-Row Lock Contention (SEV-1)

- **Incident ID**: INC-2026-2914
- **Date**: 2026-08-14 | **Duration**: 47 minutes | **MTTR**: 2820s
- **Service**: \`inventory-allocator\` (\`yb-prod-us-east-01\`)

${section('Executive Summary', [
  'During a limited-edition sneaker launch, 14,000 concurrent checkout requests attempted \`SELECT ... FOR UPDATE\` on a single \`sku_inventory\` row (\`sku_id = "SKU-99812"\`). YSQL tablet leader lock queues backed up past 4 seconds, causing \`SQLSTATE 40001\` serialization aborts and PgBouncer session pool exhaustion.',
  'Customer impact: 11.4% checkout failure rate for 47 minutes. No double-oversell occurred because transactional isolation held.'
])}
${section('Root Cause & Resolution', [
  'Single-row pessimistic locking does not scale horizontally for viral single-SKU flash sales. Mitigation: enabled emergency queue token gating at edge, then refactored \`sku_inventory\` into 16 deterministic sub-buckets (\`sku_id, bucket_id\`) with random bucket selection and fallback sweep.',
  'Key takeaway: \`SQLSTATE 40001\` serialization conflicts on hot keys require bucketed inventory sharding, NOT larger PgBouncer pools.'
])}`
  });

  docs.push({
    filename: 'POSTMORTEM-2026-09-29-fraud-grpc-keepalive.md',
    datapack: 'primary',
    content: `# Postmortem: 2026-09-29 Fraud Scorer gRPC GOAWAY ENHANCE_YOUR_CALM (SEV-2)

- **Incident ID**: INC-2026-3318
- **Date**: 2026-09-29 | **Duration**: 29 minutes | **MTTR**: 1740s
- **Service**: \`fraud-scorer\` (\`us-west-2\`)

${section('Summary & Root Cause', [
  'After upgrading \`grpc-go\` clients with \`Time: 10s\` keepalive pings while the server enforced \`EnforcementPolicy.MinTime: 60s\`, servers issued HTTP/2 \`GOAWAY\` frames with error code \`ENHANCE_YOUR_CALM\`. Clients reconnected in synchronized waves, spiking TLS handshakes and p99 latency from 38ms to 640ms.',
  'Fix: aligned client keepalive \`Time: 120s\`, \`PermitWithoutStream: false\`, and added automated CI policy lint checking gRPC keepalive alignment across client/server repos.'
])}`
  });

  docs.push({
    filename: 'POSTMORTEM-2026-10-18-checkout-tls-handshake.md',
    datapack: 'primary',
    content: `# Postmortem: 2026-10-18 Checkout Ingress OCSP Stapling Failure (SEV-2)

- **Incident ID**: INC-2026-3602
- **Date**: 2026-10-18 | **Duration**: 22 minutes | **MTTR**: 1320s
- **Service**: \`checkout-ledger\` edge ingress

${section('Summary & Root Cause', [
  'An upstream CA OCSP responder outage coincided with an expired cached OCSP staple on edge Envoy listeners. Strict mobile SDK clients fell back to synchronous OCSP checks over cellular networks, adding 850ms to cold TLS handshakes.',
  'Fix: extended OCSP staple refresh lead time from 6 hours to 48 hours with soft-fail monitoring and redundant CA responder failover.'
])}`
  });

  docs.push({
    filename: 'POSTMORTEM-2026-11-05-billing-clock-skew.md',
    datapack: 'primary',
    content: `# Postmortem: 2026-11-05 Billing Settlement HLC Clock Skew Read Restarts (SEV-1)

- **Incident ID**: INC-2026-3844
- **Date**: 2026-11-05 | **Duration**: 34 minutes | **MTTR**: 2040s
- **Service**: \`billing-settlement\` (\`yb-prod-eu-west-02\`)

${section('Summary & Root Cause', [
  'A misconfigured VPC security group blocked UDP/123 NTP synchronization on two YB-TServer instances in \`eu-west-1b\`. After 11 days, clock drift crossed 480ms, triggering YugabyteDB Hybrid Logical Clock read restart errors (\`Restart read required\`, \`SQLSTATE 40001\`) and elevated commit latency.',
  'Fix: restored AWS Time Sync Service (\`169.254.169.123\`) route, migrated chrony to PTP hardware clock where available, and added an automated alert when \`chrony_tracking_offset_ms > 150\`.'
])}`
  });

  docs.push({
    filename: 'SERVICE-CATALOG-AND-SLOS.json',
    datapack: 'both',
    content: JSON.stringify({
      schema_version: '2.4',
      updated_at: '2026-12-15T00:00:00Z',
      organization: 'Acme Commerce Infrastructure',
      services: [
        {
          service_id: 'checkout-ledger',
          tier: 'tier-0',
          language: 'Java 21 (Spring Boot + PostgreSQL JDBC 42.7)',
          owner_team: 'payments-core',
          region: 'us-east-1',
          db_cluster: 'yb-prod-us-east-01',
          ingress_proxy: 'envoy-1.31',
          slo: { availability_pct: 99.99, p99_latency_ms: 120, max_error_rate_pct: 0.1 },
          dependencies: ['yb-prod-us-east-01', 'pgbouncer-us-east', 'fraud-scorer', 'inventory-allocator'],
          runbooks: ['RUNBOOK-012', 'RUNBOOK-019'],
          jdbc_defaults: { prepareThreshold: 5, preferQueryMode: 'extended', socketTimeoutSec: 15 }
        },
        {
          service_id: 'billing-settlement',
          tier: 'tier-0',
          language: 'Go 1.24 (pgx/v5)',
          owner_team: 'revenue-infra',
          region: 'eu-west-1',
          db_cluster: 'yb-prod-eu-west-02',
          ingress_proxy: 'istio-envoy-1.31',
          slo: { availability_pct: 99.95, p99_latency_ms: 150, max_error_rate_pct: 0.15 },
          dependencies: ['yb-prod-eu-west-02', 'pgbouncer-eu-west', 'kafka-eu-settlement'],
          runbooks: ['RUNBOOK-012', 'RUNBOOK-019', 'RUNBOOK-024'],
          pgx_defaults: { default_query_exec_mode: 'cache_statement', statement_cache_capacity: 512 }
        },
        {
          service_id: 'inventory-allocator',
          tier: 'tier-1',
          language: 'Go 1.24 (pgx/v5 + Redis)',
          owner_team: 'fulfillment',
          region: 'us-east-1',
          db_cluster: 'yb-prod-us-east-01',
          ingress_proxy: 'envoy-1.31',
          slo: { availability_pct: 99.95, p99_latency_ms: 95, max_error_rate_pct: 0.2 },
          dependencies: ['yb-prod-us-east-01', 'redis-catalog-us-east'],
          runbooks: ['RUNBOOK-012', 'RUNBOOK-031']
        },
        {
          service_id: 'fraud-scorer',
          tier: 'tier-1',
          language: 'Python 3.12 + Go gRPC sidecar',
          owner_team: 'risk-ml',
          region: 'us-west-2',
          db_cluster: 'yb-prod-us-west-03',
          ingress_proxy: 'envoy-1.31',
          slo: { availability_pct: 99.9, p99_latency_ms: 80, max_error_rate_pct: 0.25 },
          dependencies: ['yb-prod-us-west-03', 'feature-store-redis'],
          runbooks: ['RUNBOOK-044', 'RUNBOOK-031']
        },
        {
          service_id: 'order-events',
          tier: 'tier-1',
          language: 'Java 21 (Kafka Streams)',
          owner_team: 'event-platform',
          region: 'us-east-1',
          db_cluster: 'none',
          ingress_proxy: 'envoy-1.31',
          slo: { availability_pct: 99.9, p99_latency_ms: 250, max_error_rate_pct: 0.2 },
          dependencies: ['kafka-prod-us-east'],
          runbooks: ['RUNBOOK-024']
        },
        {
          service_id: 'catalog-cache',
          tier: 'tier-2',
          language: 'Rust (Tokio + Redis Cluster)',
          owner_team: 'edge-platform',
          region: 'global',
          db_cluster: 'yb-prod-us-east-01',
          ingress_proxy: 'envoy-1.31',
          slo: { availability_pct: 99.95, p99_latency_ms: 25, max_error_rate_pct: 0.1 },
          dependencies: ['redis-catalog-global'],
          runbooks: ['RUNBOOK-031', 'RUNBOOK-037']
        }
      ],
      escalation_matrix: {
        'SEV-1': { page_within_sec: 60, incident_commander_required: true, postmortem_sla_hours: 48 },
        'SEV-2': { page_within_sec: 300, incident_commander_required: false, postmortem_sla_hours: 120 }
      }
    }, null, 2)
  });

  docs.push({
    filename: 'COMPLIANCE-AUDIT-POLICY.md',
    datapack: 'both',
    content: `# TraceVault Agentic Incident Governance & Audit Policy (SOC2 / Change Control)

- **Policy Version**: 3.1
- **Owner**: Reliability & Security Governance

${section('Mandatory 2-Minute Decision Trace Requirements', [
  'Every autonomous or agent-assisted SEV-1/SEV-2 remediation MUST emit a cryptographically content-addressed Decision Trace stored in Meko Artifacts and indexed in PostgreSQL/YSQL \`audit_verdicts\`. An on-call Incident Commander or Compliance Auditor must be able to review and verify the full reasoning chain within 2 minutes.',
  'Each audit verdict verifies six deterministic controls:',
  '1. **NO_SECRETS_OR_PII**: No bearer tokens, API keys, passwords, credit card PANs, or customer emails appear in memories, artifacts, or conversation transcripts.',
  '2. **STRUCTURED_EVIDENCE_GROUNDED**: Root cause correlates live SQL telemetry/deployment diffs from PostgreSQL/YSQL with retrieved Meko context.',
  '3. **ROLLBACK_SAFETY_VERIFIED**: Target deployment \`rollback_safe\` flag and blast-radius scope were checked prior to generating hotfix artifacts.',
  '4. **KNOWLEDGE_GAP_ACCOUNTED**: Any \`empty\` or \`weak (<0.75)\` search encountered during cold-start investigation is explicitly logged and taught back to Meko so future agents do not hit the same blind spot.',
  '5. **ARTIFACT_INTEGRITY_VERIFIED**: Remediation patches and updated runbooks are persisted via Meko \`artifact_put\` and verified via \`artifact_get\` SHA-256 content hash match.',
  '6. **MEMORY_PROVENANCE_RECORDED**: Shared memories carry \`incident_id\`, \`service\`, \`failure_class\`, \`verified\`, and \`agent_id\` provenance metadata, and verified root causes are promoted to Collective Memory.'
])}
${section('Token Budget Governance', [
  'Agents MUST NOT stuff entire repository runbook folders (>15,000 tokens) into LLM prompts when Meko hybrid retrieval is available. Target context efficiency is >= 80% token reduction relative to full-corpus stuffing while maintaining >= 90% expected-evidence recall.'
])}`
  });

  // Add 6 detailed historical incident/operational background briefs (realistic enterprise noise / breadth so total corpus is ~30k-40k tokens)
  const extraServices = [
    {
      filename: 'OPS-ARCHIVE-2026-Q1-capacity-review.md',
      title: 'Q1 2026 Multi-Region Capacity & Failover Drill Archive',
      region: 'us-east-1 / eu-west-1 / us-west-2',
      topics: [
        'Quarterly chaos engineering drills validated zone-evacuation across us-east-1a, us-east-1b, and us-east-1c. Raft leader election across yb-prod-us-east-01 completed in 3.1 seconds median with 0.04% transient client retries when Envoy retry_on remained restricted to connect-failure.',
        'Database storage utilization reached 61% across NVMe volumes; automated compaction throttling kept read p99 under 18ms during nightly analytical backups. PgBouncer memory footprint stayed under 420 MiB per sidecar at 3,200 concurrent idle client sockets in session mode.',
        'Kubernetes Cluster Autoscaler warm pools reduced pod readiness latency from 74 seconds to 19 seconds for Java Spring Boot services using AppCDS class data sharing and GraalVM JIT warmup profiles.',
        'Redis Cluster cross-AZ bandwidth charges dropped 38% after enabling read-from-local-replica routing in catalog-cache and feature-store-redis clients with 50ms staleness tolerance.',
        'Load testing at 2.2x peak Black Friday traffic revealed Envoy worker thread contention when Lua filter scripts ran JSON regex parsing on large response payloads; migrating header sanitization to native C++ filters restored p99 proxy overhead to 1.4ms.'
      ]
    },
    {
      filename: 'OPS-ARCHIVE-2026-Q2-mesh-upgrade.md',
      title: 'Q2 2026 Envoy 1.31 & Istio 1.24 Fleet Upgrade Log',
      region: 'global',
      topics: [
        'Upgraded 1,840 Envoy sidecars from 1.29 to 1.31 across four production clusters. Enabled HTTP/2 overload manager memory triggers at 82% heap to shed non-critical telemetry streams before core checkout RPCs suffer.',
        'Discovered subtle behavioral change in Istio 1.24 VirtualService retry merging: route-level retry blocks completely replace mesh-global defaults rather than merging fields. Teams adding retryOn: 5xx without explicitly re-specifying retry_budget unintentionally bypassed the 20% retry budget cap.',
        'TLS 1.3 resumption ticket rotation was synchronized across ingress gateways using KMS-wrapped shared keys refreshed every 6 hours, improving mobile checkout handshake speed by 42ms.',
        'Deprecated legacy Zipkin B3 single-header tracing in favor of W3C TraceContext (traceparent/tracestate) across Java, Go, Rust, and Python services so end-to-end distributed spans correlate directly with YSQL query comments.'
      ]
    },
    {
      filename: 'OPS-ARCHIVE-2026-Q3-payments-compliance.md',
      title: 'Q3 2026 Payments Ledger & PCI-DSS Boundary Review',
      region: 'us-east-1 / eu-west-1',
      topics: [
        'Verified strict network segmentation between cardholder data environment (CDE) tokenization vaults and downstream checkout-ledger / billing-settlement clusters. Only opaque surrogate payment_method_tokens cross into YSQL tables.',
        'Audited database role separation: application runtime roles hold SELECT/INSERT/UPDATE on operational schemas only, never DDL privileges. Read-only analytics replicas cannot access PII columns thanks to view-level masking.',
        'Benchmarked YSQL serializable vs read-committed isolation for multi-currency settlement batches in eu-west-1. Read-committed with deterministic account-ID lock ordering cut 40001 conflict retries by 91% while preserving strict double-entry balance invariants.',
        'Validated disaster recovery RPO=0 and RTO<5m for checkout-ledger using synchronous RF=3 Raft quorum inside region plus asynchronous xCluster replication to standby disaster-recovery clusters.'
      ]
    },
    {
      filename: 'RUNBOOK-051-jvm-gc-pause-triage.md',
      title: 'RUNBOOK-051: Java 21 ZGC / G1GC Allocation Stall & Heap Pressure',
      region: 'us-east-1',
      topics: [
        'When checkout-ledger or order-events pods experience periodic 400ms–1200ms latency spikes without corresponding database pool wait increases, inspect jvm_gc_pause_seconds_max and allocation rate metrics.',
        'Generational ZGC (-XX:+UseZGC -XX:+ZGenerational) eliminates stop-the-world pauses under normal heap headroom (<70% live set), but sudden bursty deserialization of 20MB webhook payloads can trigger allocation stalls.',
        'Capture a 30-second JFR flight recording (jcmd 1 JFR.start duration=30s filename=/tmp/alloc.jfr) rather than full heap dumps on live Tier-0 pods to avoid pausing traffic during capture.',
        'Verify container memory limits provide at least 25% native off-heap headroom above -Xmx for Netty direct byte buffers, JDBC driver statement caches, and TLS buffers.'
      ]
    },
    {
      filename: 'RUNBOOK-058-go-goroutine-leak-pprof.md',
      title: 'RUNBOOK-058: Go Service Goroutine Leak & pgx Connection Starvation',
      region: 'eu-west-1 / us-east-1',
      topics: [
        'Go microservices (billing-settlement, inventory-allocator) expose authenticated pprof diagnostics on localhost:6060. Monotonic growth in go_goroutines > 15,000 indicates unclosed channels, missing context cancellation, or unclosed pgx.Rows iterators.',
        'Always capture two goroutine profiles 60 seconds apart (go tool pprof -diff_base) to isolate leaking call stacks quickly.',
        'In pgx/v5, failing to call rows.Close() or defer tx.Rollback(ctx) leaks the acquired pool connection until MaxConnLifetime expires, mimicking a PgBouncer outage. Verify pgxpool_acquired_conns vs pgxpool_max_conns alongside PgBouncer SHOW POOLS.',
        'Note: Go pgx/v5 defaults to QueryExecModeCacheStatement (prepared statement caching per connection), which provides ~18% lower CPU on session-pooled databases.'
      ]
    },
    {
      filename: 'RUNBOOK-063-k8s-hpa-thrashing.md',
      title: 'RUNBOOK-063: Kubernetes HPA Scale Thrashing & Pod Disruption Budgets',
      region: 'global',
      topics: [
        'Aggressive HPA scale-down windows during spiky commerce traffic cause repeated JVM/Go cold starts and connection pool churn against PgBouncer. Standardize behavior.scaleDown.stabilizationWindowSeconds: 300 and max 15% pods removed per minute.',
        'Ensure PodDisruptionBudget minAvailable >= 75% on all Tier-0 deployments and configure preStop sleep 10s hooks so Envoy stops routing traffic to terminating endpoints before pods close listening sockets.',
        'Correlate kube_pod_status_phase and kube_endpoint_address_not_ready events with ingress 503 spikes before suspecting database degradation.'
      ]
    }
  ];

  for (const ex of extraServices) {
    const detailedBody = `# ${ex.title}\n\n- **Scope**: ${ex.region}\n- **Document Type**: Production Operations Reference\n\n` +
      ex.topics.map((t, idx) => `## Section ${idx + 1}: Operational Findings & Procedures\n\n${t}\n\n### Verification Checklist ${idx + 1}\n- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.\n- Cross-check recent deployments in PostgreSQL/YSQL \`deployments\` table within the last 120 minutes.\n- Record verified operational findings and mitigations into the shared Meko \`tracevault-prod-ops\` datapack so subsequent on-call agents avoid redundant root-cause discovery.\n- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.\n`).join('\n');
    docs.push({
      filename: ex.filename,
      datapack: 'primary',
      content: detailedBody,
    });
  }

  // Additional realistic enterprise microservice reference documents (historical incident ledgers,
  // cluster topology inventories, alert catalogs, SLO burn-rate policies, and dependency matrices)
  // to bring the primary knowledge base to ~35,000+ cl100k_base BPE tokens (true enterprise scale).
  const enterpriseModules = [
    {
      filename: 'ALERT-CATALOG-YSQL-AND-STORAGE.md',
      title: 'Enterprise Prometheus & Alertmanager Catalog: YSQL, Storage & Backup Plane',
      domain: 'Database & Storage SRE',
      entries: [
        ['YSQLConnectionSaturationHigh', 'SEV-1', 'pgbouncer_pools_cl_active / pgbouncer_pools_max_conn > 0.90 for 2m', 'RUNBOOK-012', 'Inspect pg_stat_activity for idle-in-transaction leaks, lock waits, or upstream Envoy retry amplification before raising pool sizes.'],
        ['YSQLTabletLeaderSkew', 'SEV-2', 'stddev(yb_tserver_leader_count) / avg(yb_tserver_leader_count) > 0.25 for 10m', 'ADR-001', 'Check yb-master load balancer status and verify preferred zone placement policy matches healthy AZ inventory.'],
        ['YSQLClockSkewApproachingLimit', 'SEV-1', 'chrony_tracking_offset_ms > 200 for 3m', 'POSTMORTEM-2026-11-05', 'Validate UDP/123 and AWS Time Sync 169.254.169.123 reachability before HLC hits 500ms restart read threshold (SQLSTATE 40001).'],
        ['YSQLCompactionBacklogHigh', 'SEV-2', 'rocksdb_num_files_at_level0 > 24 for 15m', 'OPS-ARCHIVE-2026-Q1', 'Throttle batch backfill jobs and verify NVMe IOPS utilization on affected TServer instances.'],
        ['YSQLBackupSnapshotStale', 'SEV-2', 'time() - yb_backup_last_success_timestamp_seconds > 86400', 'OPS-ARCHIVE-2026-Q3', 'Inspect S3 KMS key permissions and snapshot coordinator logs on yb-master leader.'],
        ['YSQLSerializationConflictSpike', 'SEV-1', 'rate(ysql_sqlstate_40001_total[5m]) > 2', 'POSTMORTEM-2026-08-14', 'Identify hot SKU or account row contention via pg_locks and verify deterministic lock ordering or bucket sharding.'],
        ['YSQLReplicationLagXCluster', 'SEV-2', 'yb_xcluster_safe_time_lag_ms > 30000 for 5m', 'OPS-ARCHIVE-2026-Q3', 'Check cross-region WAN packet loss, CDC poller throughput, and target cluster write admission limits.'],
        ['YSQLDiskUtilizationCritical', 'SEV-1', 'node_filesystem_avail_bytes{mountpoint="/mnt/yb"} / node_filesystem_size_bytes < 0.15', 'ADR-001', 'Trigger immediate EBS gp3 volume expansion, prune orphaned WAL segments, and verify TTL expiration jobs.']
      ]
    },
    {
      filename: 'ALERT-CATALOG-MESH-AND-COMPUTE.md',
      title: 'Enterprise Prometheus & Alertmanager Catalog: Service Mesh, Ingress & Kubernetes',
      domain: 'Networking & Compute SRE',
      entries: [
        ['EnvoyRetryAmplificationStorm', 'SEV-1', 'sum(rate(envoy_cluster_upstream_rq_retry[2m])) / sum(rate(envoy_cluster_upstream_rq_total[2m])) > 0.35', 'RUNBOOK-019', 'Clamp retry_on to connect-failure,refused-stream immediately and enforce retry_budget <= 20%. Never restart healthy pods mid-storm.'],
        ['EnvoyUpstreamCircuitBreakerOpen', 'SEV-1', 'rate(envoy_cluster_upstream_rq_pending_overflow[2m]) > 50', 'ADR-004', 'Correlate pending overflow with downstream latency spikes and verify outlier detection ejection percentage has not exceeded 30%.'],
        ['IstioVirtualServiceMergeDrift', 'SEV-2', 'istio_config_validation_warnings_total > 0', 'OPS-ARCHIVE-2026-Q2', 'Audit route-level retry blocks for missing retry_budget overrides introduced during VirtualService edits.'],
        ['CoreDNSConntrackDropSpike', 'SEV-2', 'rate(node_nf_conntrack_drop_total[5m]) > 5', 'RUNBOOK-037', 'Check nf_conntrack_count vs nf_conntrack_max and confirm NodeLocal DNSCache TCP fallback is active on impacted worker nodes.'],
        ['GRPCKeepaliveGoAwayBurst', 'SEV-2', 'rate(grpc_server_goaway_enhance_your_calm_total[5m]) > 10', 'POSTMORTEM-2026-09-29', 'Verify client keepalive Time >= 120s and server EnforcementPolicy.MinTime <= 60s across service deployment manifests.'],
        ['K8sHPAThrashingDetected', 'SEV-2', 'changes(kube_horizontalpodautoscaler_status_current_replicas[15m]) > 4', 'RUNBOOK-063', 'Confirm scaleDown stabilizationWindowSeconds=300 and verify PodDisruptionBudget minAvailable >= 75%.'],
        ['OCSPStapleExpirationWarning', 'SEV-2', 'envoy_ssl_ocsp_staple_remaining_seconds < 43200', 'POSTMORTEM-2026-10-18', 'Switch OCSP fetcher to redundant CA responder endpoint and confirm soft-fail grace window.'],
        ['JVMAllocationStallDetected', 'SEV-2', 'rate(jvm_gc_allocation_stalls_total[5m]) > 1', 'RUNBOOK-051', 'Capture 30-second JFR recording and verify container memory limit provides >= 25% native headroom above -Xmx.']
      ]
    },
    {
      filename: 'ALERT-CATALOG-STREAMING-AND-CACHE.md',
      title: 'Enterprise Prometheus & Alertmanager Catalog: Kafka Streaming & Redis Cache Plane',
      domain: 'Streaming & Caching SRE',
      entries: [
        ['KafkaConsumerLagCritical', 'SEV-2', 'sum by (consumergroup, topic) (kafka_consumergroup_lag) > 250000', 'RUNBOOK-024', 'Determine single-partition poison pill vs fleet-wide downstream slowdown before scaling consumer replicas.'],
        ['KafkaDLQSurgeDetected', 'SEV-2', 'rate(kafka_topic_messages_in_total{topic=~".*\\.dlq"}[5m]) > 50', 'RUNBOOK-024', 'Inspect x-error-class and x-schema-id headers via kcat; halt schema publisher if BACKWARD_TRANSITIVE violated.'],
        ['KafkaRebalanceLoopActive', 'SEV-2', 'rate(kafka_consumer_rebalance_total[10m]) > 3', 'ADR-011', 'Check max.poll.interval.ms breaches and verify CooperativeStickyAssignor with static group.instance.id.'],
        ['RedisEvictionRateHigh', 'SEV-2', 'rate(redis_evicted_keys_total[5m]) > 1000', 'RUNBOOK-031', 'Run --bigkeys on replica, inspect mem_fragmentation_ratio, and enable stale-while-revalidate grace flag if downstream DB QPS climbs.'],
        ['RedisHotKeySaturation', 'SEV-2', 'redis_cpu_sys_seconds_total + redis_cpu_user_seconds_total > 0.85 on single shard', 'ADR-015', 'Enable 8-way hash-salted shard replication ({key}:s0..s7) and process-local singleflight coalescing.'],
        ['GoGoroutineLeakWarning', 'SEV-2', 'go_goroutines > 15000 for 10m', 'RUNBOOK-058', 'Collect 60-second diff pprof goroutine dump and audit unclosed pgx.Rows iterators and missing ctx cancellation.']
      ]
    }
  ];

  for (const mod of enterpriseModules) {
    let md = `# ${mod.title}\n\n- **Domain**: ${mod.domain}\n- **Catalog Revision**: 2026.12-r4\n\n`;
    for (const [name, sev, expr, ref, action] of mod.entries) {
      md += `## Alert: \`${name}\` (${sev})\n\n`;
      md += `- **PromQL Expression**: \`${expr}\`\n`;
      md += `- **Primary Reference**: \`${ref}\`\n`;
      md += `- **Immediate Triage Action**: ${action}\n\n`;
      md += `### Escalation & Telemetry Correlation Protocol\n`;
      md += `1. Query PostgreSQL/YSQL \`incidents\` and \`deployments\` tables for any release in the last 90 minutes touching the affected \`service_id\` or its shared cluster dependencies.\n`;
      md += `2. Capture 5-minute window of \`telemetry_snapshots\` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.\n`;
      md += `3. Retrieve prior verified learnings from Meko Datapack \`tracevault-prod-ops\` using \`context_search\` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.\n`;
      md += `4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.\n\n`;
    }
    docs.push({ filename: mod.filename, datapack: 'primary', content: md });
  }

  // Generate 5 quarterly regional incident & change review digests (dense structured SRE history across 5 regions/clusters)
  const regionalDigests = [
    { filename: 'CHANGE-DIGEST-2026-09-us-east-1.md', region: 'us-east-1', cluster: 'yb-prod-us-east-01', month: '2026-09' },
    { filename: 'CHANGE-DIGEST-2026-10-eu-west-1.md', region: 'eu-west-1', cluster: 'yb-prod-eu-west-02', month: '2026-10' },
    { filename: 'CHANGE-DIGEST-2026-11-us-west-2.md', region: 'us-west-2', cluster: 'yb-prod-us-west-03', month: '2026-11' },
    { filename: 'CHANGE-DIGEST-2026-11-us-east-1.md', region: 'us-east-1', cluster: 'yb-prod-us-east-01', month: '2026-11' },
    { filename: 'CHANGE-DIGEST-2026-12-pre-peak-readiness.md', region: 'global', cluster: 'yb-prod-all', month: '2026-12' },
  ];

  const subsystems = [
    { name: 'checkout-ledger', stack: 'Java 21 / Spring Boot / HikariCP / PostgreSQL JDBC 42.7', slo: '120ms p99', notes: 'Ledger posting hot path requires strict double-entry balance validation and deterministic account-ID locking.' },
    { name: 'billing-settlement', stack: 'Go 1.24 / pgx/v5 / Istio VirtualService', slo: '150ms p99', notes: 'Multi-currency settlement batch writer executing idempotent journal entries and Kafka settlement feeds.' },
    { name: 'inventory-allocator', stack: 'Go 1.24 / pgx/v5 / Redis Cluster 7.2', slo: '95ms p99', notes: 'Bucketed SKU inventory allocator with 16 sub-shards per high-velocity SKU and singleflight cache protection.' },
    { name: 'fraud-scorer', stack: 'Python 3.12 / Go gRPC sidecar / Feature Store', slo: '80ms p99', notes: 'Real-time risk inference pipeline with strict gRPC deadline propagation and 120s HTTP/2 keepalive alignment.' },
    { name: 'order-events', stack: 'Java 21 / Kafka Streams / CooperativeStickyAssignor', slo: '250ms p99', notes: 'Order lifecycle event router maintaining Avro BACKWARD_TRANSITIVE schemas and rate-limited DLQ replay.' },
    { name: 'catalog-cache', stack: 'Rust Tokio / Redis Cluster / Envoy Edge', slo: '25ms p99', notes: 'Globally distributed product pricing cache with XFetch early refresh and 8-way hash-salted hot key shards.' },
  ];

  for (const dig of regionalDigests) {
    let md = `# Production Change & Reliability Review Digest: ${dig.month} (${dig.region} / ${dig.cluster})\n\n`;
    md += `- **Review Window**: ${dig.month}-01 to ${dig.month}-28\n- **Region**: \`${dig.region}\`\n- **Primary YSQL Cluster**: \`${dig.cluster}\`\n- **Governance Status**: Audited & Archived\n\n`;
    for (let i = 0; i < subsystems.length; i++) {
      const sub = subsystems[i];
      md += `## ${i + 1}. Service Review: \`${sub.name}\` (${dig.region})\n\n`;
      md += `- **Runtime Stack**: ${sub.stack}\n- **Target SLO**: ${sub.slo}\n- **Operational Profile**: ${sub.notes}\n\n`;
      md += `### Observed Production Telemetry & Release Audits (${dig.month})\n`;
      md += `During the ${dig.month} window in \`${dig.region}\`, \`${sub.name}\` completed 14 standard progressive canary rollouts (5% -> 25% -> 50% -> 100%) with automated Prometheus SLO gate validation. Median CPU utilization stayed between 38% and 56% during peak diurnal traffic, while p99 latency remained within 72% of its ${sub.slo} budget. Connection pool headroom against \`${dig.cluster}\` remained below 64% in session pooling mode with zero leaked idle-in-transaction PIDs exceeding the 15-second termination guardrail.\n\n`;
      md += `### Capacity, Chaos & Incident Readiness Notes\n`;
      md += `1. **Failover & Resilience**: Simulated single-AZ pod drain and YB-TServer tablet leader stepdown completed within 3.4s with < 0.05% transient retry overhead under ADR-004 compliant \`connect-failure,refused-stream\` retry policies.\n`;
      md += `2. **Observability Hygiene**: W3C TraceContext spans linked ingress Envoy access logs directly to YSQL query comments and Prometheus golden-signal dashboards. No PII or bearer credentials were detected during automated log scrubbing audits.\n`;
      md += `3. **Open Engineering Debt**: Teams investigating future PgBouncer density optimizations noted that switching from \`session\` pooling to \`transaction\` pooling would reduce backend YB-TServer RAM usage by ~40%, but formal driver protocol stress testing remained unscheduled as of ${dig.month}.\n\n`;
    }
    docs.push({ filename: dig.filename, datapack: 'primary', content: md });
  }

  return docs;
}

export function generateCorpus() {
  fs.mkdirSync(CONFIG.corpusDir, { recursive: true });
  const docs = buildDocs();
  const manifest = [];
  let totalTokens = 0;
  let totalBytes = 0;

  for (const doc of docs) {
    const outPath = path.join(CONFIG.corpusDir, doc.filename);
    fs.writeFileSync(outPath, doc.content, 'utf8');
    const tokens = countTokens(doc.content);
    const bytes = Buffer.byteLength(doc.content, 'utf8');
    totalTokens += tokens;
    totalBytes += bytes;
    manifest.push({
      filename: doc.filename,
      path: `corpus/${doc.filename}`,
      datapack: doc.datapack,
      tokens,
      bytes,
    });
  }

  const summary = {
    generated_at: new Date().toISOString(),
    document_count: manifest.length,
    total_tokens_cl100k: totalTokens,
    total_bytes: totalBytes,
    documents: manifest,
  };
  fs.writeFileSync(path.join(CONFIG.corpusDir, '_manifest.json'), JSON.stringify(summary, null, 2), 'utf8');
  return summary;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const summary = generateCorpus();
  console.log(JSON.stringify({
    document_count: summary.document_count,
    total_tokens_cl100k: summary.total_tokens_cl100k,
    total_bytes: summary.total_bytes,
  }, null, 2));
}
