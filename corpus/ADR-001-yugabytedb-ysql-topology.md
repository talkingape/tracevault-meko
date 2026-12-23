# ADR-001: Multi-Region YugabyteDB YSQL Topology & Connection Management

- **Status**: Accepted (Updated 2026-10-04)
- **Owners**: Platform Data Infrastructure (`data-infra@corp.internal`)
- **Applies To**: `checkout-ledger`, `billing-settlement`, `inventory-allocator`, `fraud-scorer`

## Context & Architectural Goals

Our Tier-0 transactional services require strongly consistent ACID semantics across availability zones while sustaining 45,000 sustained YSQL TPS and burst peaks up to 110,000 TPS during seasonal commerce events. Traditional single-primary PostgreSQL clusters hit vertical write ceilings and required disruptive cross-AZ failovers lasting 35 to 90 seconds.

We standardized on YugabyteDB YSQL clusters (`yb-prod-us-east-01`, `yb-prod-eu-west-02`, `yb-prod-us-west-03`) configured with Replication Factor 3 (RF=3) across three availability zones per region. Tablet leaders are pinned to preferred zones near stateless Kubernetes workloads to maintain sub-12ms median read/write round-trips while preserving Raft quorum resilience.

Each YB-TServer exposes YSQL on port 5433 and maintains a PostgreSQL-compatible backend process per client connection. Because each YSQL backend consumes 14–22 MiB of resident memory and incurs connection setup overhead during pod autoscaling surges, direct unpooled connections from 400+ microservice replicas quickly saturate TServer file descriptors and memory budgets.


## Connection Pooling Standards

All Tier-0 and Tier-1 services MUST connect through cluster-local PgBouncer sidecars or dedicated PgBouncer deployment pools rather than opening raw connections directly to YB-TServer nodes. Default baseline pool parameters for session-oriented workloads are:

```ini
[pgbouncer]
pool_mode = session
max_client_conn = 4000
default_pool_size = 64
reserve_pool_size = 16
reserve_pool_timeout = 3
server_idle_timeout = 300
server_lifetime = 3600
query_wait_timeout = 10
```

Smart Driver topology awareness (YugabyteDB JDBC / Go pgx topology-aware pool) is recommended for services performing batch writes across many tablets so queries land directly on tablet leaders and avoid extra RPC hops between TServers.

When scaling beyond 250 application pods per cluster, teams frequently evaluate moving PgBouncer from `session` pooling to `transaction` pooling to multiplex thousands of idle client sockets onto fewer than 500 backend YSQL processes. Note: at the time of this ADR revision, only `session` mode has completed full load testing across Java JDBC and Go pgx services; driver-specific side effects under `transaction` mode have not yet been audited by Platform Data Infra.


## Tablet Splitting, Colocation & Read Isolation

Small reference tables (< 500 MiB) such as currency rates, merchant configuration, and tax jurisdiction tables are placed in colocated databases to eliminate unnecessary tablet proliferation. High-velocity append tables (`ledger_entries`, `settlement_batches`, `audit_events`) use hash-partitioned primary keys combined with monthly range partitioning to prevent hot-tablet leader saturation.

Read-heavy reporting queries use follower reads with `SET yb_read_from_followers = true` and `SET default_transaction_read_only = true` with bounded staleness (`yb_follower_read_staleness_ms = 30000`), offloading analytical dashboards from tablet leaders without risking stale writes on checkout paths.

Hybrid Logical Clock (HLC) skew across TServer nodes must remain strictly below `max_clock_skew_usec = 500000` (500ms). Any host experiencing chrony drift above 200ms triggers a P2 infrastructure alert before read restart errors (`SQLSTATE 40001`) can cascade into customer-facing requests.


## Observability & Alert Thresholds

Every YSQL-backed service exports Prometheus metrics scraped every 15 seconds: `pgbouncer_pools_cl_waiting`, `pgbouncer_pools_maxwait`, `ysql_active_connections`, `ysql_rpc_queue_time_ms`, and `ysql_txn_conflicts_total`.

| Metric | Warning Threshold | Critical (SEV-1) Threshold | Primary Dashboard |
|---|---|---|---|
| `pgbouncer_pools_maxwait` | > 250ms for 2m | > 1000ms for 1m | YSQL Pool Health |
| `ysql_active_connections / max_pool` | > 75% | > 92% | Cluster Saturation |
| `ysql_sqlstate_40001_rate` | > 15/min | > 120/min | Txn Conflict Monitor |
| `p99_db_query_ms` | > 60ms | > 250ms | Service Golden Signals |

All schema migrations execute via online DDL pipelines with `lock_timeout = 2000ms` and `statement_timeout = 30000ms`. Destructive column drops require a two-release expand-and-contract window.

