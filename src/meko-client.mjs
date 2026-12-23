import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.mjs';
import { getMekoTokens } from '../scripts/meko-env.mjs';

/**
 * Authentic client for local YugabyteDB Meko (v1.20261215.0).
 * Speaks real Streamable HTTP MCP JSON-RPC (/mcp) and REST API (/api/v1).
 * Records every live invocation with latency so TraceVault can audit its own tool calls.
 */
export class MekoClient {
  constructor(opts = {}) {
    this.baseUrl = opts.baseUrl || CONFIG.mekoBaseUrl;
    const tokens = opts.clientToken ? { clientToken: opts.clientToken, adminToken: opts.adminToken } : getMekoTokens();
    this.clientToken = tokens.clientToken;
    this.adminToken = tokens.adminToken;
    this.rpcSeq = 1;
    this.telemetry = [];
  }

  async mcpListTools() {
    const res = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.clientToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: this.rpcSeq++, method: 'tools/list', params: {} }),
    });
    const json = await res.json();
    if (json.error) throw new Error(`MCP tools/list failed: ${JSON.stringify(json.error)}`);
    return json.result?.tools || [];
  }

  async mcpCall(toolName, args = {}) {
    const started = performance.now();
    const res = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.clientToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: this.rpcSeq++,
        method: 'tools/call',
        params: { name: toolName, arguments: args },
      }),
    });
    const elapsedMs = Number((performance.now() - started).toFixed(2));
    if (!res.ok) {
      throw new Error(`MCP HTTP ${res.status} on ${toolName}: ${await res.text()}`);
    }
    const json = await res.json();
    if (json.error) {
      throw new Error(`MCP RPC error on ${toolName}: ${JSON.stringify(json.error)}`);
    }
    const rawText = json.result?.content?.[0]?.text ?? '';
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = rawText;
    }
    const isInBandErr = parsed && typeof parsed === 'object' && typeof parsed.error === 'string';
    this.telemetry.push({
      protocol: 'MCP',
      tool: toolName,
      agent_id: args.agent_id || 'meko_agent',
      datapack_id: args.datapack_id || null,
      conversation_id: args.conversation_id || null,
      elapsed_ms: elapsedMs,
      ok: !json.result?.isError && !isInBandErr,
      error: isInBandErr ? parsed.error : null,
      at: new Date().toISOString(),
    });
    if (json.result?.isError || isInBandErr) {
      const err = new Error(`Meko tool ${toolName} returned error: ${JSON.stringify(parsed)}`);
      err.mekoError = parsed;
      throw err;
    }
    return parsed;
  }

  async rest(method, apiPath, body = undefined, { useAdmin = false } = {}) {
    const token = useAdmin ? this.adminToken : this.clientToken;
    if (!token) throw new Error(`Missing ${useAdmin ? 'admin' : 'client'} token for ${method} ${apiPath}`);
    const started = performance.now();
    const res = await fetch(`${this.baseUrl}/api/v1${apiPath}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const elapsedMs = Number((performance.now() - started).toFixed(2));
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    this.telemetry.push({
      protocol: 'REST',
      tool: `${method} ${apiPath.split('?')[0]}`,
      elapsed_ms: elapsedMs,
      status: res.status,
      ok: res.ok,
      at: new Date().toISOString(),
    });
    if (!res.ok) {
      const err = new Error(`Meko REST ${method} ${apiPath} -> ${res.status}: ${text}`);
      err.status = res.status;
      err.body = parsed;
      throw err;
    }
    return parsed?.data !== undefined ? parsed.data : parsed;
  }

  // --- High-level Meko primitives ---

  async serverStatus() {
    return this.rest('GET', '/status', undefined, { useAdmin: true });
  }

  async enableCallContents(keep = true) {
    return this.rest('PUT', '/settings/call-contents', { keep }, { useAdmin: true });
  }

  async ensureBootstrapConversation() {
    return this.mcpCall('conversation_create', {
      agent_id: 'tracevault-orchestrator',
      title: 'TraceVault Bootstrap Session',
      metadata: { system: 'tracevault' },
    });
  }

  async listProjects(conversationId) {
    return this.mcpCall('project_list', { conversation_id: conversationId });
  }

  async ensureProject(projectName, description, folders, conversationId) {
    const listed = await this.listProjects(conversationId);
    const existing = (listed.owned || []).find((p) => p.project_name === projectName || p.name === projectName);
    if (existing) {
      const desc = await this.mcpCall('project_describe', {
        project_id: existing.project_id || existing.id,
        conversation_id: conversationId,
      });
      return desc;
    }
    const created = await this.mcpCall('project_create', {
      project_name: projectName,
      description,
      folders,
      conversation_id: conversationId,
    });
    return this.mcpCall('project_describe', {
      project_id: created.project_id || created.id,
      conversation_id: conversationId,
    });
  }

  async listDatapacks(conversationId) {
    return this.mcpCall('datapack_list', { conversation_id: conversationId });
  }

  async recreateDatapack(name, description, folderId, conversationId) {
    const existingList = await this.listDatapacks(conversationId);
    const existing = (existingList || []).find((d) => d.datapack_name === name);
    if (existing) {
      await this.mcpCall('datapack_delete', {
        datapack_id: existing.datapack_id,
        conversation_id: conversationId,
      });
    }
    const created = await this.mcpCall('datapack_create', {
      name,
      ...(folderId ? { folder_id: folderId } : {}),
      conversation_id: conversationId,
    });
    if (description) {
      await this.mcpCall('datapack_update', {
        datapack_id: created.datapack_id,
        description,
        conversation_id: conversationId,
      });
    }
    return created;
  }

  async describeDatapack(datapackId, conversationId) {
    return this.mcpCall('datapack_describe', {
      datapack_id: datapackId,
      conversation_id: conversationId,
      include_status: true,
    });
  }

  async datapackMetrics(datapackId, conversationId) {
    return this.mcpCall('datapack_metrics', {
      datapack_id: datapackId,
      conversation_id: conversationId,
    });
  }

  async uploadKnowledgeFile(datapackId, filePath, conversationId, agentId = 'tracevault-ingestor') {
    const absPath = path.resolve(filePath);
    if (!fs.existsSync(absPath)) throw new Error(`Knowledge file not found: ${absPath}`);
    const upload = await this.mcpCall('knowledgebase_upload_file', {
      datapack_id: datapackId,
      path: absPath,
      conversation_id: conversationId,
      agent_id: agentId,
    });
    const docKey = upload.document_key || upload.key;
    if (!docKey) return upload;
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const st = await this.mcpCall('knowledgebase_document_status', {
        datapack_id: datapackId,
        document_key: docKey,
        conversation_id: conversationId,
        agent_id: agentId,
      });
      if (st.state === 'completed') return st;
      if (st.state === 'failed') {
        throw new Error(`Indexing failed for ${absPath}: ${st.message || JSON.stringify(st)}`);
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(`Timed out waiting for Meko KB indexing of ${absPath}`);
  }

  async createConversation(datapackId, agentId, title, metadata = {}) {
    return this.mcpCall('conversation_create', {
      datapack_id: datapackId,
      agent_id: agentId,
      title,
      metadata,
    });
  }

  async addConversationTurn({ datapackId, conversationId, agentId, input, output, reasoning, plan, metadata }) {
    return this.mcpCall('conversation_add_message', {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      input,
      output,
      reasoning,
      plan,
      metadata,
    });
  }

  async contextSearch({ datapackId, conversationId, agentId, query, limit = 8, forceSource, filters }) {
    const args = {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      query,
      limit,
    };
    if (forceSource) args.force_source = forceSource;
    if (filters) args.filters = filters;
    return this.mcpCall('context_search', args);
  }

  async kbSearch({ datapackId, conversationId, agentId, query, limit = 8 }) {
    return this.mcpCall('knowledgebase_search', {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      query,
      limit,
    });
  }

  async memorySearch({ datapackId, conversationId, agentId, query, limit = 8, filters }) {
    const args = {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      query,
      limit,
    };
    if (filters) args.filters = filters;
    return this.mcpCall('memory_search', args);
  }

  async memoryAdd({ datapackId, conversationId, agentId, text, metadata = {} }) {
    return this.mcpCall('memory_add', {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      text,
      metadata,
    });
  }

  async memoryPromote({ datapackId, conversationId, agentId, memoryIds }) {
    return this.mcpCall('memory_promote', {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      memory_ids: memoryIds,
    });
  }

  async memoryGetAll({ datapackId, conversationId, agentId, promoted = false }) {
    return this.mcpCall('memory_get_all', {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      promoted,
    });
  }

  async artifactPut({ datapackId, conversationId, agentId, filename, contentType, content }) {
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    return this.mcpCall('artifact_put', {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      filename,
      content_type: contentType,
      content_base64: buf.toString('base64'),
    });
  }

  async artifactGet({ datapackId, conversationId, agentId, contentHash }) {
    return this.mcpCall('artifact_get', {
      datapack_id: datapackId,
      conversation_id: conversationId,
      agent_id: agentId,
      content_hash: contentHash,
    });
  }

  // --- Native Meko REST Observability / Audit / Gaps / Maps ---

  async getConversationTrace(datapackId, conversationId) {
    return this.rest('GET', `/datapacks/${datapackId}/conversations/${conversationId}`);
  }

  async getContextGaps(datapackId, state = 'all') {
    return this.rest('GET', `/datapacks/${datapackId}/questions?state=${encodeURIComponent(state)}`);
  }

  async teachContextGap(datapackId, key, text) {
    return this.rest('POST', `/datapacks/${datapackId}/questions/teach`, { key, text });
  }

  async getMemoryMap(datapackId, query = '') {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return this.rest('GET', `/datapacks/${datapackId}/memory-map${qs}`);
  }

  async getSearchMap(datapackId, query) {
    return this.rest('GET', `/datapacks/${datapackId}/search-map?q=${encodeURIComponent(query)}`);
  }

  async getDatapackUsage(datapackId) {
    return this.rest('GET', `/datapacks/${datapackId}/usage`);
  }

  async getDatapackMetricsRest(datapackId) {
    return this.rest('GET', `/datapacks/${datapackId}/metrics`);
  }

  async getDatapackTokenSavings(datapackId) {
    return this.rest('GET', `/datapacks/${datapackId}/token-savings`);
  }

  async getDatapackDocuments(datapackId) {
    return this.rest('GET', `/datapacks/${datapackId}/knowledge-bases/documents`);
  }

  async getDatapackArtifacts(datapackId) {
    return this.rest('GET', `/datapacks/${datapackId}/artifacts`);
  }

  async getCalls(params = {}) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
    }
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return this.rest('GET', `/calls${qs}`);
  }

  async getCallDetail(callId) {
    return this.rest('GET', `/calls/${callId}`);
  }

  async getProjectStats(projectId) {
    return this.rest('GET', `/projects/${projectId}/stats`);
  }
}
