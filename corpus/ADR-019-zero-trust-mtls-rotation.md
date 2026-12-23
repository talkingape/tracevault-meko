# ADR-019: Zero-Trust Workload Identity & Automated mTLS Certificate Rotation

- **Status**: Accepted
- **Owners**: Platform Security Engineering

## SPIFFE/SPIRE Rotation Mechanics

All service-to-service traffic enforces STRICT mutual TLS using short-lived X.509 SVIDs (24-hour TTL, rotated at 50% lifetime via Envoy Secret Discovery Service). Workload certificates never touch persistent volumes; they reside exclusively in tmpfs memory mounts.

If the SPIRE agent loses connectivity to the upstream CA server, Envoy continues serving traffic with cached SVIDs for the remaining 12 hours while firing a SEV-2 alert (`spire_svid_rotation_failed`). Root CA rotation uses dual-trust-bundle overlap windows of 72 hours.

