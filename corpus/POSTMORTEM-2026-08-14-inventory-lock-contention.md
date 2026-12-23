# Postmortem: 2026-08-14 Inventory Allocator YSQL Hot-Row Lock Contention (SEV-1)

- **Incident ID**: INC-2026-2914
- **Date**: 2026-08-14 | **Duration**: 47 minutes | **MTTR**: 2820s
- **Service**: `inventory-allocator` (`yb-prod-us-east-01`)

## Executive Summary

During a limited-edition sneaker launch, 14,000 concurrent checkout requests attempted `SELECT ... FOR UPDATE` on a single `sku_inventory` row (`sku_id = "SKU-99812"`). YSQL tablet leader lock queues backed up past 4 seconds, causing `SQLSTATE 40001` serialization aborts and PgBouncer session pool exhaustion.

Customer impact: 11.4% checkout failure rate for 47 minutes. No double-oversell occurred because transactional isolation held.


## Root Cause & Resolution

Single-row pessimistic locking does not scale horizontally for viral single-SKU flash sales. Mitigation: enabled emergency queue token gating at edge, then refactored `sku_inventory` into 16 deterministic sub-buckets (`sku_id, bucket_id`) with random bucket selection and fallback sweep.

Key takeaway: `SQLSTATE 40001` serialization conflicts on hot keys require bucketed inventory sharding, NOT larger PgBouncer pools.

