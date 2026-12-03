import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { ok, UpstreamError, validate } from '@lifesure/common';
import { requireAuth, requireRole, ROLES } from '@lifesure/auth';

export const INSURANCE_TYPES = ['HEALTH', 'PERSONAL_ACCIDENT', 'TERM_LIFE', 'MOTOR', 'GENERAL'];

const askBody = z.object({
  question: z.string().trim().min(3).max(1000),
  insuranceType: z.enum(INSURANCE_TYPES).optional(),
  // Previous turns of this chat (the browser keeps them; the service is stateless). Text only, last 6 turns.
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(4000) }))
    .max(6)
    .default([]),
});

/** /api/assistant */
export function assistantRoutes({ assistant, config }) {
  const r = Router();
  r.use(requireAuth);

  const available = (_req, _res, next) =>
    next(assistant ? undefined : new UpstreamError('The policy assistant is not configured yet.', 503));

  // Every question costs an embedding + a chat completion, so limit per user (not per IP).
  const askLimiter = rateLimit({
    windowMs: 60_000,
    limit: config.ASSISTANT_RATE_LIMIT_PER_MIN,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many questions. Please wait a minute.', correlationId: req.correlationId },
      }),
  });

  r.post('/ask', available, askLimiter, validate({ body: askBody }), async (req, res) =>
    ok(res, await assistant.ask(req.body)),
  );

  r.get('/documents', available, async (_req, res) => ok(res, await assistant.listDocuments()));

  // Re-runs the ingestion pipeline over KNOWLEDGE_DIR (also available as `npm run ingest`).
  r.post('/ingest', requireRole(ROLES.ADMIN), available, async (_req, res) => ok(res, await assistant.ingest()));

  return r;
}
