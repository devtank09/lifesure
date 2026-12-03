import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';

export const REFRESH_COOKIE = 'ls_refresh';

/** Short-lived JWT read by the gateway: sub, email, name, role. */
export function signAccessToken(user, profile, config) {
  const name = profile ? `${profile.firstName} ${profile.lastName}`.trim() : user.email;
  return jwt.sign({ sub: user.id, email: user.email, name, role: user.role }, config.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: config.ACCESS_TOKEN_TTL,
  });
}

export const hashToken = (raw) => createHash('sha256').update(raw).digest('hex');

/** Random opaque refresh token. Only its hash is stored. */
export function generateRefreshToken(days) {
  const raw = randomBytes(48).toString('base64url');
  return { raw, hash: hashToken(raw), expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000) };
}

export function refreshCookieOptions(config) {
  return {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: config.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
  };
}
