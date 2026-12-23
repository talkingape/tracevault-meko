# Postmortem: 2026-10-18 Checkout Ingress OCSP Stapling Failure (SEV-2)

- **Incident ID**: INC-2026-3602
- **Date**: 2026-10-18 | **Duration**: 22 minutes | **MTTR**: 1320s
- **Service**: `checkout-ledger` edge ingress

## Summary & Root Cause

An upstream CA OCSP responder outage coincided with an expired cached OCSP staple on edge Envoy listeners. Strict mobile SDK clients fell back to synchronous OCSP checks over cellular networks, adding 850ms to cold TLS handshakes.

Fix: extended OCSP staple refresh lead time from 6 hours to 48 hours with soft-fail monitoring and redundant CA responder failover.

