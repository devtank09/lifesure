// Runs a command with the root .env loaded for one app (ADR-023), e.g. the Prisma CLI, which otherwise looks for
// DATABASE_URL in a .env next to the schema:
//   node ../../scripts/with-env.mjs user-service prisma migrate deploy
import { spawnSync } from 'node:child_process';
import { loadEnv } from '../packages/common/src/env.js';

const [app, ...command] = process.argv.slice(2);
if (!app || !command.length) {
  console.error('usage: node scripts/with-env.mjs <app> <command> [args...]');
  process.exit(2);
}
if (!loadEnv(app)) console.warn('warning: no root .env found (run `npm run env:init`)');

const result = spawnSync(command.join(' '), { stdio: 'inherit', shell: true, env: process.env });
process.exit(result.status ?? 1);
