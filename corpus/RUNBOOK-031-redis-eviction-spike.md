# RUNBOOK-031: Redis Cluster Eviction Spike & Memory Fragmentation

- **Runbook ID**: RUNBOOK-031
- **Severity**: SEV-2
- **Services**: `catalog-cache`, `session-store`, `rate-limiter`

## Diagnostic Procedure

1. Run `INFO memory` and `INFO stats` on affected Redis shards. Check `evicted_keys`, `mem_fragmentation_ratio`, and `used_memory_rss`.

2. If `mem_fragmentation_ratio > 1.8`, inspect whether active defragmentation (`activedefrag yes`) is paused due to CPU thresholds.

3. Run `redis-cli --hotkeys` or `--bigkeys` on a replica (never primary during peak!) to locate unbounded hash/list structures or missing TTLs.

4. If a cache stampede is saturating downstream YSQL, enable stale-while-revalidate grace mode in the feature flag console (`cache.serve_stale_on_error = true`) for up to 10 minutes while scaling shards.

