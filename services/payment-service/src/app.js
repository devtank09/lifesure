import express from 'express';
import {
  correlationId,
  createHealthRouter,
  createInternalClient,
  errorHandler,
  notFoundHandler,
  requestLogger,
} from '@lifesure/common';
import { createEventPublisher } from './lib/events.js';
import { createPaymentService } from './services/payment.service.js';
import { paymentRoutes } from './routes/index.js';

/** Builds the Express app. Dependencies are injected so tests can replace them. */
export function createApp({ config, logger, prisma, broker, storage, policyApi, sleep }) {
  const events = createEventPublisher(broker, logger);
  const paymentService = createPaymentService({
    prisma,
    events,
    storage,
    config,
    logger,
    sleep,
    policyApi:
      policyApi ?? createInternalClient({ baseUrl: config.POLICY_SERVICE_URL, internalKey: config.INTERNAL_API_KEY }),
  });

  const app = express();
  app.disable('x-powered-by');
  app.use(correlationId);
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '50kb' }));

  app.use(
    createHealthRouter({
      service: config.SERVICE_NAME,
      checks: {
        postgres: () => prisma.$queryRaw`SELECT 1`,
        rabbitmq: () => broker.check(),
        blob: () => storage.check(),
      },
    }),
  );

  app.use('/api/payments', paymentRoutes({ paymentService }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return { app, paymentService };
}
