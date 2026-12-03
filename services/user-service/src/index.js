import { createLogger } from '@lifesure/common';
import { createBroker } from '@lifesure/messaging';
import { createStorage } from '@lifesure/storage';
import { getConfig } from './config.js';
import { createPrisma } from './lib/prisma.js';
import { createApp } from './app.js';
import { KYC_CONTAINER } from './services/kyc.service.js';

const config = getConfig();
const logger = createLogger(config.SERVICE_NAME);

const prisma = createPrisma();
await prisma.$connect();

const storage = createStorage({ connectionString: config.BLOB_CONNECTION_STRING });
await storage.ensureContainers([KYC_CONTAINER]);

const broker = await createBroker({ url: config.RABBITMQ_URL, serviceName: config.SERVICE_NAME, logger });

const app = createApp({ config, logger, prisma, broker, storage });
const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'user-service listening'));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await broker.close().catch(() => {});
    await prisma.$disconnect();
    process.exit(0);
  });
}
