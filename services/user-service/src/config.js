import { z } from 'zod';
import { loadConfig } from '@lifesure/common';

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

export const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4001),
  SERVICE_NAME: z.string().default('user-service'),
  DATABASE_URL: z.string().min(1),
  RABBITMQ_URL: z.string().min(1),
  BLOB_CONNECTION_STRING: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(16),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().min(1).default(7),
  COOKIE_SECURE: bool,
  INTERNAL_API_KEY: z.string().min(8),
});

export const getConfig = () => loadConfig(configSchema);
