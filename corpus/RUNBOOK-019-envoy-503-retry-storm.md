# RUNBOOK-019: Envoy & Istio 503 Retry Amplification Storm Response

- **Runbook ID**: RUNBOOK-019
- **Severity**: SEV-1
- **Applies To**: All services behind `envoy-1.31` or `istio-envoy-1.31`

## Recognizing a Retry Storm

A retry storm occurs when upstream error rate triggers cascading proxy retries, multiplying backend request volume by 2.5x–5x. Key signatures:

- `retry_amplification = total_upstream_requests / total_downstream_requests > 2.0`

- Downstream client QPS is flat, yet backend database/service QPS surges 3x–4x simultaneously with error rate spike.

- Envoy access logs show high counts of `UC` (upstream reset before response), `UO` (upstream overflow / circuit breaker), and `503` with `x-envoy-attempt-count: 3` or `4`.


## Emergency Containment Steps

1. **Verify Recent Mesh Config Diff**: Check `deployments.config_diff` for recent changes to `envoy.retry_on`, `envoy.num_retries`, `istio.retry_on`, or `istio.attempts`. Look specifically for unauthorized addition of `5xx` or `reset` to retry conditions.

2. **Clamp Retry Policy Immediately**: Revert `retry_on` to `connect-failure,refused-stream` and set `num_retries: 1` (or `attempts: 1` in Istio VirtualService). Apply `retry_budget.budget_percent: 20` if missing.

3. **Do Not Restart Backend Pods Blindly**: Rolling backend pods during a retry storm reduces available capacity and intensifies retry amplification against surviving replicas.

4. **Verify Pool Drain**: Within 30–60 seconds of clamping retries, confirm `retry_amplification` returns below 1.05x and PgBouncer `cl_waiting` drops to zero before addressing the original root-cause error.

