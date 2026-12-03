import { created, ok } from '@lifesure/common';
import { REFRESH_COOKIE, refreshCookieOptions } from '../lib/tokens.js';

export function createAuthController({ authService, config }) {
  const cookieOpts = refreshCookieOptions(config);
  const { maxAge: _maxAge, ...clearOpts } = cookieOpts;

  /** Sets the refresh cookie and returns { accessToken, user } (the refresh token never goes in the body). */
  const respondWithSession = (res, { refreshToken, accessToken, user }, send = ok) => {
    res.cookie(REFRESH_COOKIE, refreshToken, cookieOpts);
    return send(res, { accessToken, user });
  };

  return {
    register: async (req, res) => {
      const session = await authService.register(req.body, { correlationId: req.correlationId });
      respondWithSession(res, session, created);
    },

    login: async (req, res) => {
      respondWithSession(res, await authService.login(req.body));
    },

    refresh: async (req, res) => {
      try {
        respondWithSession(res, await authService.refresh(req.cookies[REFRESH_COOKIE]));
      } catch (err) {
        res.clearCookie(REFRESH_COOKIE, clearOpts);
        throw err;
      }
    },

    logout: async (req, res) => {
      await authService.logout(req.cookies[REFRESH_COOKIE]);
      res.clearCookie(REFRESH_COOKIE, clearOpts);
      res.status(204).end();
    },
  };
}
