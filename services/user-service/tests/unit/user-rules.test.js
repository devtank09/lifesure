import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { nextKycStatus } from '../../src/lib/kyc.js';
import { cityTier } from '../../src/lib/city-tier.js';
import { generateRefreshToken, hashToken, signAccessToken } from '../../src/lib/tokens.js';
import { ageOn, registerSchema, kycDecisionSchema } from '../../src/validators/users.schemas.js';

const doc = (docType, createdAt = '2026-01-01T00:00:00Z') => ({ docType, createdAt });

describe('mock KYC', () => {
  it('stays NOT_STARTED with only one required document', () => {
    expect(nextKycStatus('NOT_STARTED', [doc('ID_PROOF'), doc('PHOTO')])).toBe('NOT_STARTED');
  });

  it('becomes VERIFIED once ID and address proof exist', () => {
    expect(nextKycStatus('NOT_STARTED', [doc('ID_PROOF'), doc('ADDRESS_PROOF')])).toBe('VERIFIED');
  });

  it('after a rejection, needs both documents uploaded again', () => {
    const rejectedAt = '2026-02-01T00:00:00Z';
    const old = [doc('ID_PROOF'), doc('ADDRESS_PROOF')];
    expect(nextKycStatus('REJECTED', old, rejectedAt)).toBe('REJECTED');
    expect(nextKycStatus('REJECTED', [...old, doc('ID_PROOF', '2026-02-02T00:00:00Z')], rejectedAt)).toBe('REJECTED');
    expect(
      nextKycStatus(
        'REJECTED',
        [...old, doc('ID_PROOF', '2026-02-02T00:00:00Z'), doc('ADDRESS_PROOF', '2026-02-03T00:00:00Z')],
        rejectedAt,
      ),
    ).toBe('VERIFIED');
  });
});

describe('city tier', () => {
  it.each([
    ['Mumbai', 1],
    [' pune ', 1],
    ['Jaipur', 2],
    ['Shimla', 3],
    [null, null],
  ])('%s -> %s', (city, tier) => expect(cityTier(city)).toBe(tier));
});

describe('tokens', () => {
  const config = { JWT_ACCESS_SECRET: 'x'.repeat(32), ACCESS_TOKEN_TTL: '15m' };

  it('access token carries sub, email, name and role', () => {
    const token = signAccessToken(
      { id: 'u1', email: 'a@b.com', role: 'CUSTOMER' },
      { firstName: 'Asha', lastName: 'Rao' },
      config,
    );
    const claims = jwt.verify(token, config.JWT_ACCESS_SECRET);
    expect(claims).toMatchObject({ sub: 'u1', email: 'a@b.com', name: 'Asha Rao', role: 'CUSTOMER' });
  });

  it('stores only the hash of the refresh token', () => {
    const t = generateRefreshToken(7);
    expect(t.hash).toBe(hashToken(t.raw));
    expect(t.hash).not.toContain(t.raw);
    expect(t.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
  });
});

describe('validation', () => {
  it('computes age from date of birth', () => {
    expect(ageOn('2000-06-15', new Date('2026-06-14T00:00:00Z'))).toBe(25);
    expect(ageOn('2000-06-15', new Date('2026-06-15T00:00:00Z'))).toBe(26);
  });

  it('normalises email and enforces password rules', () => {
    const ok = registerSchema.safeParse({ email: ' A@B.com ', password: 'secret123', firstName: 'A', lastName: 'B' });
    expect(ok.success).toBe(true);
    expect(ok.data.email).toBe('a@b.com');
    expect(registerSchema.safeParse({ email: 'a@b.com', password: 'nodigits', firstName: 'A', lastName: 'B' }).success).toBe(
      false,
    );
  });

  it('requires a reason when rejecting KYC', () => {
    expect(kycDecisionSchema.safeParse({ kycStatus: 'REJECTED' }).success).toBe(false);
    expect(kycDecisionSchema.safeParse({ kycStatus: 'REJECTED', reason: 'Blurry ID' }).success).toBe(true);
    expect(kycDecisionSchema.safeParse({ kycStatus: 'VERIFIED' }).success).toBe(true);
  });
});
