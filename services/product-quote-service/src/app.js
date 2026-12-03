import express from 'express';
import mongoose from 'mongoose';
import { correlationId, requestLogger, createHealthRouter, notFoundHandler, errorHandler } from '@lifesure/common';
import { createProductService } from './services/product.service.js';
import { createQuoteService } from './services/quote.service.js';
import { productRoutes, quoteRoutes, internalRoutes } from './routes/index.js';

export function createApp({ config, logger, broker }) {
  const productService = createProductService();
  const quoteService = createQuoteService({ productService, config });

  const app = express();
  app.disable('x-powered-by');
  app.use(correlationId);
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '200kb' }));

  app.use(
    createHealthRouter({
      service: config.SERVICE_NAME,
      checks: {
        mongo: async () => {
          if (mongoose.connection.readyState !== 1) throw new Error('not connected');
          await mongoose.connection.db.admin().ping();
        },
        rabbitmq: () => broker.check(),
      },
    }),
  );

  app.use('/api/products', productRoutes({ productService }));
  app.use('/api/quotes', quoteRoutes({ quoteService }));
  app.use('/internal', internalRoutes({ quoteService, productService, config }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return { app, quoteService };
}
