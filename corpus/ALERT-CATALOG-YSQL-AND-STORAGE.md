# Enterprise Prometheus & Alertmanager Catalog: YSQL, Storage & Backup Plane

- **Domain**: Database & Storage SRE
- **Catalog Revision**: 2026.12-r4

## Alert: `YSQLConnectionSaturationHigh` (SEV-1)

- **PromQL Expression**: `pgbouncer_pools_cl_active / pgbouncer_pools_max_conn > 0.90 for 2m`
- **Primary Reference**: `RUNBOOK-012`
- **Immediate Triage Action**: Inspect pg_stat_activity for idle-in-transaction leaks, lock waits, or upstream Envoy retry amplification before raising pool sizes.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `YSQLTabletLeaderSkew` (SEV-2)

- **PromQL Expression**: `stddev(yb_tserver_leader_count) / avg(yb_tserver_leader_count) > 0.25 for 10m`
- **Primary Reference**: `ADR-001`
- **Immediate Triage Action**: Check yb-master load balancer status and verify preferred zone placement policy matches healthy AZ inventory.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `YSQLClockSkewApproachingLimit` (SEV-1)

- **PromQL Expression**: `chrony_tracking_offset_ms > 200 for 3m`
- **Primary Reference**: `POSTMORTEM-2026-11-05`
- **Immediate Triage Action**: Validate UDP/123 and AWS Time Sync 169.254.169.123 reachability before HLC hits 500ms restart read threshold (SQLSTATE 40001).

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `YSQLCompactionBacklogHigh` (SEV-2)

- **PromQL Expression**: `rocksdb_num_files_at_level0 > 24 for 15m`
- **Primary Reference**: `OPS-ARCHIVE-2026-Q1`
- **Immediate Triage Action**: Throttle batch backfill jobs and verify NVMe IOPS utilization on affected TServer instances.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `YSQLBackupSnapshotStale` (SEV-2)

- **PromQL Expression**: `time() - yb_backup_last_success_timestamp_seconds > 86400`
- **Primary Reference**: `OPS-ARCHIVE-2026-Q3`
- **Immediate Triage Action**: Inspect S3 KMS key permissions and snapshot coordinator logs on yb-master leader.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `YSQLSerializationConflictSpike` (SEV-1)

- **PromQL Expression**: `rate(ysql_sqlstate_40001_total[5m]) > 2`
- **Primary Reference**: `POSTMORTEM-2026-08-14`
- **Immediate Triage Action**: Identify hot SKU or account row contention via pg_locks and verify deterministic lock ordering or bucket sharding.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `YSQLReplicationLagXCluster` (SEV-2)

- **PromQL Expression**: `yb_xcluster_safe_time_lag_ms > 30000 for 5m`
- **Primary Reference**: `OPS-ARCHIVE-2026-Q3`
- **Immediate Triage Action**: Check cross-region WAN packet loss, CDC poller throughput, and target cluster write admission limits.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `YSQLDiskUtilizationCritical` (SEV-1)

- **PromQL Expression**: `node_filesystem_avail_bytes{mountpoint="/mnt/yb"} / node_filesystem_size_bytes < 0.15`
- **Primary Reference**: `ADR-001`
- **Immediate Triage Action**: Trigger immediate EBS gp3 volume expansion, prune orphaned WAL segments, and verify TTL expiration jobs.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

