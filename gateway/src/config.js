import { z } from 'zod';
import { loadConfig } from '@lifesure/common';

export const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(8080),
  SERVICE_NAME: z.string().default('gateway'),
  JWT_ACCESS_SECRET: z.string().min(16),
  CORS_ORIGIN: z.string().optional(),
  TRUST_PROXY: z.coerce.number().default(0),
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().default(20),
  USER_SERVICE_URL: z.url(),
  PRODUCT_SERVICE_URL: z.url(),
  POLICY_SERVICE_URL: z.url(),
  PAYMENT_SERVICE_URL: z.url(),
  CLAIMS_SERVICE_URL: z.url(),
  NOTIFICATION_SERVICE_URL: z.url(),
  // Default for running on the host; docker-compose sets the container URL (ADR-022).
  ASSISTANT_SERVICE_URL: z.url().default('http://localhost:4007'),
});

export const getConfig = () => loadConfig(configSchema);
