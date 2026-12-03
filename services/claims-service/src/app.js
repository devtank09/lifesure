import express from 'express';
import { correlationId, requestLogger, createHealthRouter, notFoundHandler, errorHandler } from '@lifesure/common';
import { createEventPublisher } from './lib/events.js';
import { createClaimsService } from './services/claims.service.js';
import { claimRoutes } from './routes/index.js';

/** Builds the Express app. Dependencies are injected so tests can replace them. */
export function createApp({ config, logger, prisma, broker, storage, policyApi }) {
  const events = createEventPublisher(broker, logger);
  const claimsService = createClaimsService({ prisma, storage, events, policyApi });

  const app = express();
  app.disable('x-powered-by');
  app.use(correlationId);
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '100kb' }));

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

  app.use('/api/claims', claimRoutes({ claimsService }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
