import bcrypt from 'bcryptjs';
import { ConflictError, ForbiddenError, UnauthenticatedError } from '@lifesure/common';
import { generateRefreshToken, hashToken, signAccessToken } from '../lib/tokens.js';
import { fullName, serializeUser } from '../lib/serializers.js';

export const BCRYPT_COST = 12;
// Hash of a random string, compared against when the email is unknown
const DUMMY_HASH = bcrypt.hashSync('lifesure-timing-equaliser', BCRYPT_COST);

export function createAuthService({ prisma, config, events }) {
  /** Creates an access token + a stored refresh token. */
  async function issueTokens(user) {
    const refresh = generateRefreshToken(config.REFRESH_TOKEN_DAYS);
    await prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: refresh.hash, expiresAt: refresh.expiresAt },
    });
    return { accessToken: signAccessToken(user, user.profile, config), refreshToken: refresh.raw };
  }

  async function register({ email, phone, password, firstName, lastName }, { correlationId } = {}) {
    if (await prisma.user.findUnique({ where: { email } })) {
      throw new ConflictError('An account with this email already exists');
    }
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    let user;
    try {
      user = await prisma.user.create({
        data: { email, phone, passwordHash, profile: { create: { firstName, lastName } } },
        include: { profile: true },
      });
    } catch (err) {
      if (err.code === 'P2002') throw new ConflictError('An account with this email already exists');
      throw err;
    }

    await events.publish(
      'user.registered',
      { userId: user.id, email: user.email, firstName },
      { recipient: recipientOf(user), correlationId },
    );
    return { user: serializeUser(user), ...(await issueTokens(user)) };
  }

  async function login({ email, password }) {
    const user = await prisma.user.findUnique({ where: { email }, include: { profile: true } });
    // Same message and similar timing for unknown email and wrong password (no account enumeration)
    const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !passwordOk) {
      throw new UnauthenticatedError('Invalid email or password');
    }
    if (user.status !== 'ACTIVE') throw new ForbiddenError('This account is suspended');

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      include: { profile: true },
    });
    return { user: serializeUser(updated), ...(await issueTokens(updated)) };
  }

  /** Rotates the refresh token. Re-use of a revoked token revokes every session of that user. */
  async function refresh(rawToken) {
    if (!rawToken) throw new UnauthenticatedError('No session');
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { user: { include: { profile: true } } },
    });
    if (!stored) throw new UnauthenticatedError('Session expired, please log in again');

    if (stored.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthenticatedError('Session expired, please log in again');
    }
    if (stored.expiresAt < new Date() || stored.user.status !== 'ACTIVE') {
      throw new UnauthenticatedError('Session expired, please log in again');
    }

    await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    return { user: serializeUser(stored.user), ...(await issueTokens(stored.user)) };
  }

  async function logout(rawToken) {
    if (!rawToken) return;
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  return { register, login, refresh, logout };
}

export const recipientOf = (user) => ({
  userId: user.id,
  email: user.email,
  name: fullName(user.profile),
  phone: user.phone ?? undefined,
});
