import { Router } from 'express';
import { created, ok, paginated, validate, ValidationError } from '@lifesure/common';
import { requireAuth, requireRole, ROLES } from '@lifesure/auth';
import * as s from '../validators/schemas.js';

/** /api/payments */
export function paymentRoutes({ paymentService }) {
  const r = Router();
  r.use(requireAuth);

  r.post('/', requireRole(ROLES.CUSTOMER), validate({ body: s.createPaymentSchema }), async (req, res) => {
    const key = s.idempotencyKeySchema.safeParse(req.headers['idempotency-key']);
    if (!key.success) {
      throw new ValidationError('Request validation failed', [
        { path: 'headers.idempotency-key', message: key.error.issues[0].message },
      ]);
    }
    const { payment, created: isNew } = await paymentService.create(req.user, req.body, key.data, {
      correlationId: req.correlationId,
    });
    const body = { payment, checkoutPath: `/app/checkout/${payment.id}` };
    return isNew ? created(res, body) : ok(res, body);
  });

  r.get('/me', requireRole(ROLES.CUSTOMER), validate({ query: s.listQuery }), async (req, res) => {
    const { data, meta } = await paymentService.listMine(req.user.id, req.validated.query);
    paginated(res, data, meta);
  });

  r.get('/', requireRole(ROLES.ADMIN), validate({ query: s.listQuery }), async (req, res) => {
    const { data, meta } = await paymentService.listAll(req.validated.query);
    paginated(res, data, meta);
  });

  r.get('/:id', validate({ params: s.idParam }), async (req, res) =>
    ok(res, await paymentService.get(req.validated.params.id, req.user)),
  );

  r.post('/:id/confirm', validate({ params: s.idParam, body: s.confirmSchema }), async (req, res) =>
    ok(res, await paymentService.confirm(req.validated.params.id, req.user, req.body, { correlationId: req.correlationId })),
  );

  r.get('/:id/receipt', validate({ params: s.idParam }), async (req, res) => {
    const { fileName, stream, contentType, contentLength } = await paymentService.openReceipt(
      req.validated.params.id,
      req.user,
    );
    res.setHeader('Content-Type', contentType || 'application/pdf');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });

  r.post('/:id/refund', requireRole(ROLES.ADMIN), validate({ params: s.idParam, body: s.refundSchema }), async (req, res) =>
    ok(
      res,
      await paymentService.refund(req.validated.params.id, {
        ...req.body,
        initiatedBy: req.user.id,
        correlationId: req.correlationId,
      }),
    ),
  );

  return r;
}
