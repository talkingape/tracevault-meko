# TraceVault — Multi-Agent Collective Memory, 2-Minute Auditable Decision Tracing & Context Efficiency Engine

> Built for **ContextCon: Remember Everything** (YugabyteDB Meko) — targeting **Grand Prize** & **Best Use of Shared Memory**.
>
> - **Live Interactive Console (GitHub Pages)**: https://talkingape.github.io/tracevault-meko/
> - **Repository & Release v0.1.0**: https://github.com/talkingape/tracevault-meko
> - **Demo Video (1080p Walkthrough)**: _To be linked upon YouTube upload (`tracevault-meko-demo.mp4` synthesized and verified)_

**TraceVault** solves the four hardest production failures of multi-agent SRE/engineering systems:
1. **Context Silos & Repeated Discovery** → **Never Solve It Twice**: One agent's verified root-cause learning is promoted into **Meko Collective Memory** + **SHA-256 Artifacts** so completely independent agents in other regions/services resolve variant incidents on Search #1.
2. **Black-Box Unauditable Decisions** → **Show Your Work (2-Minute Decision Trace)**: Every turn combines native Meko conversation traces (`calls[].steps[]`, `reasoning`, `plan`, memory bindings), PostgreSQL/YSQL structured SQL evidence, rejected noise accounting, and 6 deterministic SOC2 governance controls.
3. **Knowledge Blind Spots** → **Closed-Loop Self-Learning**: Real poor searches trigger Meko's native **Context Gaps** (`/questions`), which `FixerAgent` closes via `/questions/teach` so future agents never hit the same gap.
4. **Prompt Bloat & Token Burn** → **Verifiable Token Efficiency**: Exact `cl100k_base` BPE benchmark over a 28-document (**27,973-token**) engineering corpus proves **96.59% prompt token savings (29.33x compression)** at **100% expected-evidence recall** and **165.0ms p50 local latency**.

---

## Architecture

```mermaid
flowchart LR
  subgraph PG["PostgreSQL 16 / YugabyteDB YSQL (Structured Data Plane)"]
    T1["services & deployments (config_diff)"]
    T2["incidents & telemetry_snapshots"]
    T3["audit_verdicts (cross-linked to Meko IDs)"]
  end

  subgraph AGENTS["TraceVault 4-Agent Engine (Stage A Cold Start → Stage B Zero-Repeat)"]
    A1["1. TriageAgent"] --> A2["2. InvestigatorAgent"]
    A2 --> A3["3. FixerAgent"]
    A3 --> A4["4. AuditorAgent"]
  end

  subgraph MEKO["Local YugabyteDB Meko v1.20261215.0 (MCP /mcp + REST /api/v1)"]
    M1["Projects & Governed Datapacks\n(tracevault-prod-ops, tracevault-platform-arch)"]
    M2["Knowledge Base\n(28 Docs, 27,973 tok · MiniLM + Reranker)"]
    M3["Shared Memory & Collective Promotion\n(memory_add, filters, memory_promote → KB)"]
    M4["Native Context Gaps (/questions & /teach)"]
    M5["SHA-256 Artifacts (Patches, Runbooks, Traces)"]
    M6["Call Log, Memory Map (PCA) & Metrics"]
  end

  subgraph UI["Dual-Mode Web Console (web/)"]
    U1["Live Mode (server.mjs → Meko + Postgres)"]
    U2["Static Snapshot Mode (GitHub Pages Ready)"]
  end

  PG <--> AGENTS
  AGENTS <-->|Streamable HTTP MCP + REST| MEKO
  MEKO --> UI
  PG --> UI
```

---

## Full YugabyteDB Meko Primitive Coverage (v1.20261215.0)

