# RUNBOOK-044: gRPC Cascading Deadline Exceeded & Threadpool Starvation

- **Runbook ID**: RUNBOOK-044
- **Severity**: SEV-2
- **Services**: `fraud-scorer`, `risk-orchestrator`, `checkout-api`

## Investigation & Remediation

When upstream gateways time out at 800ms while downstream gRPC handlers lack deadline propagation, zombie RPCs continue consuming CPU and DB connections long after the caller has abandoned the request.

Confirm `grpc-timeout` headers are preserved across every hop and verify handlers check `ctx.Done()` before initiating expensive feature-store or YSQL calls. Enable gRPC server-side `MaxConcurrentStreams` caps and load shedding when queue depth exceeds 2x worker pool size.

