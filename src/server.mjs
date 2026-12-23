#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.mjs';
import { getMekoStatus, getPgStatus } from '../scripts/meko-env.mjs';
import { MekoClient } from './meko-client.mjs';
import { StructuredStore } from './pg-store.mjs';
import { countTokens, computeSavings } from './tokenizer.mjs';
import { runBenchmark } from './run-benchmark.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function loadSnapshot() {
  const snapPath = path.join(CONFIG.webDir, 'trace-snapshot.json');
  if (!fs.existsSync(snapPath)) return null;
  return JSON.parse(fs.readFileSync(snapPath, 'utf8'));
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    try {
      // --- Live API Endpoints ---
      if (url.pathname === '/api/live/health' && req.method === 'GET') {
        const meko = getMekoStatus();
        const pg = getPgStatus();
        const snap = loadSnapshot();
        return sendJson(res, 200, {
          live_available: Boolean(meko.running && meko.context_engine?.state === 'ready'),
          meko: {
            running: Boolean(meko.running),
            version: meko.version || null,
            port: meko.port || CONFIG.mekoPort,
            context_engine: meko.context_engine?.state || 'stopped',
          },
          postgres: {
            running: Boolean(pg.running),
            port: CONFIG.pgPort,
            database: CONFIG.pgDatabase,
          },
          primary_datapack_id: snap?.datapacks?.primary?.datapack_id || null,
        });
      }

      if (url.pathname === '/api/live/snapshot' && req.method === 'GET') {
        const snap = loadSnapshot();
        if (!snap) return sendJson(res, 404, { error: 'No snapshot found. Run npm run benchmark first.' });
        return sendJson(res, 200, snap);
      }

      if (url.pathname === '/api/live/search' && req.method === 'POST') {
        const body = await readBody(req);
        const snap = loadSnapshot();
        const datapackId = body.datapack_id || snap?.datapacks?.primary?.datapack_id;
        if (!datapackId) return sendJson(res, 400, { error: 'datapack_id required' });
        const query = String(body.query || '').trim();
        if (!query) return sendJson(res, 400, { error: 'query required' });

        const meko = new MekoClient();
        const conv = await meko.createConversation(datapackId, 'tracevault-web-live', 'Web Console Live Search');
        const t0 = performance.now();
        const result = await meko.contextSearch({
          datapackId,
          conversationId: conv.id,
          agentId: 'tracevault-web-live',
          query,
          limit: Number(body.limit || 6),
          forceSource: body.force_source || undefined,
          filters: body.filters || undefined,
        });
        const latencyMs = Number((performance.now() - t0).toFixed(2));
        const kb = result?.results?.knowledge_base || [];
        const mem = result?.results?.memory || [];
        const convHits = result?.results?.conversation?.hits || [];
        const engineeredTokens =
          kb.reduce((s, r) => s + countTokens(r.chunk_text || ''), 0) +
          mem.reduce((s, r) => s + countTokens(r.memory || ''), 0) +
          convHits.reduce((s, r) => s + countTokens(JSON.stringify(r)), 0);
        const baseline = snap?.benchmark?.corpus_scale?.full_context_baseline_per_turn_tokens || snap?.corpus?.primary_tokens_cl100k || 28000;
        const searchMap = await meko.getSearchMap(datapackId, query).catch(() => null);
        const gaps = await meko.getContextGaps(datapackId, 'all').catch(() => null);

        return sendJson(res, 200, {
          mode: 'live',
          query,
          latency_ms: latencyMs,
          token_savings_cl100k: computeSavings(baseline, engineeredTokens),
          result,
          search_map: searchMap,
          context_gaps: gaps,
        });
      }

      if (url.pathname === '/api/live/artifact' && req.method === 'GET') {
        const hash = url.searchParams.get('hash');
        const snap = loadSnapshot();
        const datapackId = url.searchParams.get('datapack_id') || snap?.datapacks?.primary?.datapack_id;
        if (!hash || !datapackId) return sendJson(res, 400, { error: 'hash and datapack_id required' });
        const meko = new MekoClient();
        const conv = await meko.createConversation(datapackId, 'tracevault-web-live', 'Artifact Inspect');
        const art = await meko.artifactGet({
          datapackId,
          conversationId: conv.id,
          agentId: 'tracevault-web-live',
          contentHash: hash,
        });
        const decoded = Buffer.from(art.content_base64 || '', 'base64').toString('utf8');
        return sendJson(res, 200, {
          filename: art.filename,
          content_hash: art.content_hash,
          content_type: art.content_type,
          size_bytes: art.size_bytes,
          content_text: decoded,
        });
      }

      if (url.pathname === '/api/live/teach-gap' && req.method === 'POST') {
        const body = await readBody(req);
        const snap = loadSnapshot();
        const datapackId = body.datapack_id || snap?.datapacks?.primary?.datapack_id;
        if (!datapackId || !body.key || !body.text) {
          return sendJson(res, 400, { error: 'datapack_id, key, and text are required' });
        }
        const meko = new MekoClient();
        const taught = await meko.teachContextGap(datapackId, body.key, body.text);
        const gaps = await meko.getContextGaps(datapackId, 'all');
        return sendJson(res, 200, { taught, context_gaps: gaps });
      }

      if (url.pathname === '/api/live/postgres' && req.method === 'GET') {
        const pg = new StructuredStore();
        try {
          const summary = await pg.getSnapshotSummary();
          return sendJson(res, 200, summary);
        } finally {
          await pg.close();
        }
      }

      if (url.pathname === '/api/live/rerun' && req.method === 'POST') {
        const bench = await runBenchmark({ reuseExistingDemo: false });
        const snap = loadSnapshot();
        return sendJson(res, 200, { ok: true, benchmark_summary: bench.summary, snapshot: snap });
      }

      // --- Static Asset Serving (web/) ---
      let reqPath = url.pathname === '/' ? '/index.html' : url.pathname;
      reqPath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(CONFIG.webDir, reqPath);
      if (filePath.startsWith(CONFIG.webDir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath);
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createServer();
  server.listen(CONFIG.webPort, '127.0.0.1', () => {
    console.log(`TraceVault Web Console running at http://127.0.0.1:${CONFIG.webPort}`);
  });
}
