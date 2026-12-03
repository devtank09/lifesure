import { AppError } from '../errors.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found`, correlationId: req.correlationId },
  });
}

/** Formats every error as { error: { code, message, details?, correlationId } }. */
export function errorHandler(logger) {
  // Express recognises error handlers by their 4 arguments.
  return (err, req, res, _next) => {
    const log = req.log || logger;

    // Body parser / multer errors carry a status of their own
    if (!(err instanceof AppError) && err.type === 'entity.parse.failed') {
      return send(res, req, 400, 'VALIDATION_ERROR', 'Malformed JSON body');
    }
    if (!(err instanceof AppError) && err.name === 'MulterError') {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 5 MB)' : err.message;
      return send(res, req, 400, 'VALIDATION_ERROR', message);
    }

    if (err instanceof AppError) {
      if (err.status >= 500) log.error({ err }, err.message);
      else log.debug({ err: { code: err.code, message: err.message } }, 'request failed');
      const details = err.reason ? { reason: err.reason, ...(err.details && { info: err.details }) } : err.details;
      return send(res, req, err.status, err.code, err.message, details);
    }

    log.error({ err }, 'unhandled error');
    return send(res, req, 500, 'INTERNAL_ERROR', 'Something went wrong');
  };
}

function send(res, req, status, code, message, details) {
  res.status(status).json({
    error: { code, message, ...(details !== undefined && { details }), correlationId: req.correlationId },
  });
}
