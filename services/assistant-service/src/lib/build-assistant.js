// Wires the real Azure clients into the assistant. Returns { assistant: null } when Azure is not configured.
import { missingAzureSettings } from '../config.js';
import { createOpenAIClient, createSearchClients } from './azure.js';
import { createEmbedder } from '../rag/embedder.js';
import { createSearchStore } from '../rag/search-store.js';
import { createAssistantService, createChat } from '../rag/assistant.service.js';

export function buildAssistant(config, logger) {
  const missing = missingAzureSettings(config);
  if (missing.length) {
    logger.warn({ missing }, 'Azure AI Foundry / AI Search not configured: the policy assistant is disabled');
    return { assistant: null, store: null };
  }
  const openai = createOpenAIClient(config);
  const { indexClient, searchClient } = createSearchClients(config);
  const embedder = createEmbedder({
    openai,
    deployment: config.AZURE_OPENAI_EMBEDDING_DEPLOYMENT,
    dimensions: config.AZURE_OPENAI_EMBEDDING_DIMENSIONS,
  });
  const store = createSearchStore({
    indexClient,
    searchClient,
    indexName: config.AZURE_SEARCH_INDEX,
    dimensions: config.AZURE_OPENAI_EMBEDDING_DIMENSIONS,
  });
  const chat = createChat({ openai, deployment: config.AZURE_OPENAI_CHAT_DEPLOYMENT });
  return { assistant: createAssistantService({ embedder, store, chat, config, logger }), store, embedder };
}
