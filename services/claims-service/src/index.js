import { createLogger, createInternalClient } from '@lifesure/common';
import { createBroker } from '@lifesure/messaging';
import { createStorage } from '@lifesure/storage';
import { getConfig } from './config.js';
import { createPrisma } from './lib/prisma.js';
import { createApp } from './app.js';
import { CLAIM_CONTAINER } from './services/claims.service.js';

const config = getConfig();
const logger = createLogger(config.SERVICE_NAME);

const prisma = createPrisma();
await prisma.$connect();

const storage = createStorage({ connectionString: config.BLOB_CONNECTION_STRING });
await storage.ensureContainers([CLAIM_CONTAINER]);

const broker = await createBroker({ url: config.RABBITMQ_URL, serviceName: config.SERVICE_NAME, logger });
const policyApi = createInternalClient({ baseUrl: config.POLICY_SERVICE_URL, internalKey: config.INTERNAL_API_KEY });

const app = createApp({ config, logger, prisma, broker, storage, policyApi });
const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'claims-service listening'));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await broker.close().catch(() => {});
    await prisma.$disconnect();
    process.exit(0);
  });
}
