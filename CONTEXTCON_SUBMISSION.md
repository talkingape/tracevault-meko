# ContextCon: Remember Everything — Official Submission Draft (`TraceVault`)

## Project Name
**TraceVault** — Multi-Agent Collective Memory, 2-Minute Auditable Decision Tracing & Token-Efficiency Workbench on YugabyteDB Meko + Postgres/YSQL

## One-Line Tagline
**Never Solve It Twice. Show Your Work in 2 Minutes. Cut Prompt Tokens by 96.59%.** — Four autonomous SRE agents sharing governed YugabyteDB Meko datapacks and live PostgreSQL/YSQL telemetry to eliminate context silos, close knowledge gaps, and prove every decision with SHA-256 audit traces.

## Links
- **Live Interactive Web Console (GitHub Pages)**: https://talkingape.github.io/tracevault-meko/
- **GitHub Repository**: https://github.com/talkingape/tracevault-meko
- **Release Tag**: https://github.com/talkingape/tracevault-meko/releases/tag/v0.1.0
- **Demo Video (YouTube, 1080p, 3m30s)**: https://youtu.be/_GxlE1jrGLs

---

## The Problem
Production multi-agent engineering teams hit four compounding context failures:
1. **Context Silos & Repeated Discovery**: When Agent A resolves a complex incident in `us-east-1`, a fresh Agent B handling a variant in `eu-west-1` starts from zero and repeats the entire investigation.
2. **Undocumented Blind Spots**: Static RAG corpora silently return weak or irrelevant chunks when documentation is missing, causing agents to hallucinate instead of closing knowledge gaps.
3. **Black-Box Decisions**: Incident Commanders and SOC2 auditors cannot audit *why* an agent chose a remediation patch, which memories or SQL facts it trusted, or what noise was filtered out.
4. **Prompt Bloat & Token Cost**: Stuffing enterprise runbooks, ADRs, and postmortems (28,630+ tokens/turn) into every agent call burns budget and degrades attention.

---

## Our Solution: TraceVault (Three Pillars on YugabyteDB Meko)

### 1. Never Solve It Twice (Cross-Agent Collective Memory — Stage A → Stage B Proof)
- **Stage A (`INC-2026-4091`, Cold Start — `checkout-ledger`, `us-east-1`, Java JDBC + Envoy)**:
  - `TriageAgent` fuses real PostgreSQL 16 (YSQL-compatible) telemetry/deployment diffs (`deploy-8841`) with Meko `context_search` across two governed datapacks (`tracevault-prod-ops` & `tracevault-platform-arch`).
  - `InvestigatorAgent` retrieves `RUNBOOK-019` & `RUNBOOK-012` while probing the undocumented `PgBouncer transaction pooling + prepared statement SQLSTATE 26000` edge case — triggering a **real native Meko Context Gap** (`/questions`).
  - `FixerAgent` persists the remediation patch (`hotfix-INC-2026-4091-checkout-ledger.patch`) and `RUNBOOK-YSQL-042-v2.md` as **SHA-256 Meko Artifacts**, closes the Context Gap via `/questions/teach`, stores structured learnings, and atomically promotes the verified root cause via `memory_promote` into **Meko Collective Memory + KB vector index**.
  - `AuditorAgent` pulls Meko's native turn-level Decision Traces (`/conversations/:cid`), verifies SHA-256 artifact integrity via `artifact_get`, runs 6 deterministic SOC2 controls (6/6 PASS), and persists a signed Decision Trace artifact + Postgres `audit_verdicts` row.
- **Stage B (`INC-2026-4108`, Zero-Repeat — `billing-settlement`, `eu-west-1`, Go `pgx/v5` + Istio)**:
  - A completely fresh, isolated `TriageAgent-B` (zero shared chat history, different region, different language stack) executes **one** `context_search` and **immediately hits Stage A's Promoted Collective Memory at Rank #1 (`rerank_score: 0.9998`, `origin: fixer-agent-a`)**, plus pre-vector metadata-filtered guardrails (`filters: {failure_class: "ysql_prepared_stmt_tx_pool", verified: true}`).
  - `InvestigatorAgent-B` reuses Stage A's verified `RUNBOOK-YSQL-042-v2.md` via `artifact_get`, confirms the Go `pgx/v5` diff in Postgres in 1 step with **0 Context Gaps**, and `FixerAgent-B` resolves the incident in **55s MTTR vs 420s in Stage A (-86.9%)**.

