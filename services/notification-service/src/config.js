import { z } from 'zod';
import { loadConfig } from '@lifesure/common';

export const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4006),
  SERVICE_NAME: z.string().default('notification-service'),
  MONGO_URL: z.string().min(1),
  RABBITMQ_URL: z.string().min(1),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  MAIL_FROM: z.string().default('LifeSure <no-reply@lifesure.local>'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
});

export const getConfig = () => loadConfig(configSchema);
