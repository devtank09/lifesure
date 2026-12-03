import express from 'express';
import { correlationId, createHealthRouter, errorHandler, notFoundHandler, requestLogger } from '@lifesure/common';
import { assistantRoutes } from './routes/index.js';
import { missingAzureSettings } from './config.js';

/** `assistant` is null when the Azure settings are missing: the routes then answer 503. */
export function createApp({ config, logger, assistant, store }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(correlationId);
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '50kb' }));

  app.use(
    createHealthRouter({
      service: config.SERVICE_NAME,
      checks: {
        azure: async () => {
          const missing = missingAzureSettings(config);
          if (missing.length) throw new Error(`not configured (${missing.join(', ')})`);
          await store.check(); // the search index exists (run the ingestion once to create it)
        },
      },
    }),
  );

  app.use('/api/assistant', assistantRoutes({ assistant, config }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
