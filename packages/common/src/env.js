// One .env file for the whole project (ADR-023): <repo root>/.env.
//
// - Docker / Azure VM: docker-compose reads the root .env and passes explicit `environment:` values to every container.
//   The image contains no .env file (.dockerignore), so loadEnv() does nothing there.
// - Host (`npm run dev`, migrations, seeds, tests): loadEnv() loads the root .env, then fills in the values that differ
//   between the host and Docker (localhost URLs, the app's own database name, ...). Values already in the
//   environment are never overwritten, so `FOO=bar npm run dev` still wins.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const AZURITE_KEY =
  'Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==';

/** Database of each app on the host. Docker sets DATABASE_URL / MONGO_URL itself (docker-compose.yml). */
export const APP_DATABASES = {
  'user-service': { postgres: 'lifesure_users' },
  'product-quote-service': { mongo: 'lifesure_products' },
  'policy-service': { postgres: 'lifesure_policies' },
  'payment-service': { postgres: 'lifesure_payments' },
  'claims-service': { postgres: 'lifesure_claims' },
  'notification-service': { mongo: 'lifesure_notifications' },
};

/** The monorepo root: the nearest directory, upwards from `start`, whose package.json declares workspaces. */
export function findRepoRoot(start = process.cwd()) {
  let dir = start;
  for (;;) {
    const pkg = join(dir, 'package.json');
    if (existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).workspaces) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Host values derived from the root .env. Only keys that are unset or empty are filled in. */
export function hostDefaults(env, app) {
  const pgUser = env.POSTGRES_USER || 'lifesure';
  const mqUser = env.RABBITMQ_USER || 'lifesure';
  const db = APP_DATABASES[app] || {};
  return {
    NODE_ENV: 'development',
    RABBITMQ_URL: `amqp://${mqUser}:${env.RABBITMQ_PASSWORD}@localhost:5672`,
    ...(db.postgres && {
      DATABASE_URL: `postgresql://${pgUser}:${env.POSTGRES_PASSWORD}@localhost:${env.POSTGRES_HOST_PORT || 5432}/${db.postgres}`,
    }),
    ...(db.mongo && { MONGO_URL: `mongodb://localhost:27017/${db.mongo}` }),
    BLOB_CONNECTION_STRING: `DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=${AZURITE_KEY};BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1;`,
    USER_SERVICE_URL: 'http://localhost:4001',
    PRODUCT_SERVICE_URL: 'http://localhost:4002',
    POLICY_SERVICE_URL: 'http://localhost:4003',
    PAYMENT_SERVICE_URL: 'http://localhost:4004',
    CLAIMS_SERVICE_URL: 'http://localhost:4005',
    NOTIFICATION_SERVICE_URL: 'http://localhost:4006',
    ASSISTANT_SERVICE_URL: 'http://localhost:4007',
    SMTP_HOST: '127.0.0.1',
    FRONTEND_URL: 'http://localhost:5173',
    CORS_ORIGIN: 'http://localhost:5173',
    TRUST_PROXY: '1',
  };
}

/**
 * Loads the root .env for `app` (e.g. 'user-service') when running on the host. Returns the file path, or null
 * when there is no root .env (inside Docker).
 */
export function loadEnv(app, { start = process.cwd() } = {}) {
  const root = findRepoRoot(start);
  const file = root && join(root, '.env');
  if (!file || !existsSync(file)) return null;

  const before = new Set(Object.keys(process.env));
  process.loadEnvFile(file);
  // NODE_ENV in the root .env is meant for docker-compose (production); on the host the default is development.
  if (!before.has('NODE_ENV')) delete process.env.NODE_ENV;
  // Container host names in the root .env (e.g. SMTP_HOST=mailpit) do not resolve on the host.
  if (process.env.SMTP_HOST === 'mailpit') process.env.SMTP_HOST = '';

  for (const [key, value] of Object.entries(hostDefaults(process.env, app))) {
    if (!process.env[key]) process.env[key] = value;
  }
  return file;
}
