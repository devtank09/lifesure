// Creates the project's single .env file (ADR-023) at the repository root.
// - No .env yet: copies .env.example and fills the empty secrets with random values.
// - .env exists: never overwritten. Settings added to .env.example since it was created (e.g. AZURE_*) are appended, empty.
// The same file is read by docker-compose (containers) and by every app on the host (packages/common/src/env.js).
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

const root = process.cwd();
const SECRETS = { POSTGRES_PASSWORD: 24, RABBITMQ_PASSWORD: 24, JWT_ACCESS_SECRET: 32, INTERNAL_API_KEY: 24 };

const keysOf = (text) =>
  Object.fromEntries(
    text
      .split(/\r?\n/)
      .filter((l) => /^[A-Z0-9_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  );

const envFile = join(root, '.env');
const example = readFileSync(join(root, '.env.example'), 'utf8');

if (!existsSync(envFile)) {
  let text = example;
  for (const [key, bytes] of Object.entries(SECRETS)) {
    text = text.replace(new RegExp(`^${key}=$`, 'm'), `${key}=${randomBytes(bytes).toString('hex')}`);
  }
  writeFileSync(envFile, text);
  console.log('created .env (with random secrets)');
} else {
  const current = keysOf(readFileSync(envFile, 'utf8'));
  const missing = Object.entries(keysOf(example)).filter(([key]) => !(key in current));
  if (missing.length) {
    appendFileSync(envFile, `\n# Added by env:init from .env.example\n${missing.map(([k, v]) => `${k}=${v}`).join('\n')}\n`);
    console.log(`updated .env (added ${missing.map(([k]) => k).join(', ')})`);
  } else {
    console.log('skip    .env (already up to date)');
  }
}

const values = keysOf(readFileSync(envFile, 'utf8'));
for (const key of Object.keys(SECRETS)) {
  if (!values[key]) console.warn(`warning: ${key} is empty in .env, fill it in`);
}

// Per-app .env files are no longer read (ADR-023).
const appDirs = ['gateway', 'frontend', ...readdirSync(join(root, 'services')).map((d) => join('services', d))];
const leftovers = appDirs.map((d) => join(d, '.env')).filter((f) => existsSync(join(root, f)));
if (leftovers.length) {
  console.warn(`note: these files are ignored now, move any custom values to the root .env and delete them:\n  ${leftovers.join('\n  ')}`);
}
