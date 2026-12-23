#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.mjs';
import { startMeko, startPostgres } from '../scripts/meko-env.mjs';
import { generateCorpus } from '../scripts/seed-corpus.mjs';
import { MekoClient } from './meko-client.mjs';
import { StructuredStore } from './pg-store.mjs';
import { runStageA, runStageB } from './agents.mjs';
import { computeSavings } from './tokenizer.mjs';

export async function runFullDemo({ skipEnsureServices = false } = {}) {
  if (!skipEnsureServices) {
    startMeko();
    startPostgres();
  }

  fs.mkdirSync(CONFIG.dataDir, { recursive: true });
  fs.mkdirSync(CONFIG.webDir, { recursive: true });

  const corpusSummary = generateCorpus();
  const meko = new MekoClient();
  const pg = new StructuredStore();

  try {
    const serverStatus = await meko.serverStatus();
    await meko.enableCallContents(true);
    const pgEngine = await pg.getEngineInfo();
    await pg.initSchemaAndSeed();

    const bootConv = await meko.ensureBootstrapConversation();

    // Create Meko Project + Folders
    const projectDesc = await meko.ensureProject(
      CONFIG.projectName,
      'TraceVault Multi-Agent Incident Memory & Auditable Context Engineering',
      ['incidents', 'architecture'],
      bootConv.id,
    );
    const projectId = projectDesc.project?.project_id || projectDesc.project?.id;
    const folders = projectDesc.folders || [];
    const incidentsFolder = folders.find((f) => (f.folder_name || f.name) === 'incidents') || folders[0];
    const archFolder = folders.find((f) => (f.folder_name || f.name) === 'architecture') || folders[0];

    // Recreate clean governed Datapacks filed into the project folders
    const primaryDp = await meko.recreateDatapack(
      CONFIG.primaryDatapackName,
      'Shared SRE incident memory, production runbooks, postmortems, artifacts, and 2-minute decision traces',
      incidentsFolder?.folder_id || incidentsFolder?.id,
      bootConv.id,
    );
    const archDp = await meko.recreateDatapack(
      CONFIG.archDatapackName,
      'Platform architecture ADRs, YSQL topology standards, and governance policies',
      archFolder?.folder_id || archFolder?.id,
      bootConv.id,
    );

    // Upload real corpus files to Meko Knowledge Base and wait until embedded + indexed
    const uploadedPrimary = [];
    const uploadedArch = [];
    for (const doc of corpusSummary.documents) {
      const resolvedDocPath = path.resolve(CONFIG.projectRoot, doc.path);
      if (doc.datapack === 'primary' || doc.datapack === 'both') {
        const res = await meko.uploadKnowledgeFile(primaryDp.datapack_id, resolvedDocPath, bootConv.id);
        uploadedPrimary.push({
          filename: doc.filename,
          tokens_cl100k: doc.tokens,
          chunks_processed: res.chunks_processed ?? res.document?.chunks_processed ?? 0,
          state: res.state,
        });
      }
      if (doc.datapack === 'arch' || doc.datapack === 'both') {
        const res = await meko.uploadKnowledgeFile(archDp.datapack_id, resolvedDocPath, bootConv.id);
        uploadedArch.push({
          filename: doc.filename,
          tokens_cl100k: doc.tokens,
          chunks_processed: res.chunks_processed ?? res.document?.chunks_processed ?? 0,
          state: res.state,
        });
      }
    }

    const primaryCorpusTokens = uploadedPrimary.reduce((s, d) => s + d.tokens_cl100k, 0);

    // Execute Stage A (Cold Start) -> Stage B (Cross-Agent Zero-Repeat)
    const stageA = await runStageA({
      meko,
      pg,
      datapackId: primaryDp.datapack_id,
      archDatapackId: archDp.datapack_id,
      corpusTokens: primaryCorpusTokens,
    });

    const stageB = await runStageB({
      meko,
      pg,
      datapackId: primaryDp.datapack_id,
      corpusTokens: primaryCorpusTokens,
      stageAResult: stageA,
    });

    // Gather live native Meko analytics, maps, gaps, artifacts, and Postgres state
    const [
      dpDescribe,
      dpMetricsMcp,
      dpMetricsRest,
      dpUsage,
      dpGaps,
      dpArtifacts,
      dpDocs,
      memoryMap,
      searchMap,
      recentCalls,
      projectStats,
      pgSummary,
      promotedAll,
      memoriesAll,
    ] = await Promise.all([
      meko.describeDatapack(primaryDp.datapack_id, bootConv.id),
      meko.datapackMetrics(primaryDp.datapack_id, bootConv.id),
      meko.getDatapackMetricsRest(primaryDp.datapack_id),
      meko.getDatapackUsage(primaryDp.datapack_id),
      meko.getContextGaps(primaryDp.datapack_id, 'all'),
      meko.getDatapackArtifacts(primaryDp.datapack_id),
      meko.getDatapackDocuments(primaryDp.datapack_id),
      meko.getMemoryMap(primaryDp.datapack_id, 'SQLSTATE 26000 PgBouncer transaction pool prepared statement'),
      meko.getSearchMap(primaryDp.datapack_id, 'SQLSTATE 26000 PgBouncer transaction pool prepared statement'),
      meko.getCalls({ datapack: primaryDp.datapack_id, limit: 50 }),
      projectId ? meko.getProjectStats(projectId) : Promise.resolve(null),
      pg.getSnapshotSummary(),
      meko.memoryGetAll({ datapackId: primaryDp.datapack_id, conversationId: bootConv.id, promoted: true }),
      meko.memoryGetAll({ datapackId: primaryDp.datapack_id, conversationId: bootConv.id, promoted: false }),
    ]);

    // Load benchmark report if already generated so snapshot includes it
    let benchmarkReport = null;
    const benchPath = path.join(CONFIG.dataDir, 'benchmark-report.json');
    if (fs.existsSync(benchPath)) {
      benchmarkReport = JSON.parse(fs.readFileSync(benchPath, 'utf8'));
    }

    const combinedTokens = computeSavings(
      stageA.token_accounting.baseline_tokens + stageB.token_accounting.baseline_tokens,
      stageA.token_accounting.engineered_tokens + stageB.token_accounting.engineered_tokens,
    );

    const snapshot = {
      schema_version: '1.0.0',
      generated_at: new Date().toISOString(),
      mode_default: 'snapshot',
      environment: {
        meko_version: serverStatus.version,
        meko_embedder: serverStatus.context_engine?.embedder,
        meko_reranker: serverStatus.context_engine?.reranker,
        postgres_engine: pgEngine.version,
        postgres_database: pgEngine.db,
        isolated_meko_port: CONFIG.mekoPort,
        isolated_pg_port: CONFIG.pgPort,
      },
      project: {
        project_id: projectId,
        project_name: CONFIG.projectName,
        stats: projectStats,
      },
      datapacks: {
        primary: {
          datapack_id: primaryDp.datapack_id,
          name: CONFIG.primaryDatapackName,
          describe: dpDescribe,
          metrics_mcp: dpMetricsMcp,
          metrics_rest: dpMetricsRest,
          usage: dpUsage,
          uploaded_docs: uploadedPrimary,
          kb_documents_count: dpDocs?.documents?.length ?? uploadedPrimary.length,
        },
        architecture: {
          datapack_id: archDp.datapack_id,
          name: CONFIG.archDatapackName,
          uploaded_docs: uploadedArch,
        },
      },
      corpus: {
        total_documents: corpusSummary.document_count,
        primary_documents: uploadedPrimary.length,
        primary_tokens_cl100k: primaryCorpusTokens,
        total_tokens_cl100k: corpusSummary.total_tokens_cl100k,
      },
      stages: {
        stage_a: stageA,
        stage_b: stageB,
        combined_token_accounting: combinedTokens,
        mttr_comparison: {
          stage_a_seconds: stageA.mttr_seconds,
          stage_b_seconds: stageB.mttr_seconds,
          reduction_pct: stageB.mttr_reduction_pct,
        },
      },
      meko_observability: {
        context_gaps: dpGaps,
        artifacts: dpArtifacts?.items || dpArtifacts?.artifacts || (Array.isArray(dpArtifacts) ? dpArtifacts : []),
        promoted_memories: promotedAll?.promoted_memories || [],
        active_memories: memoriesAll?.memories || [],
        memory_map: memoryMap,
        search_map: searchMap,
        recent_calls: recentCalls?.calls || [],
        client_telemetry_summary: {
          total_calls: meko.telemetry.length,
          mcp_calls: meko.telemetry.filter((t) => t.protocol === 'MCP').length,
          rest_calls: meko.telemetry.filter((t) => t.protocol === 'REST').length,
          errors: meko.telemetry.filter((t) => !t.ok).length,
        },
      },
      postgres_fusion: pgSummary,
      benchmark: benchmarkReport,
    };

    fs.writeFileSync(path.join(CONFIG.dataDir, 'trace-snapshot.json'), JSON.stringify(snapshot, null, 2), 'utf8');
    fs.writeFileSync(path.join(CONFIG.webDir, 'trace-snapshot.json'), JSON.stringify(snapshot, null, 2), 'utf8');
    // Also generate JS global wrapper so Static Snapshot Mode works even when opened directly over file://!
    fs.writeFileSync(
      path.join(CONFIG.webDir, 'trace-snapshot.js'),
      `window.__TRACEVAULT_SNAPSHOT__ = ${JSON.stringify(snapshot)};\n`,
      'utf8',
    );

    return snapshot;
  } finally {
    await pg.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const snapshot = await runFullDemo();
  console.log(JSON.stringify({
    ok: true,
    meko_version: snapshot.environment.meko_version,
    postgres: snapshot.environment.postgres_engine.split(',')[0],
    primary_datapack_id: snapshot.datapacks.primary.datapack_id,
    primary_corpus_tokens: snapshot.corpus.primary_tokens_cl100k,
    stage_a_policy_passed: snapshot.stages.stage_a.policy_passed,
    stage_b_policy_passed: snapshot.stages.stage_b.policy_passed,
    stage_b_zero_repeat_hit: snapshot.stages.stage_b.zero_repeat_hit,
    combined_savings_pct: snapshot.stages.combined_token_accounting.savings_pct,
    meko_native_saved_pct: snapshot.datapacks.primary.metrics_mcp?.context_efficiency?.saved_pct,
    context_gaps_taught: snapshot.meko_observability.context_gaps?.counts?.taught,
    artifacts_stored: snapshot.meko_observability.artifacts?.length,
  }, null, 2));
}
