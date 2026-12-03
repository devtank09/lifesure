import { ValidationError } from '../errors.js';

/**
 * Validates request parts with Zod schemas.
 *   router.post('/', validate({ body: schema }), controller)
 * Parsed values: req.body (replaced), req.validated.query, req.validated.params
 * (Express 5 makes req.query read-only, so parsed query/params live on req.validated.)
 */
export function validate({ body, query, params } = {}) {
  return (req, _res, next) => {
    const details = [];
    req.validated = req.validated || {};

    const run = (schema, value, prefix, assign) => {
      if (!schema) return;
      const result = schema.safeParse(value ?? {});
      if (result.success) assign(result.data);
      else
        for (const issue of result.error.issues) {
          details.push({ path: [prefix, ...issue.path].join('.'), message: issue.message });
        }
    };

    run(body, req.body, 'body', (data) => (req.body = data));
    run(query, req.query, 'query', (data) => (req.validated.query = data));
    run(params, req.params, 'params', (data) => (req.validated.params = data));

    if (details.length) return next(new ValidationError('Request validation failed', details));
    next();
  };
}
