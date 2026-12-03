import { describe, it, expect, vi } from 'vitest';
import { requireAuth, requireRole, isOwnerOrStaff } from '../src/index.js';

const run = (mw, req) => {
  const next = vi.fn();
  mw(req, {}, next);
  return next;
};

describe('auth middleware', () => {
  it('builds req.user from gateway headers', () => {
    const req = { headers: { 'x-user-id': 'u1', 'x-user-role': 'CUSTOMER', 'x-user-name': 'Asha%20Rao' } };
    const next = run(requireAuth, req);
    expect(next).toHaveBeenCalledWith();
    expect(req.user).toMatchObject({ id: 'u1', role: 'CUSTOMER', name: 'Asha Rao' });
  });

  it('rejects requests without identity headers', () => {
    const next = run(requireAuth, { headers: {} });
    expect(next.mock.calls[0][0].status).toBe(401);
  });

  it('enforces roles', () => {
    expect(run(requireRole('ADMIN'), { user: { role: 'CUSTOMER' } }).mock.calls[0][0].status).toBe(403);
    expect(run(requireRole('ADMIN'), { user: { role: 'ADMIN' } })).toHaveBeenCalledWith();
  });

  it('owner or staff can access a resource', () => {
    expect(isOwnerOrStaff({ id: 'u1', role: 'CUSTOMER' }, 'u1')).toBe(true);
    expect(isOwnerOrStaff({ id: 'u2', role: 'CUSTOMER' }, 'u1')).toBe(false);
    expect(isOwnerOrStaff({ id: 'o1', role: 'CLAIMS_OFFICER' }, 'u1')).toBe(true);
  });
});
