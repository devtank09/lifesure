import { randomUUID } from 'node:crypto';

const HEADER = 'x-correlation-id';

/** Reuses the incoming x-correlation-id (set by the gateway) or creates one. */
export function correlationId(req, res, next) {
  const incoming = req.headers[HEADER];
  const id = typeof incoming === 'string' && incoming.length <= 100 ? incoming : randomUUID();
  req.headers[HEADER] = id;
  req.correlationId = id;
  res.setHeader(HEADER, id);
  next();
}
