import { Router } from 'express';

/**
 * GET /health -> liveness (process is up)
 * GET /ready  -> readiness: runs every check, 503 if any fails
 *   createHealthRouter({ service: 'user-service', checks: { postgres: () => prisma.$queryRaw`SELECT 1` } })
 */
export function createHealthRouter({ service, checks = {} }) {
  const router = Router();

  router.get('/health', (_req, res) => res.json({ status: 'ok', service }));

  router.get('/ready', async (_req, res) => {
    const results = {};
    let healthy = true;
    for (const [name, check] of Object.entries(checks)) {
      try {
        await check();
        results[name] = 'ok';
      } catch (err) {
        healthy = false;
        results[name] = `error: ${err.message}`;
      }
    }
    res.status(healthy ? 200 : 503).json({ status: healthy ? 'ok' : 'degraded', service, checks: results });
  });

  return router;
}
