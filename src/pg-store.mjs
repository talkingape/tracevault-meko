import pg from 'pg';
import { CONFIG } from './config.mjs';

const { Pool } = pg;

/**
 * YugabyteDB YSQL / PostgreSQL 16 structured data plane for TraceVault.
 * Stores real-time service topology, deployment diffs, live incident telemetry,
 * and cross-referenced Meko audit verdicts.
 */
export class StructuredStore {
  constructor(opts = {}) {
    this.pool = new Pool({
      host: opts.host || CONFIG.pgHost,
      port: opts.port || CONFIG.pgPort,
      database: opts.database || CONFIG.pgDatabase,
      user: opts.user || CONFIG.pgUser,
      max: 6,
      connectionTimeoutMillis: 4000,
    });
    this.sqlLog = [];
  }

  async query(sql, params = [], label = 'sql_query') {
    const started = performance.now();
    const result = await this.pool.query(sql, params);
    const elapsedMs = Number((performance.now() - started).toFixed(2));
    this.sqlLog.push({
      label,
      sql: sql.replace(/\s+/g, ' ').trim(),
      params,
      row_count: result.rowCount,
      elapsed_ms: elapsedMs,
      at: new Date().toISOString(),
    });
    return result;
  }

  async getEngineInfo() {
    const res = await this.query('SELECT version() AS version, current_database() AS db', [], 'engine_info');
    return res.rows[0];
  }

