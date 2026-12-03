import express from 'express';
import { correlationId, requestLogger, createHealthRouter, notFoundHandler, errorHandler } from '@lifesure/common';
import { createEventPublisher } from './lib/events.js';
import { createApplicationService } from './services/application.service.js';
import { createPolicyService } from './services/policy.service.js';
import { createJobs } from './services/jobs.service.js';
import { applicationRoutes, policyRoutes, internalRoutes } from './routes/index.js';

/** Builds the Express app and services. clients = { product, user } internal HTTP clients. */
export function createApp({ config, logger, prisma, broker, storage, clients }) {
  const events = createEventPublisher(broker, logger);
  const applicationService = createApplicationService({ prisma, events, clients });
  const policyService = createPolicyService({ prisma, events, clients, storage, config, logger });
  const jobs = createJobs({ prisma, events, logger });

  const app = express();
  app.disable('x-powered-by');
  app.use(correlationId);
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '200kb' }));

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

  app.use('/api/applications', applicationRoutes({ applicationService }));
  app.use('/api/policies', policyRoutes({ policyService }));
  app.use('/internal', internalRoutes({ policyService, jobs, config }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return { app, applicationService, policyService, jobs };
}
