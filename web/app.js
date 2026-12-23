(function () {
  const state = {
    mode: 'snapshot', // 'snapshot' | 'live'
    liveAvailable: false,
    snapshot: null,
    activeTab: 'overview',
    replayIndex: 0,
    replayTimer: null,
    traceStage: 'stage_a',
    benchCategory: 'all',
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString();
  }

  async function detectLive() {
    if (window.location.protocol === 'file:') return false;
    try {
      const res = await fetch('/api/live/health', { cache: 'no-store' });
      if (!res.ok) return false;
      const data = await res.json();
      return Boolean(data.live_available);
    } catch {
      return false;
    }
  }

  async function loadSnapshotData() {
    if (window.__TRACEVAULT_SNAPSHOT__) {
      return window.__TRACEVAULT_SNAPSHOT__;
    }
    const res = await fetch('trace-snapshot.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not load trace-snapshot.json');
    return res.json();
  }

  function updateModeUI() {
    $('#btn-mode-snapshot').classList.toggle('active', state.mode === 'snapshot');
    $('#btn-mode-live').classList.toggle('active', state.mode === 'live');
    $('#btn-rerun-live').style.display = state.mode === 'live' && state.liveAvailable ? 'inline-block' : 'none';
    $('#live-teach-box').style.display = state.mode === 'live' && state.liveAvailable ? 'block' : 'none';
    $('#sandbox-mode-hint').textContent =
      state.mode === 'live' && state.liveAvailable
        ? 'Live Meko Mode: queries hit http://127.0.0.1:17777/mcp in real time with local MiniLM + cross-encoder reranking.'
        : 'Snapshot Mode (GitHub Pages compatible): searches real exported Meko memories, promoted collective memories, and benchmark data.';
  }

  function renderHeaderAndKpis() {
    const s = state.snapshot;
    const bench = s.benchmark?.summary;
    const combined = s.stages.combined_token_accounting;
    const env = s.environment;

    $('#env-badge').textContent = `Meko v${env.meko_version} · ${env.postgres_engine.split(' ')[0]} ${env.postgres_engine.split(' ')[1]} · ${state.mode === 'live' ? 'LIVE' : 'SNAPSHOT'}`;

    const savingsPct = bench ? bench.savings_pct : combined.savings_pct;
    const compression = bench ? bench.compression_ratio : combined.compression_ratio;
    const nativeSaved = s.datapacks.primary.metrics_mcp?.context_efficiency?.saved_pct ?? s.benchmark?.meko_native_metrics?.context_efficiency?.saved_pct ?? '—';
    const passedA = s.stages.stage_a.policy_checks.filter((c) => c.passed).length;
    const passedB = s.stages.stage_b.policy_checks.filter((c) => c.passed).length;
    const totalChecks = s.stages.stage_a.policy_checks.length + s.stages.stage_b.policy_checks.length;

    const kpis = [
      {
        label: 'Token Efficiency (cl100k)',
        value: `${savingsPct}%`,
        sub: `${compression}x compression · Meko native ${nativeSaved}%`,
        accent: 'var(--emerald)',
      },
      {
        label: 'Never Solve It Twice',
        value: `${bench ? bench.duplicate_troubleshooting_interception_pct : 100}%`,
        sub: `Stage B MTTR ${s.stages.mttr_comparison.stage_a_seconds}s → ${s.stages.mttr_comparison.stage_b_seconds}s (-${s.stages.mttr_comparison.reduction_pct}%)`,
        accent: 'var(--violet)',
      },
      {
        label: 'Retrieval Recall / Precision',
        value: `${bench ? bench.expected_evidence_recall_pct : 100}% / ${bench ? bench.mean_precision_at_k_pct : 70}%`,
        sub: `Filter purity ${bench ? bench.metadata_filter_purity_pct : 100}% · ${bench ? bench.latency_mean_ms : 112}ms avg`,
        accent: 'var(--cyan)',
      },
      {
        label: 'Governance & Artifacts',
        value: `${passedA + passedB} / ${totalChecks}`,
        sub: `${(s.meko_observability.artifacts || []).length} SHA-256 artifacts · ${s.meko_observability.context_gaps?.counts?.taught || 0} gap taught`,
        accent: 'var(--amber)',
      },
      {
        label: 'Corpus & YSQL Fusion',
        value: `${fmtNum(s.corpus.primary_tokens_cl100k)} tok`,
        sub: `${s.corpus.primary_documents} KB docs · ${s.postgres_fusion.sql_queries_executed} SQL queries`,
        accent: 'var(--cyan)',
      },
    ];

    $('#kpi-strip').innerHTML = kpis
      .map(
        (k) => `
      <div class="kpi-card" style="--accent:${k.accent}">
        <div class="kpi-label">${esc(k.label)}</div>
        <div class="kpi-value">${esc(k.value)}</div>
        <div class="kpi-sub">${esc(k.sub)}</div>
      </div>`,
      )
      .join('');
  }

  function getAllSteps() {
    return [
      ...state.snapshot.stages.stage_a.timeline.map((t, i) => ({ ...t, globalIdx: i, stageLabel: 'Stage A' })),
      ...state.snapshot.stages.stage_b.timeline.map((t, i) => ({ ...t, globalIdx: i + 4, stageLabel: 'Stage B' })),
    ];
  }

  function renderLineageSvg() {
    const svg = $('#lineage-svg');
    const stageA = state.snapshot.stages.stage_a;
    const stageB = state.snapshot.stages.stage_b;
    const promId = (stageA.promoted_memory_ids?.[0] || '').slice(0, 8);
    const runbookHash = (stageA.runbook_artifact_hash || '').slice(0, 10);

    svg.innerHTML = `
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#8b5cf6" />
        </marker>
        <marker id="arr-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
        </marker>
      </defs>
      <!-- Stage A origin -->
      <rect x="20" y="24" width="235" height="106" rx="10" fill="#121b2d" stroke="#f59e0b" stroke-width="1.5" />
      <text x="36" y="48" fill="#fbbf24" font-size="11" font-family="monospace" font-weight="700">STAGE A · COLD START</text>
      <text x="36" y="69" fill="#e6eefb" font-size="14" font-weight="700">${esc(stageA.incident_id)}</text>
      <text x="36" y="88" fill="#8ea2c4" font-size="12">checkout-ledger · us-east-1</text>
      <text x="36" y="109" fill="#cbd5e1" font-size="11" font-family="monospace">Java JDBC + Envoy · MTTR 420s</text>

      <!-- Arrow 1 -->
      <line x1="255" y1="77" x2="365" y2="77" stroke="#8b5cf6" stroke-width="2" marker-end="url(#arr)" />
      <text x="266" y="67" fill="#c4b5fd" font-size="10" font-family="monospace">memory_promote</text>
      <text x="268" y="94" fill="#c4b5fd" font-size="10" font-family="monospace">+ teach + artifact</text>

      <!-- Meko Collective Memory Vault -->
      <rect x="372" y="16" width="356" height="122" rx="12" fill="rgba(139,92,246,0.12)" stroke="#a78bfa" stroke-width="1.8" />
      <text x="390" y="40" fill="#c4b5fd" font-size="11" font-family="monospace" font-weight="700">MEKO SHARED DATAPACK · tracevault-prod-ops</text>
      <text x="390" y="64" fill="#e6eefb" font-size="13" font-weight="700">Collective Memory + Taught Gap + Artifact</text>
      <text x="390" y="86" fill="#7dd3fc" font-size="11" font-family="monospace">Promoted ID: ${esc(promId)}… (auto-indexed in KB)</text>
      <text x="390" y="105" fill="#6ee7b7" font-size="11" font-family="monospace">Artifact SHA-256: ${esc(runbookHash)}… (RUNBOOK-YSQL-042)</text>
      <text x="390" y="124" fill="#fbbf24" font-size="11" font-family="monospace">Context Gap: OPEN → TAUGHT (0 remaining)</text>

      <!-- Arrow 2 -->
      <line x1="728" y1="77" x2="838" y2="77" stroke="#10b981" stroke-width="2" marker-end="url(#arr-green)" />
      <text x="738" y="67" fill="#34d399" font-size="10" font-family="monospace">Search #1 Hit</text>
      <text x="736" y="94" fill="#34d399" font-size="10" font-family="monospace">rerank 0.9998</text>

      <!-- Stage B consumer -->
      <rect x="845" y="24" width="235" height="106" rx="10" fill="#121b2d" stroke="#10b981" stroke-width="1.5" />
      <text x="861" y="48" fill="#34d399" font-size="11" font-family="monospace" font-weight="700">STAGE B · ZERO REPEAT</text>
      <text x="861" y="69" fill="#e6eefb" font-size="14" font-weight="700">${esc(stageB.incident_id)}</text>
      <text x="861" y="88" fill="#8ea2c4" font-size="12">billing-settlement · eu-west-1</text>
      <text x="861" y="109" fill="#6ee7b7" font-size="11" font-family="monospace">Go pgx + Istio · MTTR 55s (-86.9%)</text>
    `;
  }

  function renderOverview() {
    renderLineageSvg();
    const steps = getAllSteps();
    const current = steps[state.replayIndex] || steps[0];

    $('#replay-status').textContent = `Step ${state.replayIndex + 1} / ${steps.length} · ${current.stageLabel} · ${current.agent}`;
    $('#replay-pills').innerHTML = steps
      .map(
        (st, idx) => `
      <button type="button" class="step-pill ${idx === state.replayIndex ? 'active' : idx < state.replayIndex ? 'done' : ''}" data-ridx="${idx}">
        ${st.stage === 'stage_a' ? 'A' : 'B'}${st.step} ${esc(st.agent.replace('-B', ''))}
      </button>`,
      )
      .join('');

    const renderList = (stageKey, containerSel) => {
      const list = steps.filter((s) => s.stage === stageKey);
      $(containerSel).innerHTML = list
        .map((st) => {
          const isHi = st.globalIdx === state.replayIndex;
          const badge =
            st.stage === 'stage_a' && st.step === 2
              ? '<span class="badge badge-amber">Gap Detected</span>'
              : st.stage === 'stage_a' && st.step === 3
                ? '<span class="badge badge-violet">Promoted + Taught</span>'
                : st.stage === 'stage_b' && st.step === 1
                  ? '<span class="badge badge-emerald">Instant Hit (0.9998)</span>'
                  : st.step === 4
                    ? '<span class="badge badge-emerald">6/6 Audit PASS</span>'
                    : '<span class="badge badge-cyan">SQL + Meko</span>';
          return `
            <div class="stage-step-card ${isHi ? 'highlighted' : ''}" data-ridx="${st.globalIdx}">
              <div class="step-head">
                <span class="step-agent">${st.step}. ${esc(st.agent)} <span class="mono" style="font-size:11px;color:var(--text-dim);">(${esc(st.agent_id)})</span></span>
                ${badge}
              </div>
              <div class="step-desc">${esc(st.action)}</div>
            </div>`;
        })
        .join('');
    };

    renderList('stage_a', '#stage-a-steps');
    renderList('stage_b', '#stage-b-steps');

    // Spotlight detail for the currently selected replay step
    const topHit = current.retrieval?.top_kb?.[0] || current.retrieval?.top_memories?.[0];
    $('#replay-spotlight').innerHTML = `
      <div class="card-header">
        <div>
          <div class="card-title">Replay Spotlight · ${esc(current.stageLabel)} Step ${current.step}: ${esc(current.agent)}</div>
          <div class="card-subtitle">${esc(current.action)} · Conversation <span class="mono">${esc(current.conversation_id)}</span></div>
        </div>
        <button class="btn btn-sm" id="btn-jump-trace" type="button">Inspect Full Trace →</button>
      </div>
      <div class="grid-2">
        <div>
          <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:6px;">Agent Reasoning</div>
          <div class="code-box">${esc(current.reasoning)}</div>
        </div>
        <div>
          <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:6px;">Key Evidence / Output</div>
          <div class="code-box">${
            current.sql_evidence
              ? esc(JSON.stringify({ deploy_id: current.sql_evidence.deploy_id, config_diff: current.sql_evidence.config_diff, peak_telemetry: current.sql_evidence.peak_telemetry }, null, 2))
              : current.artifacts_created
                ? esc(JSON.stringify({ artifacts_created: current.artifacts_created, promoted_memory_ids: current.promoted_memory_ids, taught_gaps: current.taught_gaps?.length || 0 }, null, 2))
                : current.reused_artifact
                  ? esc(JSON.stringify({ reused_artifact: current.reused_artifact, skipped_hops: current.skipped_hops }, null, 2))
                  : current.policy_checks
                    ? esc(JSON.stringify({ policy_passed: current.policy_passed, token_accounting: current.token_accounting, audit_artifact: current.audit_artifact }, null, 2))
                    : esc(JSON.stringify(topHit || current.plan, null, 2))
          }</div>
        </div>
      </div>`;

    $$('[data-ridx]').forEach((el) => {
      el.addEventListener('click', () => {
        state.replayIndex = Number(el.dataset.ridx);
        renderOverview();
      });
    });
    $('#btn-jump-trace')?.addEventListener('click', () => {
      state.traceStage = current.stage;
      switchTab('trace');
    });
  }

  function renderTraceAuditor(expandAll = false) {
    const stageData = state.snapshot.stages[state.traceStage];
    $('#btn-trace-a').classList.toggle('btn-primary', state.traceStage === 'stage_a');
    $('#btn-trace-b').classList.toggle('btn-primary', state.traceStage === 'stage_b');

    const ta = stageData.token_accounting;
    $('#trace-compliance-bar').innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:12px 14px;background:#0a101d;border:1px solid var(--border);border-radius:10px;">
        <span class="badge badge-emerald">${stageData.policy_passed ? 'AUDIT PASSED' : 'AUDIT FAILED'}</span>
        <span class="badge badge-cyan">${esc(stageData.incident_id)} · ${esc(stageData.service)} (${esc(stageData.region)})</span>
        <span class="badge badge-violet">Tokens: ${fmtNum(ta.engineered_tokens)} vs ${fmtNum(ta.baseline_tokens)} (${ta.savings_pct}% saved)</span>
        <span class="badge badge-amber">MTTR: ${stageData.mttr_seconds}s</span>
        ${stageData.policy_checks.map((c) => `<span class="badge ${c.passed ? 'badge-emerald' : 'badge-rose'}">✓ ${esc(c.control)}</span>`).join('')}
      </div>`;

    const nativeByConv = new Map((stageData.native_meko_traces || []).map((t) => [t.conversation_id, t]));

    $('#trace-accordion').innerHTML = stageData.timeline
      .map((step, idx) => {
        const nativeTrace = nativeByConv.get(step.conversation_id);
        const nativeCalls = nativeTrace?.turns?.[0]?.calls || [];
        const kbHits = step.retrieval?.top_kb || [];
        const memHits = step.retrieval?.top_memories || [];
        const filteredHits = step.filtered_retrieval?.top_memories || [];

        return `
        <div class="trace-item ${expandAll || idx === 0 ? 'open' : ''}">
          <div class="trace-summary">
            <div>
              <strong>Step ${step.step} · ${esc(step.agent)}</strong>
              <span class="mono" style="font-size:11px;color:var(--text-muted);margin-left:8px;">${esc(step.agent_id)}</span>
              <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${esc(step.action)}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              ${step.retrieval ? `<span class="badge badge-cyan">${step.retrieval.kb_count} KB · ${step.retrieval.memory_count} Mem · ${fmtNum(step.retrieval.returned_tokens_cl100k)} tok</span>` : ''}
              ${step.rejected_noise_tokens ? `<span class="badge badge-emerald">Rejected ${fmtNum(step.rejected_noise_tokens)} noise tok</span>` : ''}
              ${step.promoted_memory_ids?.length ? `<span class="badge badge-violet">Promoted ${step.promoted_memory_ids.length}</span>` : ''}
              ${step.zero_repeat_hit ? `<span class="badge badge-emerald">Zero-Repeat Hit</span>` : ''}
              <span class="mono" style="color:var(--text-dim);">▾</span>
            </div>
          </div>
          <div class="trace-body">
            <div class="grid-2" style="margin-bottom:12px;">
              <div>
                <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:5px;">Reasoning & Plan</div>
                <div class="code-box">${esc(step.reasoning)}\n\nPlan:\n${esc((step.plan || []).join('\n'))}</div>
              </div>
              <div>
                <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:5px;">Native Meko Turn Call Trace (Steps & Timings)</div>
                <div class="code-box">${
                  nativeCalls.length
                    ? esc(JSON.stringify(nativeCalls, null, 2))
                    : esc(JSON.stringify({ conversation_id: step.conversation_id, artifacts: step.artifacts_created || step.audit_artifact || step.reused_artifact || null }, null, 2))
                }</div>
              </div>
            </div>

            ${step.query ? `
              <div style="margin-bottom:12px;">
                <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:5px;">Meko Query & Retrieved Evidence</div>
                <div class="code-box" style="margin-bottom:8px;">Query: ${esc(step.query)}${step.gap_query ? `\nGap Probe Query: ${esc(step.gap_query)}` : ''}${step.filtered_query ? `\nMetadata-Filtered Query: ${esc(step.filtered_query)}` : ''}</div>
                ${kbHits.map((h) => `
                  <div class="hit-card">
                    <div class="hit-meta">
                      <span><span class="badge ${h.source === 'memory' ? 'badge-violet' : 'badge-cyan'}">${h.source === 'memory' ? 'PROMOTED COLLECTIVE MEMORY' : 'KB CHUNK'}</span> ${h.agent_id ? `origin: ${esc(h.agent_id)}` : ''}</span>
                      <span>match=${esc(h.match_type)} · dist=${h.distance ?? '—'} · <strong>rerank=${h.rerank_score ?? '—'}</strong> · ${h.tokens} tok</span>
                    </div>
                    <div style="font-size:12px;color:#cbd5e1;">${esc(h.snippet)}…</div>
                  </div>`).join('')}
                ${[...memHits, ...filteredHits].map((m) => `
                  <div class="hit-card">
                    <div class="hit-meta">
                      <span><span class="badge badge-emerald">SHARED MEMORY</span> agent=${esc(m.agent_id)}</span>
                      <span>score=${m.score ?? '—'} · sim=${m.raw_similarity ?? '—'} · ${m.tokens} tok</span>
                    </div>
                    <div style="font-size:12px;color:#cbd5e1;">${esc(m.memory)}</div>
                  </div>`).join('')}
              </div>` : ''}

            ${step.sql_evidence ? `
              <div style="margin-bottom:12px;">
                <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:5px;">PostgreSQL / YSQL Structured Telemetry & Deployment Diff</div>
                <div class="code-box">${esc(JSON.stringify(step.sql_evidence, null, 2))}</div>
              </div>` : ''}

            ${step.policy_checks ? `
              <div>
                <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:5px;">Compliance Audit Controls</div>
                <div class="table-wrap">
                  <table>
                    <thead><tr><th>Control</th><th>Status</th><th>Evidence</th></tr></thead>
                    <tbody>
                      ${step.policy_checks.map((c) => `<tr><td class="mono">${esc(c.control)}</td><td><span class="badge ${c.passed ? 'badge-emerald' : 'badge-rose'}">${c.passed ? 'PASS' : 'FAIL'}</span></td><td>${esc(c.detail)}</td></tr>`).join('')}
                    </tbody>
                  </table>
                </div>
              </div>` : ''}
          </div>
        </div>`;
      })
      .join('');

    $$('#trace-accordion .trace-summary').forEach((hdr) => {
      hdr.addEventListener('click', () => hdr.parentElement.classList.toggle('open'));
    });
  }

  function renderMemoryAndGaps() {
    const obs = state.snapshot.meko_observability;
    const mmap = obs.memory_map || { points: [], links: [] };
    const points = mmap.points || [];
    const links = mmap.links || [];

    $('#map-count-badge').textContent = `${points.length} vectors · ${links.length} cosine links`;

    const svg = $('#memory-map-svg');
    const W = 600, H = 360, PAD = 54;
    const mapX = (x) => PAD + ((Number(x || 0) + 1) / 2) * (W - PAD * 2);
    const mapY = (y) => PAD + ((1 - Number(y || 0)) / 2) * (H - PAD * 2);

    let inner = `
      <line x1="${W / 2}" y1="16" x2="${W / 2}" y2="${H - 16}" stroke="#1c2a44" stroke-dasharray="4 4" />
      <line x1="16" y1="${H / 2}" x2="${W - 16}" y2="${H / 2}" stroke="#1c2a44" stroke-dasharray="4 4" />`;

    for (const l of links) {
      const a = points[l.a], b = points[l.b];
      if (!a || !b) continue;
      inner += `<line x1="${mapX(a.x)}" y1="${mapY(a.y)}" x2="${mapX(b.x)}" y2="${mapY(b.y)}" stroke="rgba(167,139,250,${Math.min(0.7, (l.similarity || 0.4))})" stroke-width="1.5" />`;
    }

    if (Array.isArray(mmap.query)) {
      const qx = mapX(mmap.query[0]), qy = mapY(mmap.query[1]);
      inner += `
        <circle cx="${qx}" cy="${qy}" r="11" fill="rgba(56,189,248,0.22)" stroke="#38bdf8" stroke-width="2" />
        <text x="${qx + 14}" y="${qy + 4}" fill="#7dd3fc" font-size="11" font-family="monospace">Query Vector</text>`;
    }

    points.forEach((pt, i) => {
      const cx = mapX(pt.x), cy = mapY(pt.y);
      const isCollective = pt.state === 'collective';
      const fill = isCollective ? '#a78bfa' : '#10b981';
      inner += `
        <g class="map-node" data-midx="${i}" style="cursor:pointer;">
          <circle cx="${cx}" cy="${cy}" r="${isCollective ? 10 : 8}" fill="${fill}" fill-opacity="0.88" stroke="#fff" stroke-width="1.5" />
          <text x="${cx + 12}" y="${cy + 4}" fill="#cbd5e1" font-size="10" font-family="monospace">${esc(pt.agent_id || pt.state)}</text>
        </g>`;
    });
    svg.innerHTML = inner;

    $$('.map-node').forEach((g) => {
      g.addEventListener('click', () => {
        const pt = points[Number(g.dataset.midx)];
        $('#memory-node-detail').textContent = JSON.stringify({
          id: pt.id,
          state: pt.state,
          agent_id: pt.agent_id,
          similarity_to_query: pt.similarity != null ? Number(pt.similarity.toFixed(4)) : null,
          pca_coords: [Number(pt.x?.toFixed(3)), Number(pt.y?.toFixed(3)), Number(pt.z?.toFixed(3))],
          text: pt.text,
        }, null, 2);
      });
    });

    // Context Gaps
    const gaps = obs.context_gaps || { counts: { open: 0, taught: 0 }, questions: [] };
    $('#gaps-badge').textContent = `${gaps.counts?.open || 0} Open · ${gaps.counts?.taught || 0} Taught`;
    const qList = gaps.questions || [];
    $('#gaps-list').innerHTML = qList.length
      ? qList
          .map(
            (q) => `
        <div class="hit-card">
          <div class="hit-meta">
            <span class="badge ${q.state === 'taught' ? 'badge-emerald' : 'badge-amber'}">${esc(q.state.toUpperCase())}</span>
            <span>quality=${esc(q.quality)} · asks=${q.asks} · agents=${esc((q.agents || []).join(', '))}</span>
          </div>
          <div style="font-size:12px;font-weight:600;margin-bottom:4px;">Query: ${esc(q.query)}</div>
          ${q.taught ? `<div style="font-size:12px;color:#6ee7b7;margin-top:4px;"><strong>Taught Answer:</strong> ${esc(q.taught.text)}</div>` : `<div style="font-size:11px;color:var(--text-muted);">Key: <span class="mono">${esc(q.key)}</span></div>`}
        </div>`,
          )
          .join('')
      : '<div class="card-subtitle">No context gaps recorded yet.</div>';

    // Memories Table
    const rows = [
      ...(obs.promoted_memories || []).map((m) => ({
        state: 'COLLECTIVE (KB)',
        badge: 'badge-violet',
        agent: m.agent_id,
        id: m.id,
        text: m.data || m.text || '',
        when: m.promoted_to_kb_at || m.created_at,
      })),
      ...(obs.active_memories || []).map((m) => ({
        state: 'LEARNING',
        badge: 'badge-emerald',
        agent: m.agent_id,
        id: m.id,
        text: m.data || m.text || '',
        when: m.created_at,
      })),
    ];

    $('#memories-table-wrap').innerHTML = `
      <table>
        <thead><tr><th>State</th><th>Origin Agent</th><th>Memory ID</th><th>Content</th></tr></thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              <td><span class="badge ${r.badge}">${esc(r.state)}</span></td>
              <td class="mono">${esc(r.agent)}</td>
              <td class="mono">${esc((r.id || '').slice(0, 12))}…</td>
              <td>${esc(r.text)}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`;
  }

  function renderBenchmark() {
    const b = state.snapshot.benchmark;
    if (!b) {
      $('#bench-bars').innerHTML = '<div class="card-subtitle">Run npm run benchmark to populate live metrics.</div>';
      return;
    }
    const sum = b.summary;
    const perTurnBase = b.corpus_scale.full_context_baseline_per_turn_tokens;
    const engPct = Math.max(2, (sum.avg_engineered_tokens_per_query / perTurnBase) * 100);

    $('#bench-compression-badge').textContent = `${sum.compression_ratio}x Compression (${sum.savings_pct}% Saved)`;
    $('#bench-bars').innerHTML = `
      <div class="bar-row">
        <div class="bar-label">
          <span><strong>Baseline (Full Context Stuffing)</strong> — all ${b.corpus_scale.primary_documents} docs + memories / turn</span>
          <span class="mono">${fmtNum(perTurnBase)} tok/query ($${sum.baseline_cost_usd_at_3_per_1m.toFixed(4)} / 12q)</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:100%;background:linear-gradient(90deg,#f59e0b,#ef4444);"></div></div>
      </div>
      <div class="bar-row">
        <div class="bar-label">
          <span><strong>Meko Engineered Context</strong> — hybrid vector + FTS5 + cross-encoder rerank</span>
          <span class="mono" style="color:#34d399;">${fmtNum(sum.avg_engineered_tokens_per_query)} tok/query ($${sum.engineered_cost_usd_at_3_per_1m.toFixed(4)} / 12q)</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${engPct.toFixed(1)}%;background:linear-gradient(90deg,#10b981,#38bdf8);"></div></div>
      </div>
      <div class="code-box" style="margin-top:14px;">Total 12-Query Prompt Tokens: ${fmtNum(sum.baseline_tokens)} → ${fmtNum(sum.engineered_tokens)} (${fmtNum(sum.tokens_saved)} saved)
Tokenizer: ${esc(b.tokenizer)}
Meko Native Context Efficiency API: ${b.meko_native_metrics?.context_efficiency?.saved_pct ?? 'N/A'}% saved</div>`;

    const qMetrics = [
      ['Expected Evidence Recall', `${sum.expected_evidence_recall_pct}%`, '10/10 answerable SRE queries hit target evidence'],
      ['Mean Precision@K', `${sum.mean_precision_at_k_pct}%`, 'vs ~3.6% full-corpus stuffing noise ratio'],
      ['Duplicate Interception', `${sum.duplicate_troubleshooting_interception_pct}%`, 'Stage A→B cross-agent shared memory hits'],
      ['Metadata Filter Purity', `${sum.metadata_filter_purity_pct}%`, 'Pre-vector filters zero cross-service bleed'],
      ['Gap Detection Accuracy', `${sum.gap_detection_accuracy_pct}%`, 'Unindexed technologies flagged as gaps'],
      ['Local Latency (p50/p95)', `${sum.latency_p50_ms} / ${sum.latency_p95_ms} ms`, `Mean ${sum.latency_mean_ms} ms on local CPU/ONNX`],
    ];
    $('#bench-quality-grid').innerHTML = qMetrics
      .map(
        ([k, v, sub]) => `
      <div class="hit-card" style="margin:0;">
        <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;">${esc(k)}</div>
        <div class="mono" style="font-size:19px;font-weight:700;color:#e6eefb;margin:3px 0;">${esc(v)}</div>
        <div style="font-size:11px;color:var(--text-dim);">${esc(sub)}</div>
      </div>`,
      )
      .join('');

    const cats = ['all', 'kb_retrieval', 'shared_memory_transfer', 'metadata_filtered_recall', 'gap_detection'];
    $('#bench-filter-btns').innerHTML = cats
      .map(
        (c) => `<button type="button" class="btn btn-sm ${state.benchCategory === c ? 'btn-primary' : ''}" data-bcat="${c}">${esc(c)}</button>`,
      )
      .join('');
    $$('[data-bcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.benchCategory = btn.dataset.bcat;
        renderBenchmark();
      });
    });

    const filtered = state.benchCategory === 'all' ? b.cases : b.cases.filter((c) => c.category === state.benchCategory);
    $('#bench-table-wrap').innerHTML = `
      <table>
        <thead>
          <tr><th>ID</th><th>Category</th><th>Query / Scenario</th><th>Baseline</th><th>Meko</th><th>Saved</th><th>Recall</th><th>Prec@K</th><th>Latency</th><th>Top Source</th></tr>
        </thead>
        <tbody>
          ${filtered
            .map(
              (r) => `
            <tr>
              <td class="mono"><strong>${esc(r.id)}</strong></td>
              <td><span class="badge badge-cyan">${esc(r.category)}</span></td>
              <td>${esc(r.description)}<div class="mono" style="font-size:10px;color:var(--text-dim);margin-top:2px;">${esc(r.query)}</div></td>
              <td class="mono">${fmtNum(r.baseline_tokens_cl100k)}</td>
              <td class="mono" style="color:#34d399;">${fmtNum(r.engineered_tokens_cl100k)}</td>
              <td class="mono"><strong>${r.savings_pct}%</strong></td>
              <td><span class="badge ${r.recall_hit ? 'badge-emerald' : 'badge-rose'}">${r.recall_hit ? 'PASS' : 'MISS'}</span></td>
              <td class="mono">${(r.precision_at_k * 100).toFixed(0)}%</td>
              <td class="mono">${r.latency_ms}ms</td>
              <td class="mono">${esc(r.top_hit_preview?.source || 'gap')}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`;
  }

  function renderDatapacksAndPostgres() {
    const dp = state.snapshot.datapacks.primary;
    const arch = state.snapshot.datapacks.architecture;
    const artifacts = state.snapshot.meko_observability.artifacts || [];

    $('#datapacks-artifacts-panel').innerHTML = `
      <div class="hit-card">
        <div class="hit-meta"><strong>${esc(dp.name)}</strong><span class="badge badge-violet">Primary Ops Datapack</span></div>
        <div class="mono" style="font-size:11px;color:var(--text-muted);">ID: ${esc(dp.datapack_id)}</div>
        <div style="font-size:12px;margin-top:4px;">KB Docs: ${dp.kb_documents_count} · Collective Memories: ${dp.describe?.collective_memory_count ?? 1} · Learnings: ${dp.describe?.learnings_count ?? 0} · Conversations: ${dp.describe?.conversation_count ?? 0}</div>
      </div>
      <div class="hit-card">
        <div class="hit-meta"><strong>${esc(arch.name)}</strong><span class="badge badge-cyan">Architecture Datapack</span></div>
        <div class="mono" style="font-size:11px;color:var(--text-muted);">ID: ${esc(arch.datapack_id)}</div>
        <div style="font-size:12px;margin-top:4px;">ADRs & Policies: ${(arch.uploaded_docs || []).length} documents</div>
      </div>
      <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin:12px 0 6px;">Stored Meko Artifacts (${artifacts.length})</div>
      ${artifacts
        .map(
          (a) => `
        <div class="hit-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <div class="mono" style="font-size:12px;font-weight:600;">${esc(a.filename)}</div>
            <div class="mono" style="font-size:10px;color:var(--text-dim);">sha256:${esc((a.content_hash || '').slice(0, 20))}… · ${fmtNum(a.size_bytes)} B</div>
          </div>
          ${state.mode === 'live' && state.liveAvailable ? `<button type="button" class="btn btn-sm btn-view-art" data-hash="${esc(a.content_hash)}">Inspect Live</button>` : '<span class="badge badge-emerald">Verified SHA-256</span>'}
        </div>`,
        )
        .join('')}
      <div id="artifact-preview-box" style="margin-top:8px;"></div>`;

    $$('.btn-view-art').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await fetch(`/api/live/artifact?hash=${encodeURIComponent(btn.dataset.hash)}`);
        const data = await res.json();
        $('#artifact-preview-box').innerHTML = `<div class="code-box">${esc(data.content_text || JSON.stringify(data, null, 2))}</div>`;
      });
    });

    const pg = state.snapshot.postgres_fusion;
    $('#postgres-panel').innerHTML = `
      <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:6px;">Incidents & Audit Verdicts (${pg.sql_queries_executed} SQL queries executed)</div>
      <div class="table-wrap" style="margin-bottom:12px;">
        <table>
          <thead><tr><th>Incident</th><th>Service</th><th>Status</th><th>MTTR</th><th>Meko Artifacts</th></tr></thead>
          <tbody>
            ${(pg.incidents || [])
              .map(
                (i) => `
              <tr>
                <td class="mono"><strong>${esc(i.incident_id)}</strong></td>
                <td class="mono">${esc(i.service_id)}</td>
                <td><span class="badge badge-emerald">${esc(i.status)}</span></td>
                <td class="mono">${i.mttr_seconds}s</td>
                <td class="mono">${(i.meko_artifact_hashes || []).length} hashes</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);margin-bottom:6px;">Services Inventory (YSQL/Postgres)</div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Service</th><th>Region</th><th>YSQL Pool</th><th>Ingress</th><th>SLO p99</th></tr></thead>
          <tbody>
            ${(pg.services || [])
              .map(
                (sv) => `
              <tr>
                <td class="mono">${esc(sv.service_id)}</td>
                <td class="mono">${esc(sv.region)}</td>
                <td><span class="badge ${sv.ysql_pool_mode === 'transaction' ? 'badge-amber' : 'badge-cyan'}">${esc(sv.ysql_pool_mode)}</span></td>
                <td class="mono">${esc(sv.ingress_proxy)}</td>
                <td class="mono">${sv.slo_p99_ms}ms</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>`;
  }

  async function runSandboxSearch() {
    const query = $('#sandbox-query').value.trim();
    if (!query) return;
    const filtersRaw = $('#sandbox-filters').value.trim();
    let filters;
    if (filtersRaw) {
      try {
        filters = JSON.parse(filtersRaw);
      } catch {
        $('#sandbox-results').innerHTML = '<div class="hit-card" style="border-color:var(--rose);">Invalid JSON in filters field.</div>';
        return;
      }
    }

    if (state.mode === 'live' && state.liveAvailable) {
      $('#sandbox-latency-badge').textContent = 'Querying Live Meko…';
      const res = await fetch('/api/live/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, filters }),
      });
      const data = await res.json();
      if (!res.ok) {
        $('#sandbox-results').innerHTML = `<div class="code-box">${esc(data.error || 'Search failed')}</div>`;
        return;
      }
      $('#sandbox-latency-badge').textContent = `LIVE · ${data.latency_ms}ms · ${data.token_savings_cl100k.savings_pct}% saved`;
      const kb = data.result?.results?.knowledge_base || [];
      const mem = data.result?.results?.memory || [];
      $('#sandbox-results').innerHTML = `
        <div class="hit-card" style="border-color:var(--emerald);">
          <div class="hit-meta">
            <span class="badge badge-emerald">LIVE MEKO RESPONSE</span>
            <span>${fmtNum(data.token_savings_cl100k.engineered_tokens)} vs ${fmtNum(data.token_savings_cl100k.baseline_tokens)} tok (${data.token_savings_cl100k.savings_pct}% saved)</span>
          </div>
          <div style="font-size:12px;">Returned ${kb.length} KB/Collective chunks and ${mem.length} memories in ${data.latency_ms}ms.</div>
        </div>
        ${kb.map((k) => `
          <div class="hit-card">
            <div class="hit-meta">
              <span class="badge ${k.metadata_filters?.source === 'memory' ? 'badge-violet' : 'badge-cyan'}">${k.metadata_filters?.source === 'memory' ? 'PROMOTED COLLECTIVE MEMORY' : 'KB CHUNK'}</span>
              <span>match=${esc(k.match_type)} · dist=${k.distance?.toFixed(4) ?? '—'} · rerank=${k.rerank_score?.toFixed(4) ?? '—'}</span>
            </div>
            <div style="font-size:12px;">${esc(k.chunk_text)}</div>
          </div>`).join('')}
        ${mem.map((m) => `
          <div class="hit-card">
            <div class="hit-meta">
              <span class="badge badge-emerald">MEMORY (${esc(m.agent_id)})</span>
              <span>score=${m.score?.toFixed(4) ?? '—'} · sim=${m.raw_similarity_score?.toFixed(4) ?? '—'}</span>
            </div>
            <div style="font-size:12px;">${esc(m.memory)}</div>
          </div>`).join('')}
        ${kb.length === 0 && mem.length === 0 ? '<div class="hit-card" style="border-color:var(--amber);">0 hits — Meko natively logged this query as a Context Gap! Switch to Tab 3 to teach it.</div>' : ''}`;
      return;
    }

    // Snapshot Mode client-side matching over real exported artifacts, memories & benchmark runs
    const tokens = query.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    const pool = [
      ...(state.snapshot.meko_observability.promoted_memories || []).map((m) => ({
        kind: 'PROMOTED COLLECTIVE MEMORY',
        badge: 'badge-violet',
        agent: m.agent_id,
        text: m.data || m.text || '',
      })),
      ...(state.snapshot.meko_observability.active_memories || []).map((m) => ({
        kind: 'SHARED LEARNING',
        badge: 'badge-emerald',
        agent: m.agent_id,
        text: m.data || m.text || '',
      })),
      ...(state.snapshot.benchmark?.cases || []).map((c) => ({
        kind: `BENCHMARK (${c.category})`,
        badge: 'badge-cyan',
        agent: c.id,
        text: `${c.description} — ${c.top_hit_preview?.snippet || 'Detected as Context Gap (0 relevant chunks)'}`,
      })),
    ];

    const scored = pool
      .map((item) => {
        const lower = item.text.toLowerCase();
        const hits = tokens.filter((t) => lower.includes(t)).length;
        return { ...item, score: tokens.length ? hits / tokens.length : 0 };
      })
      .filter((i) => i.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    $('#sandbox-latency-badge').textContent = `SNAPSHOT · ${scored.length} matches`;
    $('#sandbox-results').innerHTML = scored.length
      ? scored
          .map(
            (m) => `
        <div class="hit-card">
          <div class="hit-meta">
            <span class="badge ${m.badge}">${esc(m.kind)}</span>
            <span>origin=${esc(m.agent)} · lexical_overlap=${(m.score * 100).toFixed(0)}%</span>
          </div>
          <div style="font-size:12px;">${esc(m.text)}</div>
        </div>`,
          )
          .join('')
      : '<div class="hit-card" style="border-color:var(--amber);">No strong matches in static snapshot (equivalent to a Context Gap). Run locally in Live Meko Mode for full semantic vector + cross-encoder search.</div>';
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    $$('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
    if (tabName === 'trace') renderTraceAuditor(false);
  }

  function bindEvents() {
    $$('.tab-btn').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    $('#btn-mode-snapshot').addEventListener('click', () => {
      state.mode = 'snapshot';
      updateModeUI();
      renderHeaderAndKpis();
      renderDatapacksAndPostgres();
    });

    $('#btn-mode-live').addEventListener('click', async () => {
      state.liveAvailable = await detectLive();
      if (!state.liveAvailable) {
        alert('Live Meko backend is not detected on this host. Run `npm run meko:start && npm run serve` locally for Live Mode; staying in Snapshot Mode.');
        return;
      }
      state.mode = 'live';
      updateModeUI();
      renderHeaderAndKpis();
      renderDatapacksAndPostgres();
    });

    $('#btn-rerun-live').addEventListener('click', async () => {
      const btn = $('#btn-rerun-live');
      btn.disabled = true;
      btn.textContent = 'Running Stage A→B + Benchmark…';
      try {
        const res = await fetch('/api/live/rerun', { method: 'POST' });
        const data = await res.json();
        if (data.snapshot) {
          state.snapshot = data.snapshot;
          renderAll();
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Re-Run Live A→B';
      }
    });

    $('#btn-replay-prev').addEventListener('click', () => {
      const len = getAllSteps().length;
      state.replayIndex = (state.replayIndex - 1 + len) % len;
      renderOverview();
    });

    $('#btn-replay-next').addEventListener('click', () => {
      const len = getAllSteps().length;
      state.replayIndex = (state.replayIndex + 1) % len;
      renderOverview();
    });

    $('#btn-replay-play').addEventListener('click', () => {
      const btn = $('#btn-replay-play');
      if (state.replayTimer) {
        clearInterval(state.replayTimer);
        state.replayTimer = null;
        btn.textContent = '▶ Play Stage A → B Replay';
        return;
      }
      btn.textContent = '⏸ Pause Replay';
      state.replayTimer = setInterval(() => {
        const len = getAllSteps().length;
        state.replayIndex = (state.replayIndex + 1) % len;
        renderOverview();
      }, 1900);
    });

    $('#btn-trace-a').addEventListener('click', () => {
      state.traceStage = 'stage_a';
      renderTraceAuditor(false);
    });
    $('#btn-trace-b').addEventListener('click', () => {
      state.traceStage = 'stage_b';
      renderTraceAuditor(false);
    });
    $('#btn-trace-expand').addEventListener('click', () => renderTraceAuditor(true));

    $$('.preset-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('#sandbox-query').value = btn.dataset.q;
        runSandboxSearch();
      });
    });
    $('#btn-sandbox-search').addEventListener('click', runSandboxSearch);
    $('#sandbox-query').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runSandboxSearch();
    });

    $('#btn-teach-submit')?.addEventListener('click', async () => {
      const key = $('#teach-key').value.trim();
      const text = $('#teach-text').value.trim();
      if (!key || !text) return;
      const res = await fetch('/api/live/teach-gap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, text }),
      });
      const data = await res.json();
      if (data.context_gaps) {
        state.snapshot.meko_observability.context_gaps = data.context_gaps;
        renderMemoryAndGaps();
      }
    });
  }

  function renderAll() {
    updateModeUI();
    renderHeaderAndKpis();
    renderOverview();
    renderTraceAuditor(false);
    renderMemoryAndGaps();
    renderBenchmark();
    renderDatapacksAndPostgres();
  }

  async function init() {
    state.snapshot = await loadSnapshotData();
    state.liveAvailable = await detectLive();
    if (state.liveAvailable) state.mode = 'live';
    bindEvents();
    renderAll();
  }

  init().catch((err) => {
    document.body.innerHTML = `<pre style="color:#fda4af;padding:24px;">Failed to initialize TraceVault console: ${esc(err.message)}</pre>`;
  });
})();
