import { loadEnv } from './env.js';

/**
 * Loads the root .env (host only, see env.js), then validates process.env with the given Zod object schema.
 * The app name selects the host database; it defaults to the schema's SERVICE_NAME default.
 * Exits the process on invalid config.
 */
export function loadConfig(schema, app = schema.shape.SERVICE_NAME?.parse(undefined)) {
  loadEnv(app);

  const result = schema.safeParse(process.env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    process.stderr.write(`Invalid configuration:\n${problems}\n`);
    process.exit(1);
  }
  return result.data;
}
