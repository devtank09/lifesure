import { z } from 'zod';
import { loadConfig } from '@lifesure/common';

export const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4002),
  SERVICE_NAME: z.string().default('product-quote-service'),
  MONGO_URL: z.string().min(1),
  RABBITMQ_URL: z.string().min(1),
  INTERNAL_API_KEY: z.string().min(8),
  QUOTE_VALIDITY_DAYS: z.coerce.number().int().min(1).default(30),
});

export const getConfig = () => loadConfig(configSchema);
