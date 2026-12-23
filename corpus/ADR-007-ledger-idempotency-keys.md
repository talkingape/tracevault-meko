# ADR-007: Double-Entry Ledger Idempotency & Reconciliation Guarantees

- **Status**: Accepted
- **Owners**: Payments Core & Revenue Infrastructure

## Design Principles

Every financial state transition in `checkout-ledger` and `billing-settlement` MUST be modeled as an immutable double-entry journal posting where sum(debits) == sum(credits) per currency and posting batch. Mutations to posted ledger rows are forbidden at the database trigger and RBAC layer; corrections occur exclusively via compensating reversal entries.

Because payment gateways, mobile clients, and service mesh proxies inevitably retry ambiguous network timeouts, every write request carries a caller-generated UUIDv7 `Idempotency-Key`. The key is persisted in `ledger_idempotency_keys(tenant_id, idempotency_key, request_hash, response_payload, status, expires_at)` inside the exact same YSQL transaction that writes the journal rows.


## Concurrency & Conflict Handling

Concurrent duplicate submissions with identical `Idempotency-Key` serialize on the primary key unique constraint in YSQL. If the `request_hash` differs, the service returns HTTP 409 Conflict immediately without mutating balances. If the original transaction is still in flight, the duplicate receives HTTP 425 Too Early with a `Retry-After: 1` header.

Ledger transactions execute under PostgreSQL `READ COMMITTED` combined with explicit `SELECT ... FOR UPDATE` ordering on account IDs sorted lexicographically to prevent distributed deadlocks across multi-account transfers. Prepared statements are heavily used by the Java JDBC (`checkout-ledger`) and Go pgx (`billing-settlement`) hot paths to minimize SQL parse overhead under steady state.


## Reconciliation Pipeline

An hourly verification job compares sum of `ledger_entries` against `account_balances` materialized snapshots and external Stripe/Adyen settlement feeds. Discrepancies above 0.00 minor units trigger an automatic PagerDuty SEV-1 and freeze outbound payout sweeps until audited.

