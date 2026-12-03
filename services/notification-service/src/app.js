import express from 'express';
import mongoose from 'mongoose';
import { correlationId, createHealthRouter, errorHandler, notFoundHandler, requestLogger } from '@lifesure/common';
import { createNotificationService } from './services/notification.service.js';
import { notificationRoutes } from './routes/index.js';

export function createApp({ config, logger, broker, mailer }) {
  const notificationService = createNotificationService({ mailer, config, logger });

  const app = express();
  app.disable('x-powered-by');
  app.use(correlationId);
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '20kb' }));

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

  app.use('/api/notifications', notificationRoutes({ notificationService }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return { app, notificationService };
}
