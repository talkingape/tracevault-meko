import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from '../src/config.mjs';
import { startMeko, startPostgres, getMekoStatus, getPgStatus } from '../scripts/meko-env.mjs';
import { MekoClient } from '../src/meko-client.mjs';
import { StructuredStore } from '../src/pg-store.mjs';
import { runBenchmark } from '../src/run-benchmark.mjs';
import { createServer } from '../src/server.mjs';
import { countTokens, computeSavings } from '../src/tokenizer.mjs';

describe('TraceVault End-to-End Suite (Real Local Meko + PostgreSQL 16)', () => {
  let snapshot;
  let benchmark;
  let httpServer;
  let webUrl;

  before(async () => {
    startMeko();
    startPostgres();
    benchmark = await runBenchmark({ reuseExistingDemo: false });
    snapshot = JSON.parse(fs.readFileSync(path.join(CONFIG.dataDir, 'trace-snapshot.json'), 'utf8'));

    httpServer = createServer();
    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        webUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
  });

  it('1. Isolated Meko v1.20261215.0 is healthy with local embedder, reranker, and 40 MCP tools', async () => {
    const status = getMekoStatus();
    assert.equal(status.running, true);
    assert.equal(status.version, '1.20261215.0');
    assert.equal(status.context_engine?.state, 'ready');
    assert.equal(status.usage_stats?.enabled, false);

    const meko = new MekoClient();
    const tools = await meko.mcpListTools();
    assert.ok(tools.length >= 38, `Expected >= 38 MCP tools, got ${tools.length}`);
    const names = new Set(tools.map((t) => t.name));
    for (const requiredTool of [
      'datapack_create',
      'datapack_metrics',
      'knowledgebase_upload_file',
      'context_search',
      'memory_add',
      'memory_search',
      'memory_promote',
      'conversation_create',
      'conversation_add_message',
      'artifact_put',
      'artifact_get',
      'project_create',
    ]) {
      assert.ok(names.has(requiredTool), `Missing required MCP tool: ${requiredTool}`);
    }
  });

  it('2. Isolated PostgreSQL 16 structured data plane stores incidents, telemetry, and audit verdicts', async () => {
    const pgSt = getPgStatus();
    assert.equal(pgSt.running, true);

    const pg = new StructuredStore();
    try {
      const summary = await pg.getSnapshotSummary();
      assert.equal(summary.services.length, 4);
      assert.equal(summary.incidents.length, 2);
      assert.equal(summary.verdicts.length, 2);
      for (const inc of summary.incidents) {
        assert.equal(inc.status, 'resolved');
        assert.ok(inc.meko_datapack_id);
        assert.ok(Array.isArray(inc.meko_artifact_hashes) && inc.meko_artifact_hashes.length >= 1);
      }
      assert.equal(summary.verdicts.every((v) => v.policy_passed === true), true);
    } finally {
      await pg.close();
    }
  });

  it('3. Stage A discovers root cause, triggers & teaches real Meko Context Gap, promotes Collective Memory, passes 6/6 controls', () => {
    const a = snapshot.stages.stage_a;
    assert.equal(a.incident_id, 'INC-2026-4091');
    assert.equal(a.policy_passed, true);
    assert.equal(a.policy_checks.length, 6);
    assert.ok(a.promoted_memory_ids.length >= 1, 'Stage A must promote at least 1 collective memory');
    assert.ok(a.runbook_artifact_hash && a.runbook_artifact_hash.length === 64);
    assert.ok(a.timeline[2].taught_gaps.length >= 1, 'Stage A must teach at least 1 real Meko Context Gap');
    assert.ok(a.native_meko_traces.length >= 3, 'Must capture native Meko conversation traces');
    assert.ok(a.token_accounting.savings_pct >= 80, `Expected >= 80% token savings, got ${a.token_accounting.savings_pct}%`);
  });

  it('4. Stage B fresh cold-session agent hits Stage A Promoted Collective Memory on Search #1 (Never Solve It Twice)', () => {
    const b = snapshot.stages.stage_b;
    assert.equal(b.incident_id, 'INC-2026-4108');
    assert.equal(b.policy_passed, true);
    assert.equal(b.zero_repeat_hit, true);
    assert.ok(b.inherited_memory_ids.length >= 1, 'Stage B must inherit Stage A memory IDs');

    const topKbHit = b.timeline[0].retrieval.top_kb[0];
    assert.equal(topKbHit.source, 'memory', 'Top KB hit in Stage B must be Stage A Promoted Collective Memory');
    assert.equal(topKbHit.agent_id, 'fixer-agent-a');
    assert.ok(topKbHit.rerank_score >= 0.9, `Expected cross-encoder rerank >= 0.9, got ${topKbHit.rerank_score}`);

    assert.equal(b.mttr_seconds, 55);
    assert.ok(b.mttr_reduction_pct > 85);
    assert.equal(snapshot.meko_observability.context_gaps.counts.open, 0);
    assert.ok(snapshot.meko_observability.context_gaps.counts.taught >= 1);
  });

  it('5. Quantitative 12-query benchmark verifies >90% real BPE token savings, 100% recall, 100% interception & filter purity', () => {
    assert.ok(benchmark.corpus_scale.primary_corpus_tokens_cl100k >= 20000, 'Enterprise corpus must exceed 20,000 tokens');
    assert.equal(benchmark.summary.total_queries, 12);
    assert.ok(benchmark.summary.savings_pct >= 90, `Expected >= 90% BPE token savings, got ${benchmark.summary.savings_pct}%`);
    assert.equal(benchmark.summary.expected_evidence_recall_pct, 100);
    assert.equal(benchmark.summary.duplicate_troubleshooting_interception_pct, 100);
    assert.equal(benchmark.summary.metadata_filter_purity_pct, 100);
    assert.equal(benchmark.summary.gap_detection_accuracy_pct, 100);
    assert.ok(benchmark.summary.latency_p95_ms < 2000);

    assert.ok(fs.existsSync(path.join(CONFIG.dataDir, 'benchmark-report.json')));
    assert.ok(fs.existsSync(path.join(CONFIG.dataDir, 'benchmark-report.md')));
    assert.ok(fs.existsSync(path.join(CONFIG.webDir, 'trace-snapshot.json')));
    assert.ok(fs.existsSync(path.join(CONFIG.webDir, 'trace-snapshot.js')));
  });

  it('6. Dual-mode Web Console serves Static Snapshot assets and Live Meko/Postgres API endpoints', async () => {
    const htmlRes = await fetch(`${webUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('TraceVault'));

    const healthRes = await fetch(`${webUrl}/api/live/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.live_available, true);
    assert.equal(health.meko.version, '1.20261215.0');
    assert.equal(health.postgres.running, true);

    const searchRes = await fetch(`${webUrl}/api/live/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'SQLSTATE 26000 PgBouncer transaction pool prepareThreshold' }),
    });
    assert.equal(searchRes.status, 200);
    const searchData = await searchRes.json();
    assert.equal(searchData.mode, 'live');
    assert.ok(searchData.result.results.knowledge_base.length >= 1);
    assert.ok(searchData.token_savings_cl100k.savings_pct >= 85);

    const artHash = snapshot.stages.stage_a.runbook_artifact_hash;
    const artRes = await fetch(`${webUrl}/api/live/artifact?hash=${artHash}`);
    assert.equal(artRes.status, 200);
    const artData = await artRes.json();
    assert.equal(artData.filename, 'RUNBOOK-YSQL-042-v2.md');
    assert.ok(artData.content_text.includes('prepareThreshold=0'));

    const pgRes = await fetch(`${webUrl}/api/live/postgres`);
    assert.equal(pgRes.status, 200);
    const pgData = await pgRes.json();
    assert.equal(pgData.incidents.length, 2);
  });

  it('7. Tokenizer helper accurately computes BPE counts and savings math', () => {
    assert.ok(countTokens('SQLSTATE 26000 prepared statement') > 0);
    const s = computeSavings(30000, 1000);
    assert.equal(s.tokens_saved, 29000);
    assert.equal(s.savings_pct, 96.67);
    assert.equal(s.compression_ratio, 30);
  });
});
