#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { CONFIG } from '../src/config.mjs';

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    env: { ...process.env, MEKO_HOME: CONFIG.mekoHome, ...(opts.env || {}) },
    ...opts,
  });
  return res;
}

function which(bin) {
  const res = spawnSync('which', [bin], { encoding: 'utf8' });
  return res.status === 0 ? res.stdout.trim() : null;
}

export function ensureMekoConfig() {
  fs.mkdirSync(CONFIG.mekoHome, { recursive: true });
  const cfgPath = path.join(CONFIG.mekoHome, 'config.toml');
  const content = `[server]\nport = ${CONFIG.mekoPort}\n\n[call_home]\nenabled = false\n`;
  fs.writeFileSync(cfgPath, content, 'utf8');
}

export function getMekoStatus() {
  const res = run(CONFIG.mekoBin, ['status', '--data-dir', CONFIG.mekoHome, '--json']);
  if (res.status !== 0) return { running: false, raw: res.stderr || res.stdout };
  try {
    return JSON.parse(res.stdout);
  } catch {
    return { running: false, raw: res.stdout };
  }
}

export function startMeko() {
  ensureMekoConfig();
  const status = getMekoStatus();
  if (status.running && status.context_engine?.state === 'ready') {
    return status;
  }
  const res = run(CONFIG.mekoBin, ['start', '--data-dir', CONFIG.mekoHome, '--port', String(CONFIG.mekoPort)]);
  if (res.status !== 0) {
    throw new Error(`Failed to start Meko: ${res.stderr || res.stdout}`);
  }
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const s = getMekoStatus();
    if (s.running && s.context_engine?.state === 'ready') return s;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
  }
  throw new Error('Meko started but context engine did not become ready within 30s');
}

export function stopMeko() {
  const status = getMekoStatus();
  if (!status.running) return { stopped: true, wasRunning: false };
  const res = run(CONFIG.mekoBin, ['stop', '--data-dir', CONFIG.mekoHome]);
  if (res.status !== 0) {
    throw new Error(`Failed to stop Meko: ${res.stderr || res.stdout}`);
  }
  return { stopped: true, wasRunning: true };
}

export function getPgStatus() {
  const pgCtl = which('pg_ctl');
  if (!pgCtl) return { available: false, running: false };
  if (!fs.existsSync(path.join(CONFIG.pgDataDir, 'PG_VERSION'))) {
    return { available: true, initialized: false, running: false };
  }
  const res = run(pgCtl, ['-D', CONFIG.pgDataDir, 'status']);
  return { available: true, initialized: true, running: res.status === 0 };
}

export function startPostgres() {
  const initdb = which('initdb');
  const pgCtl = which('pg_ctl');
  const createdb = which('createdb');
  if (!initdb || !pgCtl) {
    return { available: false, running: false, mode: 'unavailable' };
  }
  if (!fs.existsSync(path.join(CONFIG.pgDataDir, 'PG_VERSION'))) {
    fs.mkdirSync(CONFIG.pgDataDir, { recursive: true });
    const initRes = run(initdb, [
      '-D', CONFIG.pgDataDir,
      '-U', CONFIG.pgUser,
      '--auth=trust',
      '--encoding=UTF8',
      '--no-locale',
    ]);
    if (initRes.status !== 0) {
      throw new Error(`initdb failed: ${initRes.stderr || initRes.stdout}`);
    }
    const confPath = path.join(CONFIG.pgDataDir, 'postgresql.conf');
    fs.appendFileSync(
      confPath,
      `\nlisten_addresses = '${CONFIG.pgHost}'\nport = ${CONFIG.pgPort}\nunix_socket_directories = '${CONFIG.pgDataDir}'\nlogging_collector = off\n`,
    );
  }

  const st = getPgStatus();
  if (!st.running) {
    const logFile = path.join(CONFIG.pgDataDir, 'postgres.log');
    const startRes = run(pgCtl, ['-D', CONFIG.pgDataDir, '-l', logFile, '-w', 'start']);
    if (startRes.status !== 0) {
      throw new Error(`pg_ctl start failed: ${startRes.stderr || startRes.stdout}`);
    }
  }

  if (createdb) {
    // Ignore error if database already exists
    run(createdb, ['-h', CONFIG.pgHost, '-p', String(CONFIG.pgPort), '-U', CONFIG.pgUser, CONFIG.pgDatabase]);
  }
  return { available: true, running: true, host: CONFIG.pgHost, port: CONFIG.pgPort, database: CONFIG.pgDatabase };
}

export function stopPostgres() {
  const pgCtl = which('pg_ctl');
  if (!pgCtl) return { stopped: true, wasRunning: false };
  const st = getPgStatus();
  if (!st.running) return { stopped: true, wasRunning: false };
  const res = run(pgCtl, ['-D', CONFIG.pgDataDir, '-m', 'fast', 'stop']);
  if (res.status !== 0) {
    throw new Error(`pg_ctl stop failed: ${res.stderr || res.stdout}`);
  }
  return { stopped: true, wasRunning: true };
}

export function getMekoTokens() {
  const clientToken = execFileSync(CONFIG.mekoBin, ['token', '--data-dir', CONFIG.mekoHome], {
    env: { ...process.env, MEKO_HOME: CONFIG.mekoHome },
    encoding: 'utf8',
  }).trim();
  const adminTokenPath = path.join(CONFIG.mekoHome, 'run/admin.token');
  const adminToken = fs.existsSync(adminTokenPath) ? fs.readFileSync(adminTokenPath, 'utf8').trim() : null;
  return { clientToken, adminToken };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cmd = process.argv[2] || 'status';
  if (cmd === 'start') {
    const meko = startMeko();
    const pg = startPostgres();
    console.log(JSON.stringify({ meko: { running: meko.running, version: meko.version, port: meko.port, embedder: meko.context_engine?.embedder?.model, reranker: meko.context_engine?.reranker?.model }, postgres: pg }, null, 2));
  } else if (cmd === 'stop') {
    const meko = stopMeko();
    const pg = stopPostgres();
    console.log(JSON.stringify({ meko, postgres: pg }, null, 2));
  } else if (cmd === 'status') {
    const meko = getMekoStatus();
    const pg = getPgStatus();
    console.log(JSON.stringify({ meko: { running: meko.running, version: meko.version, port: meko.port, context_engine: meko.context_engine?.state }, postgres: pg }, null, 2));
  } else {
    console.error('Usage: node scripts/meko-env.mjs [start|stop|status]');
    process.exit(1);
  }
}