### 2. Show Your Work (2-Minute Auditable Decision Trace Console)
- Dual-mode Web Console (`Live Meko Mode` + zero-backend `Static Snapshot Mode` deployed on GitHub Pages):
  - **Interactive Stage A → B Replay & Knowledge Lineage SVG**
  - **2-Minute Decision Trace Auditor**: Expandable turn-by-turn inspection of Meko `calls[].steps[]` timings, `reasoning`, `plan`, matched KB/Collective chunks, cross-encoder `rerank_score`, rejected noise tokens, Postgres SQL diffs, and 6/6 compliance badges
  - **Meko PCA Semantic Memory Constellation** (`GET /api/v1/datapacks/:id/memory-map`) + native Context Gaps lifecycle panel
  - **Interactive Search Sandbox** (real-time `/mcp` search + `filters` in Live Mode; instant snapshot exploration on GitHub Pages)

### 3. Verifiable Token Efficiency (Reproducible Local Benchmark)
Measured against real local **`yugabyte/meko v1.20261215.0`** (`Xenova/all-MiniLM-L6-v2` + `Xenova/ms-marco-MiniLM-L-6-v2`) and **PostgreSQL 16** across 28 realistic enterprise engineering documents (**27,973 tokens**; **28,630 tokens/turn** with active + promoted memories) using exact `cl100k_base` BPE counting (`gpt-tokenizer`):

| Metric | Full Context Stuffing | Meko Engineered Context | Measured Gain |
|---|---:|---:|---:|
| **12-Query Total Input Tokens (`cl100k_base`)** | 343,560 tokens | **11,713 tokens** | **96.59% saved (29.33x compression)** |
| **Average Tokens / Query** | 28,630 tokens | **976 tokens** | **-27,654 tokens/query** |
| **Meko Native `datapack_metrics` Savings** | — | **97% saved** | Verified via live `/metrics` |
| **Expected Evidence Recall (10 answerable)** | 100% (max noise) | **100.0%** | Zero missed evidence |
| **Mean Precision@K** | ~3.6% (1/28 docs) | **70.4%** | ~20x higher signal density |
| **Stage A → B Duplicate Interception** | 0.0% | **100.0%** | 3/3 cross-region variants caught |
| **Metadata Pre-Filter Purity (`filters`)** | N/A | **100.0%** | Zero cross-service bleed |
| **Cold-Start Gap Detection Accuracy** | 0.0% | **100.0%** | Native `/questions` tracking |
| **Local Retrieval Latency (p50 / p95)** | N/A | **165.0 ms / 210.9 ms** | 100% local CPU/ONNX |
| **Automated End-to-End Test Suite (`npm test`)** | — | **7 / 7 PASS** | 100% reproducible locally |

---

## Full Meko Primitive Coverage
- **Projects & Folders**: `project_create`, `project_describe`, `/projects/:id/stats`
- **Governed Datapacks**: `datapack_create`, `datapack_update`, `datapack_describe`, `datapack_metrics`
- **Knowledge Base**: `knowledgebase_upload_file`, `knowledgebase_document_status`, hybrid vector + FTS5 + cross-encoder `context_search`
- **Shared Memory & Filters**: `memory_add`, `memory_search` (`filters`), `memory_get_all`
- **Collective Memory Promotion**: `memory_promote` (atomically indexed into KB)
- **Conversations & Native Decision Traces**: `conversation_create`, `conversation_add_message` (`reasoning`, `plan`), `GET /conversations/:cid`
- **Native Context Gaps**: `GET /questions`, `POST /questions/teach`
- **Content-Addressed Artifacts**: `artifact_put`, `artifact_get`, `GET /artifacts`
- **Observability & Maps**: `PUT /settings/call-contents`, `GET /calls`, `/usage`, `/memory-map`, `/search-map`
- **Structured Data Fusion**: Live PostgreSQL 16 (YugabyteDB YSQL-compatible DDL) joining relational incidents, deployments, telemetry, and audit verdicts with Meko semantic IDs.

---

## How to Reproduce Locally
```bash
git clone https://github.com/talkingape/tracevault-meko.git
cd tracevault-meko
npm install
npm run meko:start      # Launches isolated Meko (port 17777) + Postgres (port 15432)
npm run benchmark       # Runs Stage A -> Stage B + 12-query exact cl100k_base benchmark
npm test                # Runs 7/7 end-to-end verification tests
npm run serve           # Opens Dual-Mode Web Console at http://127.0.0.1:18888
npm run meko:stop       # Cleanly stops isolated background processes
```
