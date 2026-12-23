# ADR-015: Redis Cluster Cache Stampede Protection & Key Partitioning

- **Status**: Accepted
- **Owners**: Caching & Edge Platform

## Dogpile Prevention

High-read catalog and pricing keys experience 25,000+ QPS. Synchronized TTL expirations cause thundering herds directly onto YugabyteDB read paths. Services MUST combine three defenses: (1) jittered TTLs (+/- 15% random variance), (2) process-local `singleflight` coalescing per key, and (3) probabilistic early recomputation (XFetch) when remaining TTL drops below 10%.

All Redis keys exceeding 2,000 QPS are replicated across 8 hash-salted shards (`{key}:s0..s7`) with client-side random read selection to prevent single-shard CPU saturation on Redis 7.2.

