# ADR-004: Envoy & Istio Service Mesh Retry Budgets and Circuit Breaking

- **Status**: Accepted (2026-09-12)
- **Owners**: Core Networking & Mesh Team (`mesh-eng@corp.internal`)
- **Applies To**: All ingress and east-west HTTP/gRPC traffic (`envoy-1.31`, `istio-envoy-1.31`)

## Problem Statement

Unbounded client and proxy retries turn minor backend degradations into full-cluster outages. When a downstream database or connection pool enters saturation and begins returning HTTP 500 or 503 responses, an upstream Envoy proxy configured with `num_retries: 4` on `5xx,reset` immediately multiplies incoming traffic by up to 5x, pinning backend connection pools at 100% utilization and preventing natural recovery even after the underlying fault clears.

This retry amplification feedback loop has caused three of our last five Tier-0 latency cascades. We therefore establish strict mesh-wide retry budgets, per-route idempotency annotations, and outlier detection defaults.


## Mandatory Mesh Retry Policy

1. **Safe vs Mutating Endpoints**: Automatic retries on `5xx` are STRICTLY PROHIBITED on non-idempotent POST/PUT/PATCH endpoints unless the service explicitly honors a cryptographic `Idempotency-Key` header validated within the same ACID transaction.

2. **Default `retry_on` Set**: Standard routes may only retry on `connect-failure,refused-stream,unavailable`. Adding `5xx` or `reset` requires explicit review from Mesh Engineering and MUST be paired with a `retry_budget` cap.

3. **Retry Budget Enforcement**: Every Envoy cluster MUST configure `retry_budget.budget_percent <= 20.0` and `min_retry_concurrency: 3`. When active retries exceed 20% of active requests, Envoy MUST fail fast rather than amplifying load against an already degraded upstream.

```yaml
retry_policy:
  retry_on: connect-failure,refused-stream
  num_retries: 1
  per_try_timeout: 450ms
  retry_back_off:
    base_interval: 25ms
    max_interval: 250ms
circuit_breakers:
  thresholds:
    - max_connections: 1024
      max_pending_requests: 512
      max_retries: 64
      retry_budget:
        budget_percent:
          value: 20.0
        min_retry_concurrency: 3
```


## Outlier Detection & Adaptive Concurrency

Passive health checking ejects upstream pods returning 5 consecutive 5xx responses for a base ejection time of 30 seconds, capped at `max_ejection_percent: 30` so a systemic database bug cannot accidentally eject the entire fleet.

When troubleshooting sudden 503 storms, SREs should immediately inspect `envoy_cluster_upstream_rq_retry` divided by `envoy_cluster_upstream_rq_total`. Any ratio above 2.0x indicates a retry amplification storm that must be clamped before backend pools can drain.


## Istio VirtualService Equivalents

In `eu-west-1` where workloads run on `istio-envoy-1.31`, the equivalent fields reside in `VirtualService.spec.http[].retries` (`attempts`, `perTryTimeout`, `retryOn`) and `DestinationRule.spec.trafficPolicy.connectionPool`. Note that Istio defaults `retryOn` to `connect-failure,refused-stream,unavailable,cancelled,retriable-status-codes`; adding `5xx,reset` in a VirtualService overrides safety defaults and causes identical amplification behavior.

