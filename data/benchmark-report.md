# TraceVault Token Efficiency & Retrieval Benchmark Report

- **Generated**: 2026-12-23T01:56:52.457Z
- **Meko Version**: `1.20261215.0` (Embedder: `Xenova/all-MiniLM-L6-v2@751bff37182d3f1213fa05d7196b954e230abad9:q8`, Reranker: `Xenova/ms-marco-MiniLM-L-6-v2@a09144355adeed5f58c8ed011d209bf8ee5a1fec:q8`)
- **Tokenizer**: `cl100k_base (gpt-tokenizer, exact BPE)`
- **Primary Corpus Scale**: 28 engineering documents (**27,973 tokens**; full-context baseline with memories: **28,630 tokens/turn**)

## Executive Summary (Baseline Full Context Stuffing vs Meko Engineered Context)

| Metric | Baseline (Full Stuffing) | Meko Engineered Context | Delta / Result |
|---|---:|---:|---:|
| Total Prompt Context (12 queries, exact `cl100k_base`) | 343,560 tokens | 11,710 tokens | **96.59% saved (29.34x compression)** |
| Avg Context per Query | 28,630 tokens | 976 tokens | **-27,654 tokens/query** |
| Estimated Input Cost (@ $3/1M tokens, 12 queries) | $1.0307 | $0.0351 | **96.59% cost cut** |
| Expected Evidence Recall (10 answerable queries) | 100.0% (at max noise) | **100%** | High-signal retrieval |
| Mean Precision@K (returned chunks/memories) | ~4.5% (1 doc / 22) | **70.4%** | Cross-encoder reranked |
| Duplicate Troubleshooting Interception (Stage A → B) | 0.0% (cold silo) | **100%** | Never Solve It Twice |
| Metadata Pre-Filter Purity (`filters`) | N/A | **100%** | Zero cross-service leakage |
| Cold-Start Gap Detection Accuracy | 0.0% | **100%** | Native Meko Context Gaps |
| End-to-End Local Retrieval Latency (p50 / p95) | N/A | **165.78 ms / 275.77 ms** | Fully local CPU/ONNX |
| Meko Native `datapack_metrics` Efficiency | — | **97% saved** | Native Meko estimate |

## Per-Query Measurements

| ID | Category | Baseline Tokens | Meko Tokens | Saved % | Recall Hit | Precision@K | Latency (ms) | Top Source |
|---|---|---:|---:|---:|:---:|---:|---:|---|
| Q01 | kb_retrieval | 28,630 | 2,575 | 91.01% | PASS | 72% | 165.78 | knowledge_base |
| Q02 | kb_retrieval | 28,630 | 942 | 96.71% | PASS | 38% | 204.4 | knowledge_base |
| Q03 | kb_retrieval | 28,630 | 797 | 97.22% | PASS | 29% | 207.62 | knowledge_base |
| Q04 | kb_retrieval | 28,630 | 849 | 97.03% | PASS | 43% | 174.24 | knowledge_base |
| Q05 | shared_memory_transfer | 28,630 | 1,412 | 95.07% | PASS | 80% | 275.77 | promoted_collective_memory |
| Q06 | shared_memory_transfer | 28,630 | 1,648 | 94.24% | PASS | 100% | 239.79 | promoted_collective_memory |
| Q07 | shared_memory_transfer | 28,630 | 2,698 | 90.58% | PASS | 93% | 174.19 | promoted_collective_memory |
| Q08 | metadata_filtered_recall | 28,630 | 176 | 99.39% | PASS | 50% | 10.18 | memory |
| Q09 | metadata_filtered_recall | 28,630 | 107 | 99.63% | PASS | 100% | 7.26 | memory |
| Q10 | metadata_filtered_recall | 28,630 | 80 | 99.72% | PASS | 100% | 6.18 | memory |
| Q11 | gap_detection | 28,630 | 0 | 100% | PASS | 100% | 7.03 | none (gap) |
| Q12 | gap_detection | 28,630 | 426 | 98.51% | PASS | 100% | 8.01 | memory |
