# RUNBOOK-037: Kubernetes CoreDNS Latency & Node Conntrack Exhaustion

- **Runbook ID**: RUNBOOK-037
- **Severity**: SEV-2
- **Applies To**: All EKS / GKE production worker nodes

## Root Cause Indicators

Intermittent 5-second DNS resolution delays (`EAI_AGAIN` / `i/o timeout`) on Linux nodes typically trace to UDP conntrack race conditions or `nf_conntrack_count` approaching `nf_conntrack_max`.

Verify on affected nodes via `sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max` and `conntrack -S` (look for non-zero `insert_failed` or `drop` counters).

Mitigate by ensuring `NodeLocal DNSCache` is enabled (TCP fallback for upstream queries), setting pod `dnsConfig.options: [{name: ndots, value: "2"}]`, and raising `nf_conntrack_max` to 524288 on high-density nodes.

