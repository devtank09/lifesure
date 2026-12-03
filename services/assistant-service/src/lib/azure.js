// Clients for Azure AI Foundry (Azure OpenAI "v1" API) and Azure AI Search.
import OpenAI from 'openai';
import { AzureKeyCredential, SearchClient, SearchIndexClient } from '@azure/search-documents';

/**
 * Azure OpenAI v1 API: the standard OpenAI client pointed at <endpoint>/openai/v1/ (no api-version needed).
 * The `model` of every request is the *deployment name* in Foundry, not the model name.
 */
export const openAIBaseURL = (endpoint) => `${new URL(endpoint).origin}/openai/v1/`;

export function createOpenAIClient(config) {
  // Only the origin is used, so a pasted project endpoint (https://<resource>.services.ai.azure.com/api/projects/<name>)
  // or a trailing "/openai/v1" works as well as the plain resource endpoint.
  return new OpenAI({
    apiKey: config.AZURE_OPENAI_API_KEY,
    baseURL: openAIBaseURL(config.AZURE_OPENAI_ENDPOINT),
    timeout: 60_000,
    maxRetries: 2,
  });
}

export function createSearchClients(config) {
  const credential = new AzureKeyCredential(config.AZURE_SEARCH_API_KEY);
  return {
    indexClient: new SearchIndexClient(config.AZURE_SEARCH_ENDPOINT, credential),
    searchClient: new SearchClient(config.AZURE_SEARCH_ENDPOINT, config.AZURE_SEARCH_INDEX, credential),
  };
}