  async initSchemaAndSeed() {
    await this.query(`
      DROP TABLE IF EXISTS audit_verdicts;
      DROP TABLE IF EXISTS telemetry_snapshots;
      DROP TABLE IF EXISTS incidents;
      DROP TABLE IF EXISTS deployments;
      DROP TABLE IF EXISTS services;

      CREATE TABLE services (
        service_id TEXT PRIMARY KEY,
        tier TEXT NOT NULL,
        owner_team TEXT NOT NULL,
        region TEXT NOT NULL,
        db_cluster TEXT NOT NULL,
        ysql_pool_mode TEXT NOT NULL,
        slo_p99_ms INTEGER NOT NULL,
        ingress_proxy TEXT NOT NULL
      );

      CREATE TABLE deployments (
        deploy_id TEXT PRIMARY KEY,
        service_id TEXT NOT NULL REFERENCES services(service_id),
        commit_sha TEXT NOT NULL,
        deployed_by TEXT NOT NULL,
        deployed_at TIMESTAMPTZ NOT NULL,
        summary TEXT NOT NULL,
        config_diff JSONB NOT NULL,
        rollback_safe BOOLEAN NOT NULL DEFAULT true
      );

      CREATE TABLE incidents (
        incident_id TEXT PRIMARY KEY,
        stage TEXT NOT NULL,
        service_id TEXT NOT NULL REFERENCES services(service_id),
        deploy_id TEXT REFERENCES deployments(deploy_id),
        severity TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TIMESTAMPTZ NOT NULL,
        resolved_at TIMESTAMPTZ,
        mttr_seconds INTEGER,
        error_code TEXT NOT NULL,
        error_signature TEXT NOT NULL,
        p99_latency_ms INTEGER NOT NULL,
        error_rate_pct NUMERIC(5,2) NOT NULL,
        summary TEXT NOT NULL,
        meko_datapack_id TEXT,
        meko_conversation_ids JSONB DEFAULT '[]'::jsonb,
        meko_artifact_hashes JSONB DEFAULT '[]'::jsonb
      );

      CREATE TABLE telemetry_snapshots (
        id SERIAL PRIMARY KEY,
        incident_id TEXT NOT NULL REFERENCES incidents(incident_id),
        service_id TEXT NOT NULL REFERENCES services(service_id),
        captured_at TIMESTAMPTZ NOT NULL,
        active_conns INTEGER NOT NULL,
        max_pool_conns INTEGER NOT NULL,
        pool_wait_ms INTEGER NOT NULL,
        prepared_stmt_errors_per_min INTEGER NOT NULL,
        retry_amplification NUMERIC(4,2) NOT NULL,
        cpu_pct NUMERIC(5,2) NOT NULL
      );

      CREATE TABLE audit_verdicts (
        id SERIAL PRIMARY KEY,
        incident_id TEXT NOT NULL REFERENCES incidents(incident_id),
        stage TEXT NOT NULL,
        auditor_agent_id TEXT NOT NULL,
        policy_passed BOOLEAN NOT NULL,
        checks JSONB NOT NULL,
        baseline_tokens INTEGER NOT NULL,
        meko_tokens INTEGER NOT NULL,
        token_savings_pct NUMERIC(5,2) NOT NULL,
        reused_memory_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        artifact_hash TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `, [], 'init_schema');

    await this.query(`
      INSERT INTO services (service_id, tier, owner_team, region, db_cluster, ysql_pool_mode, slo_p99_ms, ingress_proxy) VALUES
        ('checkout-ledger', 'tier-0', 'payments-core', 'us-east-1', 'yb-prod-us-east-01', 'transaction', 120, 'envoy-1.31'),
        ('billing-settlement', 'tier-0', 'revenue-infra', 'eu-west-1', 'yb-prod-eu-west-02', 'transaction', 150, 'istio-envoy-1.31'),
        ('inventory-allocator', 'tier-1', 'fulfillment', 'us-east-1', 'yb-prod-us-east-01', 'session', 95, 'envoy-1.31'),
        ('fraud-scorer', 'tier-1', 'risk-ml', 'us-west-2', 'yb-prod-us-west-03', 'session', 80, 'envoy-1.31');

      INSERT INTO deployments (deploy_id, service_id, commit_sha, deployed_by, deployed_at, summary, config_diff, rollback_safe) VALUES
        ('deploy-8841', 'checkout-ledger', 'a91f4c2', 'release-bot', '2026-12-18T14:02:00Z',
         'Switch PgBouncer pool_mode to transaction for YSQL connection scaling during holiday peak',
         '{"pgbouncer.pool_mode": {"from": "session", "to": "transaction"}, "jdbc.prepareThreshold": {"from": 5, "to": 5}, "envoy.retry_on": {"from": "connect-failure", "to": "5xx,reset,connect-failure"}, "envoy.num_retries": {"from": 1, "to": 4}}'::jsonb,
         true),
        ('deploy-8912', 'billing-settlement', 'c47b8e1', 'eu-deploy-bot', '2026-12-22T09:11:00Z',
         'Roll out PgBouncer transaction pooling template to EU billing settlement cluster',
         '{"pgbouncer.pool_mode": {"from": "session", "to": "transaction"}, "pgx.default_query_exec_mode": {"from": "cache_statement", "to": "cache_statement"}, "istio.retry_on": {"from": "connect-failure", "to": "5xx,reset,retriable-4xx"}, "istio.attempts": {"from": 1, "to": 3}}'::jsonb,
         true),
        ('deploy-8830', 'inventory-allocator', 'f02e91a', 'release-bot', '2026-12-17T11:00:00Z',
         'Upgrade Redis cluster client read timeout',
         '{"redis.read_timeout_ms": {"from": 250, "to": 400}}'::jsonb,
         true);

      INSERT INTO incidents (incident_id, stage, service_id, deploy_id, severity, status, started_at, error_code, error_signature, p99_latency_ms, error_rate_pct, summary) VALUES
        ('INC-2026-4091', 'stage_a', 'checkout-ledger', 'deploy-8841', 'SEV-1', 'open', '2026-12-18T14:14:22Z',
         'SQLSTATE_26000',
         'ERROR: prepared statement "lrupsc_1_14" does not exist (SQLSTATE 26000) under YSQL PgBouncer transaction pool + Envoy 5xx retry storm',
         2410, 18.70,
         'Checkout ledger p99 spiked 20x with SQLSTATE 26000 prepared statement errors and 4.2x Envoy retry amplification 12m after deploy-8841.'),
        ('INC-2026-4108', 'stage_b', 'billing-settlement', 'deploy-8912', 'SEV-1', 'open', '2026-12-22T09:23:05Z',
         'SQLSTATE_26000',
         'ERROR: prepared statement "stmtcache_42" does not exist (SQLSTATE 26000) under EU YSQL PgBouncer transaction pool + Istio retry amplification',
         1980, 14.35,
         'EU billing settlement hit SQLSTATE 26000 prepared statement missing errors and pool starvation 12m after deploy-8912.');

      INSERT INTO telemetry_snapshots (incident_id, service_id, captured_at, active_conns, max_pool_conns, pool_wait_ms, prepared_stmt_errors_per_min, retry_amplification, cpu_pct) VALUES
        ('INC-2026-4091', 'checkout-ledger', '2026-12-18T14:15:00Z', 492, 500, 1640, 1420, 4.20, 88.4),
        ('INC-2026-4091', 'checkout-ledger', '2026-12-18T14:16:00Z', 500, 500, 2190, 1890, 4.45, 93.1),
        ('INC-2026-4108', 'billing-settlement', '2026-12-22T09:24:00Z', 384, 400, 1320, 960, 3.15, 79.6),
        ('INC-2026-4108', 'billing-settlement', '2026-12-22T09:25:00Z', 398, 400, 1740, 1280, 3.40, 84.2);
    `, [], 'seed_operational_data');
  }

