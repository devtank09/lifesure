import { z } from 'zod';
import { loadConfig } from '@lifesure/common';

// An empty value (e.g. 'AZURE_SEARCH_INDEX=' in .env) means: use the default.
const emptyAsUndefined = (schema) => z.preprocess((v) => (v === '' ? undefined : v), schema);
const optionalUrl = z.union([z.literal(''), z.url({ protocol: /^https?$/ })]).default('');

// The Azure settings are optional so the service (and `npm run dev`) starts without them:
// until they are set, /api/assistant/* answers 503 and /ready reports "azure: not configured".
export const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4007),
  SERVICE_NAME: z.string().default('assistant-service'),

  // Azure AI Foundry (Azure OpenAI): https://<resource>.openai.azure.com or https://<resource>.services.ai.azure.com
  AZURE_OPENAI_ENDPOINT: optionalUrl,
  AZURE_OPENAI_API_KEY: z.string().optional().default(''),
  AZURE_OPENAI_CHAT_DEPLOYMENT: z.string().optional().default(''),
  AZURE_OPENAI_EMBEDDING_DEPLOYMENT: z.string().optional().default(''),
  // Must match the embedding model (text-embedding-3-small: 1536, text-embedding-3-large: up to 3072).
  // Changing it requires deleting the search index and ingesting again.
  AZURE_OPENAI_EMBEDDING_DIMENSIONS: emptyAsUndefined(z.coerce.number().int().min(256).max(3072).default(1536)),

  // Azure AI Search: https://<service>.search.windows.net + admin key (creates the index and uploads chunks)
  AZURE_SEARCH_ENDPOINT: optionalUrl,
  AZURE_SEARCH_API_KEY: z.string().optional().default(''),
  AZURE_SEARCH_INDEX: emptyAsUndefined(z.string().regex(/^[a-z0-9][a-z0-9-]{1,126}$/).default('lifesure-policy-docs')),

  KNOWLEDGE_DIR: z.string().default('./knowledge'),
  ASSISTANT_TOP_K: z.coerce.number().int().min(1).max(20).default(5),
  ASSISTANT_MAX_ANSWER_TOKENS: z.coerce.number().int().min(256).max(16000).default(2000),
  ASSISTANT_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(10),
});

const AZURE_KEYS = [
  'AZURE_OPENAI_ENDPOINT',
  'AZURE_OPENAI_API_KEY',
  'AZURE_OPENAI_CHAT_DEPLOYMENT',
  'AZURE_OPENAI_EMBEDDING_DEPLOYMENT',
  'AZURE_SEARCH_ENDPOINT',
  'AZURE_SEARCH_API_KEY',
];

/** Names of the Azure settings that are still empty. */
export const missingAzureSettings = (config) => AZURE_KEYS.filter((k) => !config[k]);

export const getConfig = () => loadConfig(configSchema);