| Meko Primitive | Real Protocol / Endpoint Used | Role in TraceVault |
|---|---|---|
| **Projects & Folders** | MCP `project_create`, `project_describe`, REST `/projects/:id/stats` | Organizes governed datapacks under `TraceVault-SRE` (`incidents`, `architecture`) |
| **Governed Datapacks** | MCP `datapack_create`, `datapack_update`, `datapack_describe`, `datapack_metrics` | Separates operational incident memory (`tracevault-prod-ops`) from architecture ADRs (`tracevault-platform-arch`) |
| **Knowledge Base (Hybrid + Rerank)** | MCP `knowledgebase_upload_file`, `knowledgebase_document_status`, `context_search` | Indexes 28 engineering docs (27,973 tokens) with local `Xenova/all-MiniLM-L6-v2` + `Xenova/ms-marco-MiniLM-L-6-v2` cross-encoder |
| **Conversations & Decision Traces** | MCP `conversation_create`, `conversation_add_message` (`reasoning`, `plan`), REST `/conversations/:cid` | Captures per-turn reasoning, plans, bound memories, and native call step timings (`ms`) |
| **Shared Memory & Pre-Vector Filters** | MCP `memory_add`, `memory_search` (`filters`), `memory_get_all` | Stores structured incident learnings with provenance metadata (`incident_id`, `service`, `failure_class`, `verified`) |
| **Collective Memory Promotion** | MCP `memory_promote`, `memory_get_all(promoted:true)` | Atomically promotes verified Stage A root cause into Collective Memory + KB vector index (`rerank_score: 0.9998` in Stage B) |
| **Native Context Gaps** | REST `GET /datapacks/:id/questions`, `POST .../questions/teach` | Detects undocumented `SQLSTATE 26000` PgBouncer tx-pool gap in Stage A and permanently teaches Meko |
| **Content-Addressed Artifacts** | MCP `artifact_put`, `artifact_get`, REST `/datapacks/:id/artifacts` | Persists and SHA-256 verifies hotfix patches, `RUNBOOK-YSQL-042-v2.md`, and signed Decision Trace JSONs |
| **Observability & Semantic Maps** | REST `/memory-map`, `/search-map`, `/usage`, `/calls`, `PUT /settings/call-contents` | Renders interactive 2D PCA Semantic Memory Constellation and step-level p50/p95 telemetry |
| **Postgres / YSQL Structured Fusion** | Live isolated PostgreSQL 16 (`pg`, YSQL-compatible DDL) | Correlates live deployment `config_diff`, connection pool saturation, and audit verdicts with Meko semantic IDs |

---

## Reproducible Measured Results (Real Local Meko + PostgreSQL 16)

All numbers below come directly from live execution (`node src/run-benchmark.mjs`) with exact `cl100k_base` BPE counting (`gpt-tokenizer`), zero mocked responses, and zero fabricated metrics:

| Metric | Baseline (Full Context Stuffing) | Meko Engineered Context | Result |
|---|---:|---:|---:|
| **Primary Corpus Scale** | 28 docs + memories (**28,630 tok/turn**) | Hybrid vector + FTS5 + cross-encoder | Real enterprise scale |
| **Total Prompt Context (12 queries)** | **343,560 tokens** ($1.0307 @ $3/1M) | **11,713 tokens** ($0.0351 @ $3/1M) | **96.59% saved (29.33x compression)** |
| **Avg Context / Query** | 28,630 tokens | **976 tokens** | **-27,654 tokens/query** |
| **Meko Native Efficiency API** | — | `datapack_metrics` | **97% saved** |
| **Expected Evidence Recall (10 answerable)** | 100% (max noise) | **100.0%** | Zero missed target evidence |
| **Mean Precision@K** | ~3.6% (1/28 docs) | **70.4%** | ~20x higher signal density |
| **Stage A → B Duplicate Interception** | 0.0% (cold silo) | **100.0%** | Stage B Search #1 rerank **0.9998** |
| **Stage A → B MTTR** | 420s (`checkout-ledger`, us-east-1) | **55s** (`billing-settlement`, eu-west-1) | **-86.9% MTTR reduction** |
| **Metadata Pre-Filter Purity (`filters`)** | N/A | **100.0%** | Zero cross-service leakage |
| **Cold-Start Context Gap Detection** | 0.0% | **100.0%** | Native Meko `/questions` |
| **Local Retrieval Latency (p50 / p95)** | N/A | **165.0 ms / 210.9 ms** | 100% local CPU/ONNX |

---

## One-Command Quick Start (100% Isolated, Zero Host Pollution)

TraceVault runs Meko in a dedicated local directory (`.meko-data`, port `17777`, telemetry `call_home` disabled) and PostgreSQL 16 in `.pg-data` (port `15432`). It **never** touches `~/.meko` or modifies host AI CLI configs.

```bash
# 1. Install Node dependencies (pg + gpt-tokenizer)
npm install

# 2. Start isolated Meko + PostgreSQL 16
npm run meko:start

# 3. Run full Stage A -> Stage B demo + 12-query reproducible benchmark
npm run benchmark

# 4. Run full automated end-to-end test suite
npm test

# 5. Launch Dual-Mode Web Console (Live Meko + Static Snapshot)
npm run serve
# Open http://127.0.0.1:18888

# 6. Cleanly stop isolated background processes when finished
npm run meko:stop
```

### Static Snapshot Mode (GitHub Pages)
The `web/` directory contains `index.html`, `styles.css`, `app.js`, `trace-snapshot.json`, and `trace-snapshot.js` populated from real local runs. Opening `web/index.html` directly or publishing `web/` to GitHub Pages works immediately in **Snapshot Mode** with interactive Stage A → B replay, clickable 2-minute Decision Trace inspection, PCA Semantic Memory Constellation, and benchmark filtering.
