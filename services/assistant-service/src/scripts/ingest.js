// Runs the ingestion pipeline from the command line:
//   npm run ingest -w services/assistant-service
//   docker compose exec assistant-service npm run ingest
import { createLogger } from '@lifesure/common';
import { getConfig, missingAzureSettings } from '../config.js';
import { buildAssistant } from '../lib/build-assistant.js';
import { ingestKnowledgeBase } from '../rag/ingest.js';

const config = getConfig();
const logger = createLogger(`${config.SERVICE_NAME}-ingest`);
const missing = missingAzureSettings(config);
if (missing.length) {
  console.error(`Set these in the root .env (the only .env file of the project): ${missing.join(', ')}`);
  process.exit(1);
}

const { store, embedder } = buildAssistant(config, logger);
const summary = await ingestKnowledgeBase({ dir: config.KNOWLEDGE_DIR, embedder, store, logger });

console.log(`\nIndex "${config.AZURE_SEARCH_INDEX}":`);
for (const d of summary.documents) console.log(`  ok      ${d.title}: ${d.pages} pages, ${d.chunks} chunks`);
for (const f of summary.failed) console.log(`  FAILED  ${f.file}: ${f.error}`);
for (const r of summary.removed) console.log(`  removed ${r} (file no longer in ${config.KNOWLEDGE_DIR})`);
process.exit(summary.failed.length ? 1 : 0);
