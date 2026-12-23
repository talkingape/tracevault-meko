# RUNBOOK-051: Java 21 ZGC / G1GC Allocation Stall & Heap Pressure

- **Scope**: us-east-1
- **Document Type**: Production Operations Reference

## Section 1: Operational Findings & Procedures

When checkout-ledger or order-events pods experience periodic 400ms–1200ms latency spikes without corresponding database pool wait increases, inspect jvm_gc_pause_seconds_max and allocation rate metrics.

### Verification Checklist 1
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 2: Operational Findings & Procedures

Generational ZGC (-XX:+UseZGC -XX:+ZGenerational) eliminates stop-the-world pauses under normal heap headroom (<70% live set), but sudden bursty deserialization of 20MB webhook payloads can trigger allocation stalls.

### Verification Checklist 2
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 3: Operational Findings & Procedures

Capture a 30-second JFR flight recording (jcmd 1 JFR.start duration=30s filename=/tmp/alloc.jfr) rather than full heap dumps on live Tier-0 pods to avoid pausing traffic during capture.

### Verification Checklist 3
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 4: Operational Findings & Procedures

Verify container memory limits provide at least 25% native off-heap headroom above -Xmx for Netty direct byte buffers, JDBC driver statement caches, and TLS buffers.

### Verification Checklist 4
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.
