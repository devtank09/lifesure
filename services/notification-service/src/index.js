import mongoose from 'mongoose';
import { createLogger } from '@lifesure/common';
import { createBroker } from '@lifesure/messaging';
import { getConfig } from './config.js';
import { createApp } from './app.js';
import { createMailer } from './lib/mailer.js';
import { registerConsumers } from './events/consumers.js';

const config = getConfig();
const logger = createLogger(config.SERVICE_NAME);

await mongoose.connect(config.MONGO_URL, { serverSelectionTimeoutMS: 10_000 });
await mongoose.syncIndexes();

const broker = await createBroker({ url: config.RABBITMQ_URL, serviceName: config.SERVICE_NAME, logger });
const { app, notificationService } = createApp({ config, logger, broker, mailer: createMailer(config) });
await registerConsumers({ broker, notificationService });

const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'notification-service listening'));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await broker.close().catch(() => {});
    await mongoose.disconnect();
    process.exit(0);
  });
}
