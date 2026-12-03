import { Router } from 'express';
import { z } from 'zod';
import { ok, paginated, validate } from '@lifesure/common';
import { requireAuth, requireRole, ROLES } from '@lifesure/auth';

const page = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const mineQuery = z.object({ unread: z.enum(['true', 'false']).optional(), ...page });
const adminQuery = z.object({
  channel: z.enum(['EMAIL', 'SMS', 'IN_APP']).optional(),
  status: z.enum(['SENT', 'FAILED', 'SKIPPED']).optional(),
  eventType: z.string().max(60).optional(),
  userId: z.string().max(60).optional(),
  ...page,
});
const idParam = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id') });

/** /api/notifications */
export function notificationRoutes({ notificationService }) {
  const r = Router();
  r.use(requireAuth);

  r.get('/me', validate({ query: mineQuery }), async (req, res) => {
    const { unread, ...rest } = req.validated.query;
    const { data, meta } = await notificationService.listMine(req.user.id, { ...rest, unread: unread === 'true' });
    paginated(res, data, meta);
  });
  r.get('/me/unread-count', async (req, res) => ok(res, { count: await notificationService.unreadCount(req.user.id) }));
  r.patch('/me/read-all', async (req, res) => ok(res, await notificationService.markAllRead(req.user.id)));
  r.patch('/:id/read', validate({ params: idParam }), async (req, res) =>
    ok(res, await notificationService.markRead(req.validated.params.id, req.user.id)),
  );

  r.get('/', requireRole(ROLES.ADMIN), validate({ query: adminQuery }), async (req, res) => {
    const { data, meta } = await notificationService.listAll(req.validated.query);
    paginated(res, data, meta);
  });
  return r;
}