  async getIncidentContext(incidentId) {
    const inc = await this.query(`
      SELECT i.*, s.tier, s.owner_team, s.region, s.db_cluster, s.ysql_pool_mode, s.slo_p99_ms, s.ingress_proxy,
             d.commit_sha, d.deployed_by, d.deployed_at, d.summary AS deploy_summary, d.config_diff, d.rollback_safe
      FROM incidents i
      JOIN services s ON s.service_id = i.service_id
      LEFT JOIN deployments d ON d.deploy_id = i.deploy_id
      WHERE i.incident_id = $1
    `, [incidentId], `fetch_incident_context:${incidentId}`);

    const tel = await this.query(`
      SELECT captured_at, active_conns, max_pool_conns, pool_wait_ms, prepared_stmt_errors_per_min, retry_amplification, cpu_pct
      FROM telemetry_snapshots
      WHERE incident_id = $1
      ORDER BY captured_at ASC
    `, [incidentId], `fetch_telemetry:${incidentId}`);

    return {
      incident: inc.rows[0] || null,
      telemetry: tel.rows,
    };
  }

  async resolveIncident({ incidentId, mttrSeconds, datapackId, conversationIds, artifactHashes }) {
    const res = await this.query(`
      UPDATE incidents
      SET status = 'resolved',
          resolved_at = NOW(),
          mttr_seconds = $2,
          meko_datapack_id = $3,
          meko_conversation_ids = $4::jsonb,
          meko_artifact_hashes = $5::jsonb
      WHERE incident_id = $1
      RETURNING incident_id, status, mttr_seconds, meko_datapack_id
    `, [incidentId, mttrSeconds, datapackId, JSON.stringify(conversationIds), JSON.stringify(artifactHashes)], `resolve_incident:${incidentId}`);
    return res.rows[0];
  }

  async recordAuditVerdict({ incidentId, stage, auditorAgentId, policyPassed, checks, baselineTokens, mekoTokens, savingsPct, reusedMemoryIds, artifactHash }) {
    const res = await this.query(`
      INSERT INTO audit_verdicts (
        incident_id, stage, auditor_agent_id, policy_passed, checks,
        baseline_tokens, meko_tokens, token_savings_pct, reused_memory_ids, artifact_hash
      ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb,$10)
      RETURNING *
    `, [
      incidentId, stage, auditorAgentId, policyPassed, JSON.stringify(checks),
      baselineTokens, mekoTokens, savingsPct, JSON.stringify(reusedMemoryIds), artifactHash,
    ], `insert_audit_verdict:${incidentId}`);
    return res.rows[0];
  }

  async getSnapshotSummary() {
    const [services, incidents, verdicts] = await Promise.all([
      this.query('SELECT * FROM services ORDER BY service_id', [], 'snapshot_services'),
      this.query('SELECT * FROM incidents ORDER BY started_at ASC', [], 'snapshot_incidents'),
      this.query('SELECT * FROM audit_verdicts ORDER BY id ASC', [], 'snapshot_verdicts'),
    ]);
    return {
      services: services.rows,
      incidents: incidents.rows,
      verdicts: verdicts.rows,
      sql_queries_executed: this.sqlLog.length,
      recent_sql: this.sqlLog.slice(-15),
    };
  }

  async close() {
    await this.pool.end();
  }
}
