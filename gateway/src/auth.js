import jwt from 'jsonwebtoken';
import { isPublicRoute } from './routes.js';

const IDENTITY_HEADERS = ['x-user-id', 'x-user-email', 'x-user-name', 'x-user-role'];

/**
 * 1. Strips identity headers sent by the client (they could be forged).
 * 2. Verifies the Bearer token and sets the identity headers for the downstream service.
 * 3. Rejects non-public routes without a valid token.
 */
export function authenticate(secret) {
  return (req, res, next) => {
    for (const h of IDENTITY_HEADERS) delete req.headers[h];

    // Mounted at /api, so rebuild the full path
    const publicRoute = isPublicRoute(req.method, req.baseUrl + req.path);
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;

    if (token) {
      try {
        const claims = jwt.verify(token, secret, { algorithms: ['HS256'] });
        req.headers['x-user-id'] = claims.sub;
        req.headers['x-user-email'] = claims.email;
        req.headers['x-user-name'] = encodeURIComponent(claims.name || '');
        req.headers['x-user-role'] = claims.role;
        req.user = { id: claims.sub, role: claims.role };
      } catch (err) {
        if (!publicRoute) {
          const expired = err.name === 'TokenExpiredError';
          return res.status(401).json({
            error: {
              code: 'UNAUTHENTICATED',
              message: expired ? 'Access token expired' : 'Invalid access token',
              correlationId: req.correlationId,
            },
          });
        }
      }
    }

    if (!req.user && !publicRoute) {
      return res.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required', correlationId: req.correlationId },
      });
    }
    // The token itself is not needed downstream
    delete req.headers.authorization;
    next();
  };
}
