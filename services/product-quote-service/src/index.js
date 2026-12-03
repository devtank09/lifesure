import mongoose from 'mongoose';
import { createLogger } from '@lifesure/common';
import { createBroker } from '@lifesure/messaging';
import { getConfig } from './config.js';
import { createApp } from './app.js';
import { registerConsumers } from './events/consumers.js';
import { seedProducts } from './seed/seed-products.js';

const config = getConfig();
const logger = createLogger(config.SERVICE_NAME);

await mongoose.connect(config.MONGO_URL, { serverSelectionTimeoutMS: 10_000 });
await mongoose.syncIndexes();

// Products are reference data: load the seed catalog on first start (empty collection only)
const seeded = await seedProducts({ onlyIfEmpty: true });
if (seeded) logger.info({ count: seeded }, 'seeded product catalog');

const broker = await createBroker({ url: config.RABBITMQ_URL, serviceName: config.SERVICE_NAME, logger });
const { app, quoteService } = createApp({ config, logger, broker });
await registerConsumers({ broker, quoteService });

const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'product-quote-service listening'));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await broker.close().catch(() => {});
    await mongoose.disconnect();
    process.exit(0);
  });
}
