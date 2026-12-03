import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { correlationId, requestLogger, notFoundHandler, errorHandler } from '@lifesure/common';
import { authenticate } from './auth.js';
import { buildRouteTable, matchesPrefix } from './routes.js';

export function createApp({ config, logger }) {
  const app = express();
  const routes = buildRouteTable(config);

  app.disable('x-powered-by');
  if (config.TRUST_PROXY) app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());
  if (config.CORS_ORIGIN) app.use(cors({ origin: config.CORS_ORIGIN.split(','), credentials: true }));
  app.use(correlationId);
  app.use(requestLogger(logger));

  // Aggregated health: /health (direct) and /api/health (through Caddy / the Vite proxy)
  const health = async (_req, res) => {
    const results = await Promise.all(
      routes.map(async (r) => {
        try {
          const resp = await fetch(new URL('/health', r.target), { signal: AbortSignal.timeout(2000) });
          return [r.name, resp.ok ? 'ok' : `status ${resp.status}`];
        } catch {
          return [r.name, 'down'];
        }
      }),
    );
    const services = Object.fromEntries(results);
    const allOk = results.every(([, s]) => s === 'ok');
    res.status(allOk ? 200 : 503).json({ status: allOk ? 'ok' : 'degraded', gateway: 'ok', services });
  };
  app.get('/health', health);
  app.get('/api/health', health);

  // Brute-force protection on login/register/refresh
  app.use(
    '/api/auth',
    rateLimit({
      windowMs: 60_000,
      limit: config.AUTH_RATE_LIMIT_PER_MIN,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (req, res) =>
        res.status(429).json({
          error: { code: 'RATE_LIMITED', message: 'Too many requests, try again in a minute', correlationId: req.correlationId },
        }),
    }),
  );

  app.use('/api', authenticate(config.JWT_ACCESS_SECRET));

  // Proxies. Bodies are not parsed in the gateway: requests (incl. file uploads) stream straight through.
  for (const route of routes) {
    app.use(
      createProxyMiddleware({
        target: route.target,
        changeOrigin: true,
        pathFilter: (path) => route.prefixes.some((p) => matchesPrefix(path, p)),
        proxyTimeout: 30_000,
        on: {
          error: (err, req, res) => {
            logger.error({ err: err.message, target: route.name }, 'proxy error');
            if (!res.headersSent) {
              res.writeHead(503, { 'content-type': 'application/json' });
            }
            res.end(
              JSON.stringify({
                error: {
                  code: 'SERVICE_UNAVAILABLE',
                  message: `${route.name} is unavailable`,
                  correlationId: req.correlationId,
                },
              }),
            );
          },
        },
      }),
    );
  }

  // Anything else, including /internal/*, is not exposed
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
