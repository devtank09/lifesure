import { pinoHttp } from 'pino-http';

/** Logs one line per request with correlation id and user id. Health checks are not logged. */
export function requestLogger(logger) {
  return pinoHttp({
    logger,
    genReqId: (req) => req.correlationId,
    autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
    customProps: (req) => ({ correlationId: req.correlationId, userId: req.headers['x-user-id'] }),
    serializers: {
      req: (req) => ({ method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  });
}
