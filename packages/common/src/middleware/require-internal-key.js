import { timingSafeEqual } from 'node:crypto';
import { ForbiddenError } from '../errors.js';

/** Protects /internal/* routes: only other LifeSure services know the key. */
export function requireInternalKey(expectedKey) {
  const expected = Buffer.from(expectedKey);
  return (req, _res, next) => {
    const given = Buffer.from(String(req.headers['x-internal-key'] || ''));
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return next(new ForbiddenError('Internal endpoint'));
    }
    next();
  };
}
