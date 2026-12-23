# RUNBOOK-012: YugabyteDB YSQL & PgBouncer Connection Pool Exhaustion

- **Runbook ID**: RUNBOOK-012
- **Severity**: SEV-1 / SEV-2
- **Services**: `checkout-ledger`, `billing-settlement`, `inventory-allocator`, `fraud-scorer`

## Symptoms & Detection

1. `pgbouncer_pools_maxwait` exceeds 1,000ms and application logs emit `SQLTransientConnectionException: Connection is not available, request timed out after 3000ms`.

2. Active connections (`active_conns`) sit at 95–100% of `max_pool_conns` while database CPU may be either saturated (>85%) or deceptively idle (waiting on row locks or idle-in-transaction sessions).

3. Service p99 latency spikes 10x–30x above SLO and HTTP 503 error rate climbs rapidly.


## Immediate Diagnostic SQL Queries

Connect to the PgBouncer admin console (`psql -p 6432 -U pgbouncer pgbouncer`) and run:

```sql
SHOW POOLS;
SHOW STATS;
SHOW CLIENTS;
SHOW SERVERS;
```

Inspect active and blocked YSQL sessions directly on the YB-TServer:

```sql
SELECT pid, usename, application_name, state, wait_event_type, wait_event,
       now() - query_start AS duration, left(query, 120) AS query_snippet
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY duration DESC
LIMIT 25;
```

Check for long-running `idle in transaction` sessions holding backend slots:

```sql
SELECT count(*), state, wait_event
FROM pg_stat_activity
GROUP BY state, wait_event
ORDER BY count DESC;
```


## Standard Mitigation Procedures

1. **Kill Idle-in-Transaction Leaks**: If > 20% of slots are `idle in transaction` for > 30 seconds, verify `idle_in_transaction_session_timeout = 15000` is active and terminate leaked PIDs via `SELECT pg_terminate_backend(pid)`.

2. **Check Recent Deployments**: Inspect the last 60 minutes of config diffs in the `deployments` table for changes to `default_pool_size`, `pool_mode`, or ORM transaction boundaries.

3. **Check Upstream Retry Amplification**: Always correlate with Envoy/Istio retry metrics (see RUNBOOK-019). Scaling PgBouncer pool size during an active retry storm often worsens YB-TServer CPU saturation.

4. **Temporary Capacity Relief**: Only if YB-TServer CPU is < 60% and no lock contention exists, raise `default_pool_size` by at most 25% and reload PgBouncer (`RELOAD;`).

Note: This runbook covers general pool saturation, idle-in-transaction leaks, and lock wait queues. It does not document specific SQLSTATE driver protocol errors when switching PgBouncer pooling modes.

