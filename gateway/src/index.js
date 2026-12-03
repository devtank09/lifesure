import { createLogger } from '@lifesure/common';
import { getConfig } from './config.js';
import { createApp } from './app.js';

const config = getConfig();
const logger = createLogger(config.SERVICE_NAME);
const app = createApp({ config, logger });

const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'gateway listening'));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    logger.info({ signal }, 'shutting down');
    server.close(() => process.exit(0));
  });
}
