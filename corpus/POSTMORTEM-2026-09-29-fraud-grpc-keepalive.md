# Postmortem: 2026-09-29 Fraud Scorer gRPC GOAWAY ENHANCE_YOUR_CALM (SEV-2)

- **Incident ID**: INC-2026-3318
- **Date**: 2026-09-29 | **Duration**: 29 minutes | **MTTR**: 1740s
- **Service**: `fraud-scorer` (`us-west-2`)

## Summary & Root Cause

After upgrading `grpc-go` clients with `Time: 10s` keepalive pings while the server enforced `EnforcementPolicy.MinTime: 60s`, servers issued HTTP/2 `GOAWAY` frames with error code `ENHANCE_YOUR_CALM`. Clients reconnected in synchronized waves, spiking TLS handshakes and p99 latency from 38ms to 640ms.

Fix: aligned client keepalive `Time: 120s`, `PermitWithoutStream: false`, and added automated CI policy lint checking gRPC keepalive alignment across client/server repos.

