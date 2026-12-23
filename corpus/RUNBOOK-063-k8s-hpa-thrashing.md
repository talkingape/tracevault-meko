# RUNBOOK-063: Kubernetes HPA Scale Thrashing & Pod Disruption Budgets

- **Scope**: global
- **Document Type**: Production Operations Reference

## Section 1: Operational Findings & Procedures

Aggressive HPA scale-down windows during spiky commerce traffic cause repeated JVM/Go cold starts and connection pool churn against PgBouncer. Standardize behavior.scaleDown.stabilizationWindowSeconds: 300 and max 15% pods removed per minute.

### Verification Checklist 1
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 2: Operational Findings & Procedures

Ensure PodDisruptionBudget minAvailable >= 75% on all Tier-0 deployments and configure preStop sleep 10s hooks so Envoy stops routing traffic to terminating endpoints before pods close listening sockets.

### Verification Checklist 2
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 3: Operational Findings & Procedures

Correlate kube_pod_status_phase and kube_endpoint_address_not_ready events with ingress 503 spikes before suspecting database degradation.

### Verification Checklist 3
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.
