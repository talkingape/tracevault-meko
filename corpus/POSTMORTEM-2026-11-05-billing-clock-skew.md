# Postmortem: 2026-11-05 Billing Settlement HLC Clock Skew Read Restarts (SEV-1)

- **Incident ID**: INC-2026-3844
- **Date**: 2026-11-05 | **Duration**: 34 minutes | **MTTR**: 2040s
- **Service**: `billing-settlement` (`yb-prod-eu-west-02`)

## Summary & Root Cause

A misconfigured VPC security group blocked UDP/123 NTP synchronization on two YB-TServer instances in `eu-west-1b`. After 11 days, clock drift crossed 480ms, triggering YugabyteDB Hybrid Logical Clock read restart errors (`Restart read required`, `SQLSTATE 40001`) and elevated commit latency.

Fix: restored AWS Time Sync Service (`169.254.169.123`) route, migrated chrony to PTP hardware clock where available, and added an automated alert when `chrony_tracking_offset_ms > 150`.

