import { describe, it, expect } from 'vitest';
import { openAIBaseURL } from '../../src/lib/azure.js';
import { configSchema } from '../../src/config.js';

describe('openAIBaseURL', () => {
  it('accepts the resource endpoint, a project endpoint or a full v1 URL', () => {
    const expected = 'https://lifesure-ai.openai.azure.com/openai/v1/';
    expect(openAIBaseURL('https://lifesure-ai.openai.azure.com/')).toBe(expected);
    expect(openAIBaseURL('https://lifesure-ai.openai.azure.com/openai/v1')).toBe(expected);
    expect(openAIBaseURL('https://lifesure-ai.services.ai.azure.com/api/projects/lifesure')).toBe(
      'https://lifesure-ai.services.ai.azure.com/openai/v1/',
    );
  });
});

describe('configSchema', () => {
  it('allows empty Azure settings and rejects an endpoint that is not a URL', () => {
    expect(configSchema.safeParse({ AZURE_OPENAI_ENDPOINT: '' }).success).toBe(true);
    expect(configSchema.safeParse({ AZURE_OPENAI_ENDPOINT: 'lifesure-ai' }).success).toBe(false);
    const parsed = configSchema.parse({ AZURE_SEARCH_INDEX: '', AZURE_OPENAI_EMBEDDING_DIMENSIONS: '' });
    expect(parsed).toMatchObject({ AZURE_SEARCH_INDEX: 'lifesure-policy-docs', AZURE_OPENAI_EMBEDDING_DIMENSIONS: 1536 });
  });
});
