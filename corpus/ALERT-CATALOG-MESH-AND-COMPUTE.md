# Enterprise Prometheus & Alertmanager Catalog: Service Mesh, Ingress & Kubernetes

- **Domain**: Networking & Compute SRE
- **Catalog Revision**: 2026.12-r4

## Alert: `EnvoyRetryAmplificationStorm` (SEV-1)

- **PromQL Expression**: `sum(rate(envoy_cluster_upstream_rq_retry[2m])) / sum(rate(envoy_cluster_upstream_rq_total[2m])) > 0.35`
- **Primary Reference**: `RUNBOOK-019`
- **Immediate Triage Action**: Clamp retry_on to connect-failure,refused-stream immediately and enforce retry_budget <= 20%. Never restart healthy pods mid-storm.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `EnvoyUpstreamCircuitBreakerOpen` (SEV-1)

- **PromQL Expression**: `rate(envoy_cluster_upstream_rq_pending_overflow[2m]) > 50`
- **Primary Reference**: `ADR-004`
- **Immediate Triage Action**: Correlate pending overflow with downstream latency spikes and verify outlier detection ejection percentage has not exceeded 30%.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `IstioVirtualServiceMergeDrift` (SEV-2)

- **PromQL Expression**: `istio_config_validation_warnings_total > 0`
- **Primary Reference**: `OPS-ARCHIVE-2026-Q2`
- **Immediate Triage Action**: Audit route-level retry blocks for missing retry_budget overrides introduced during VirtualService edits.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `CoreDNSConntrackDropSpike` (SEV-2)

- **PromQL Expression**: `rate(node_nf_conntrack_drop_total[5m]) > 5`
- **Primary Reference**: `RUNBOOK-037`
- **Immediate Triage Action**: Check nf_conntrack_count vs nf_conntrack_max and confirm NodeLocal DNSCache TCP fallback is active on impacted worker nodes.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `GRPCKeepaliveGoAwayBurst` (SEV-2)

- **PromQL Expression**: `rate(grpc_server_goaway_enhance_your_calm_total[5m]) > 10`
- **Primary Reference**: `POSTMORTEM-2026-09-29`
- **Immediate Triage Action**: Verify client keepalive Time >= 120s and server EnforcementPolicy.MinTime <= 60s across service deployment manifests.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `K8sHPAThrashingDetected` (SEV-2)

- **PromQL Expression**: `changes(kube_horizontalpodautoscaler_status_current_replicas[15m]) > 4`
- **Primary Reference**: `RUNBOOK-063`
- **Immediate Triage Action**: Confirm scaleDown stabilizationWindowSeconds=300 and verify PodDisruptionBudget minAvailable >= 75%.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `OCSPStapleExpirationWarning` (SEV-2)

- **PromQL Expression**: `envoy_ssl_ocsp_staple_remaining_seconds < 43200`
- **Primary Reference**: `POSTMORTEM-2026-10-18`
- **Immediate Triage Action**: Switch OCSP fetcher to redundant CA responder endpoint and confirm soft-fail grace window.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

## Alert: `JVMAllocationStallDetected` (SEV-2)

- **PromQL Expression**: `rate(jvm_gc_allocation_stalls_total[5m]) > 1`
- **Primary Reference**: `RUNBOOK-051`
- **Immediate Triage Action**: Capture 30-second JFR recording and verify container memory limit provides >= 25% native headroom above -Xmx.

### Escalation & Telemetry Correlation Protocol
1. Query PostgreSQL/YSQL `incidents` and `deployments` tables for any release in the last 90 minutes touching the affected `service_id` or its shared cluster dependencies.
2. Capture 5-minute window of `telemetry_snapshots` (active connections, pool wait p99, error rate, retry amplification, CPU saturation) to establish whether degradation is upstream-induced or storage-bound.
3. Retrieve prior verified learnings from Meko Datapack `tracevault-prod-ops` using `context_search` before executing emergency configuration changes, ensuring previous postmortem guardrails are respected.
4. Record all mitigation commands, config diffs, and rollback verification criteria into an auditable Meko Artifact upon closure.

