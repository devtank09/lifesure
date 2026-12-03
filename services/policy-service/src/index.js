import cron from 'node-cron';
import { createInternalClient, createLogger } from '@lifesure/common';
import { createBroker } from '@lifesure/messaging';
import { createStorage } from '@lifesure/storage';
import { getConfig } from './config.js';
import { createPrisma } from './lib/prisma.js';
import { createApp } from './app.js';
import { registerConsumers } from './events/consumers.js';
import { POLICY_CONTAINER } from './services/policy.service.js';

const config = getConfig();
const logger = createLogger(config.SERVICE_NAME);

const prisma = createPrisma();
await prisma.$connect();

const storage = createStorage({ connectionString: config.BLOB_CONNECTION_STRING });
await storage.ensureContainers([POLICY_CONTAINER]);

const broker = await createBroker({ url: config.RABBITMQ_URL, serviceName: config.SERVICE_NAME, logger });
const clients = {
  product: createInternalClient({ baseUrl: config.PRODUCT_SERVICE_URL, internalKey: config.INTERNAL_API_KEY }),
  user: createInternalClient({ baseUrl: config.USER_SERVICE_URL, internalKey: config.INTERNAL_API_KEY }),
};

const { app, policyService, jobs } = createApp({ config, logger, prisma, broker, storage, clients });
await registerConsumers({ broker, prisma, policyService });

// Daily at 01:00 (run a single instance of this service, see docs/ARCHITECTURE.md §6.3)
if (config.CRON_ENABLED) cron.schedule('0 1 * * *', () => jobs.runAll());

const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'policy-service listening'));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await broker.close().catch(() => {});
    await prisma.$disconnect();
    process.exit(0);
  });
}
