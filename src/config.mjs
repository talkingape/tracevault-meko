import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '..');

export const CONFIG = {
  projectRoot: PROJECT_ROOT,
  mekoBin: process.env.MEKO_BIN || path.join(PROJECT_ROOT, '.bin/meko-1.20261215.0/bin/meko'),
  mekoHome: process.env.MEKO_HOME || path.join(PROJECT_ROOT, '.meko-data'),
  mekoHost: process.env.MEKO_HOST || '127.0.0.1',
  mekoPort: Number(process.env.MEKO_PORT || 17777),
  get mekoBaseUrl() {
    return `http://${this.mekoHost}:${this.mekoPort}`;
  },
  pgDataDir: process.env.TRACEVAULT_PG_DATA || path.join(PROJECT_ROOT, '.pg-data'),
  pgHost: process.env.TRACEVAULT_PG_HOST || '127.0.0.1',
  pgPort: Number(process.env.TRACEVAULT_PG_PORT || 15432),
  pgDatabase: process.env.TRACEVAULT_PG_DB || 'tracevault',
  pgUser: process.env.TRACEVAULT_PG_USER || process.env.USER || 'postgres',
  webPort: Number(process.env.TRACEVAULT_WEB_PORT || 18888),
  corpusDir: path.join(PROJECT_ROOT, 'corpus'),
  dataDir: path.join(PROJECT_ROOT, 'data'),
  webDir: path.join(PROJECT_ROOT, 'web'),
  projectName: 'TraceVault-SRE',
  primaryDatapackName: 'tracevault-prod-ops',
  archDatapackName: 'tracevault-platform-arch',
};
