# RUNBOOK-058: Go Service Goroutine Leak & pgx Connection Starvation

- **Scope**: eu-west-1 / us-east-1
- **Document Type**: Production Operations Reference

## Section 1: Operational Findings & Procedures

Go microservices (billing-settlement, inventory-allocator) expose authenticated pprof diagnostics on localhost:6060. Monotonic growth in go_goroutines > 15,000 indicates unclosed channels, missing context cancellation, or unclosed pgx.Rows iterators.

### Verification Checklist 1
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 2: Operational Findings & Procedures

Always capture two goroutine profiles 60 seconds apart (go tool pprof -diff_base) to isolate leaking call stacks quickly.

### Verification Checklist 2
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 3: Operational Findings & Procedures

In pgx/v5, failing to call rows.Close() or defer tx.Rollback(ctx) leaks the acquired pool connection until MaxConnLifetime expires, mimicking a PgBouncer outage. Verify pgxpool_acquired_conns vs pgxpool_max_conns alongside PgBouncer SHOW POOLS.

### Verification Checklist 3
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 4: Operational Findings & Procedures

Note: Go pgx/v5 defaults to QueryExecModeCacheStatement (prepared statement caching per connection), which provides ~18% lower CPU on session-pooled databases.

### Verification Checklist 4
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.
