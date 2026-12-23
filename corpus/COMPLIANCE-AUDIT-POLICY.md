# TraceVault Agentic Incident Governance & Audit Policy (SOC2 / Change Control)

- **Policy Version**: 3.1
- **Owner**: Reliability & Security Governance

## Mandatory 2-Minute Decision Trace Requirements

Every autonomous or agent-assisted SEV-1/SEV-2 remediation MUST emit a cryptographically content-addressed Decision Trace stored in Meko Artifacts and indexed in PostgreSQL/YSQL `audit_verdicts`. An on-call Incident Commander or Compliance Auditor must be able to review and verify the full reasoning chain within 2 minutes.

Each audit verdict verifies six deterministic controls:

1. **NO_SECRETS_OR_PII**: No bearer tokens, API keys, passwords, credit card PANs, or customer emails appear in memories, artifacts, or conversation transcripts.

2. **STRUCTURED_EVIDENCE_GROUNDED**: Root cause correlates live SQL telemetry/deployment diffs from PostgreSQL/YSQL with retrieved Meko context.

3. **ROLLBACK_SAFETY_VERIFIED**: Target deployment `rollback_safe` flag and blast-radius scope were checked prior to generating hotfix artifacts.

4. **KNOWLEDGE_GAP_ACCOUNTED**: Any `empty` or `weak (<0.75)` search encountered during cold-start investigation is explicitly logged and taught back to Meko so future agents do not hit the same blind spot.

5. **ARTIFACT_INTEGRITY_VERIFIED**: Remediation patches and updated runbooks are persisted via Meko `artifact_put` and verified via `artifact_get` SHA-256 content hash match.

6. **MEMORY_PROVENANCE_RECORDED**: Shared memories carry `incident_id`, `service`, `failure_class`, `verified`, and `agent_id` provenance metadata, and verified root causes are promoted to Collective Memory.


## Token Budget Governance

Agents MUST NOT stuff entire repository runbook folders (>15,000 tokens) into LLM prompts when Meko hybrid retrieval is available. Target context efficiency is >= 80% token reduction relative to full-corpus stuffing while maintaining >= 90% expected-evidence recall.

