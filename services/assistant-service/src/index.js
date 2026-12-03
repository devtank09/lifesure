import { createLogger } from '@lifesure/common';
import { getConfig } from './config.js';
import { createApp } from './app.js';
import { buildAssistant } from './lib/build-assistant.js';

const config = getConfig();
const logger = createLogger(config.SERVICE_NAME);
const { assistant, store } = buildAssistant(config, logger);
const app = createApp({ config, logger, assistant, store });

const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'assistant-service listening'));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    logger.info({ signal }, 'shutting down');
    server.close();
    process.exit(0);
  });
}
