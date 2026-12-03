import pino from 'pino';

const REDACT = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-internal-key"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.accessToken',
];

export function createLogger(service) {
  const pretty = process.env.NODE_ENV === 'development' && process.env.LOG_PRETTY !== 'false';
  return pino({
    level: process.env.LOG_LEVEL || 'info',
    base: { service, env: process.env.NODE_ENV },
    redact: { paths: REDACT, censor: '[redacted]' },
    ...(pretty && {
      transport: {
        target: 'pino-pretty',
        options: { colorize: true, singleLine: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname,env,service' },
      },
    }),
  });
}
