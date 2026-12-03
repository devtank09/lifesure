import express from 'express';
import cookieParser from 'cookie-parser';
import {
  correlationId,
  requestLogger,
  createHealthRouter,
  notFoundHandler,
  errorHandler,
} from '@lifesure/common';
import { createEventPublisher } from './lib/events.js';
import { createAuthService } from './services/auth.service.js';
import { createProfileService } from './services/profile.service.js';
import { createKycService } from './services/kyc.service.js';
import { createAdminService } from './services/admin.service.js';
import { createAuthController } from './controllers/auth.controller.js';
import { createMeController } from './controllers/me.controller.js';
import { createAdminController } from './controllers/admin.controller.js';
import { authRoutes, meRoutes, adminRoutes, internalRoutes } from './routes/index.js';

/** Builds the Express app. Dependencies are injected so tests can replace them. */
export function createApp({ config, logger, prisma, broker, storage }) {
  const events = createEventPublisher(broker, logger);
  const authService = createAuthService({ prisma, config, events });
  const profileService = createProfileService({ prisma });
  const kycService = createKycService({ prisma, storage, events });
  const adminService = createAdminService({ prisma, kycService });

  const app = express();
  app.disable('x-powered-by');
  app.use(correlationId);
  app.use(requestLogger(logger));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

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

  app.use('/api/auth', authRoutes(createAuthController({ authService, config })));
  app.use('/api/users/me', meRoutes(createMeController({ profileService, kycService })));
  app.use('/api/users', adminRoutes(createAdminController({ adminService, kycService })));
  app.use('/internal', internalRoutes({ profileService, config }));

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
