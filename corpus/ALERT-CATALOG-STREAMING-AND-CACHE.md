# Enterprise Prometheus & Alertmanager Catalog: Kafka Streaming & Redis Cache Plane

- **Domain**: Streaming & Caching SRE
- **Catalog Revision**: 2026.12-r4

## Alert: `KafkaConsumerLagCritical` (SEV-2)

- **PromQL Expression**: `sum by (consumergroup, topic) (kafka_consumergroup_lag) > 250000`
- **Primary Reference**: `RUNBOOK-024`
- **Immediate Triage Action**: Determine single-partition poison pill vs fleet-wide downstream slowdown before scaling consumer replicas.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `KafkaDLQSurgeDetected` (SEV-2)

- **PromQL Expression**: `rate(kafka_topic_messages_in_total{topic=~".*\.dlq"}[5m]) > 50`
- **Primary Reference**: `RUNBOOK-024`
- **Immediate Triage Action**: Inspect x-error-class and x-schema-id headers via kcat; halt schema publisher if BACKWARD_TRANSITIVE violated.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `KafkaRebalanceLoopActive` (SEV-2)

- **PromQL Expression**: `rate(kafka_consumer_rebalance_total[10m]) > 3`
- **Primary Reference**: `ADR-011`
- **Immediate Triage Action**: Check max.poll.interval.ms breaches and verify CooperativeStickyAssignor with static group.instance.id.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `RedisEvictionRateHigh` (SEV-2)

- **PromQL Expression**: `rate(redis_evicted_keys_total[5m]) > 1000`
- **Primary Reference**: `RUNBOOK-031`
- **Immediate Triage Action**: Run --bigkeys on replica, inspect mem_fragmentation_ratio, and enable stale-while-revalidate grace flag if downstream DB QPS climbs.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `RedisHotKeySaturation` (SEV-2)

- **PromQL Expression**: `redis_cpu_sys_seconds_total + redis_cpu_user_seconds_total > 0.85 on single shard`
- **Primary Reference**: `ADR-015`
- **Immediate Triage Action**: Enable 8-way hash-salted shard replication ({key}:s0..s7) and process-local singleflight coalescing.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `GoGoroutineLeakWarning` (SEV-2)

- **PromQL Expression**: `go_goroutines > 15000 for 10m`
- **Primary Reference**: `RUNBOOK-058`
- **Immediate Triage Action**: Collect 60-second diff pprof goroutine dump and audit unclosed pgx.Rows iterators and missing ctx cancellation.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

