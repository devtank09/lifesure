import { z } from 'zod';
import { loadConfig } from '@lifesure/common';

const bool = (def) =>
  z
    .enum(['true', 'false'])
    .default(def)
    .transform((v) => v === 'true');

export const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4003),
  SERVICE_NAME: z.string().default('policy-service'),
  DATABASE_URL: z.string().min(1),
  RABBITMQ_URL: z.string().min(1),
  BLOB_CONNECTION_STRING: z.string().min(1),
  INTERNAL_API_KEY: z.string().min(8),
  USER_SERVICE_URL: z.url(),
  PRODUCT_SERVICE_URL: z.url(),
  CRON_ENABLED: bool('true'),
  ALLOW_JOB_TRIGGER: bool('false'),
  FREE_LOOK_DAYS: z.coerce.number().int().min(0).default(15),
});

export const getConfig = () => loadConfig(configSchema);
