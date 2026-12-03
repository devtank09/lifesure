import { z } from 'zod';
import { loadConfig } from '@lifesure/common';

export const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4004),
  SERVICE_NAME: z.string().default('payment-service'),
  DATABASE_URL: z.string().min(1),
  RABBITMQ_URL: z.string().min(1),
  BLOB_CONNECTION_STRING: z.string().min(1),
  INTERNAL_API_KEY: z.string().min(8),
  POLICY_SERVICE_URL: z.url(),
  MOCK_GATEWAY_DELAY_MS: z.coerce.number().int().min(0).default(1000),
});

export const getConfig = () => loadConfig(configSchema);
