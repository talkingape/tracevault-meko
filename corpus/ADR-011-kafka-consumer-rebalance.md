# ADR-011: Kafka Event Streaming & Cooperative Consumer Rebalancing

- **Status**: Accepted
- **Owners**: Event Platform Team

## Rebalance Storm Prevention

Stop-the-world eager rebalancing in legacy Kafka consumer groups caused 15–45 second processing stalls during rolling Kubernetes deployments of `order-events` and `settlement-feeder`. All consumer fleets MUST configure `partition.assignment.strategy=org.apache.kafka.clients.consumer.CooperativeStickyAssignor` and static group membership (`group.instance.id`) keyed to StatefulSet pod ordinal.

Session timeouts are standardized at `session.timeout.ms=45000`, `heartbeat.interval.ms=5000`, and `max.poll.interval.ms=300000`. Consumers performing downstream HTTP or DB calls MUST bound batch size (`max.poll.records=100`) so slow downstream dependencies never trigger unintended consumer eviction.


## Schema Evolution & Dead-Letter Routing

All Avro and Protobuf schemas enforce `BACKWARD_TRANSITIVE` compatibility in Schema Registry. Deserialization failures are routed immediately to `<topic>.dlq` with original headers (`x-orig-partition`, `x-orig-offset`, `x-error-class`) rather than blocking partition progress.

