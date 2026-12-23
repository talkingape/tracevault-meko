# Q2 2026 Envoy 1.31 & Istio 1.24 Fleet Upgrade Log

- **Scope**: global
- **Document Type**: Production Operations Reference

## Section 1: Operational Findings & Procedures

Upgraded 1,840 Envoy sidecars from 1.29 to 1.31 across four production clusters. Enabled HTTP/2 overload manager memory triggers at 82% heap to shed non-critical telemetry streams before core checkout RPCs suffer.

### Verification Checklist 1
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 2: Operational Findings & Procedures

Discovered subtle behavioral change in Istio 1.24 VirtualService retry merging: route-level retry blocks completely replace mesh-global defaults rather than merging fields. Teams adding retryOn: 5xx without explicitly re-specifying retry_budget unintentionally bypassed the 20% retry budget cap.

### Verification Checklist 2
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 3: Operational Findings & Procedures

TLS 1.3 resumption ticket rotation was synchronized across ingress gateways using KMS-wrapped shared keys refreshed every 6 hours, improving mobile checkout handshake speed by 42ms.

### Verification Checklist 3
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.

## Section 4: Operational Findings & Procedures

Deprecated legacy Zipkin B3 single-header tracing in favor of W3C TraceContext (traceparent/tracestate) across Java, Go, Rust, and Python services so end-to-end distributed spans correlate directly with YSQL query comments.

### Verification Checklist 4
- Confirm Prometheus alert routing and PagerDuty escalation state match Service Catalog v2.4.
- Cross-check recent deployments in PostgreSQL/YSQL `deployments` table within the last 120 minutes.
- Record verified operational findings and mitigations into the shared Meko `tracevault-prod-ops` datapack so subsequent on-call agents avoid redundant root-cause discovery.
- Verify zero sensitive tokens or customer PII exist in diagnostic transcripts before archiving.
