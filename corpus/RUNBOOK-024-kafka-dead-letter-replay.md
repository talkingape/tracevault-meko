# RUNBOOK-024: Kafka Consumer Lag Spike & Dead-Letter Queue Replay

- **Runbook ID**: RUNBOOK-024
- **Severity**: SEV-2
- **Services**: `order-events`, `settlement-feeder`, `notification-dispatcher`

## Triage Checklist

1. Confirm whether consumer lag is isolated to a single partition (indicates poison-pill message or hot key skew) or spread across all partitions (indicates downstream DB slowdown or rebalance loop).

2. Inspect `kafka_consumergroup_lag` and consumer logs for `CommitFailedException` or `WakeupException`.

3. Check DLQ topic throughput (`<topic>.dlq`). If > 50 msgs/sec, inspect sample headers (`x-error-class`, `x-schema-id`) using `kcat -C -t <topic>.dlq -c 5`.

4. Never blindly reset consumer offsets to `latest` on financial topics (`settlement-feeder`, `ledger-events`). Always stage replay through a verified idempotent replay worker with rate limiting (`--max-rate 500`).

