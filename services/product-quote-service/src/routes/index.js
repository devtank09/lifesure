import { Router } from 'express';
import { created, ok, paginated, requireInternalKey, validate } from '@lifesure/common';
import { requireAuth, requireRole, ROLES } from '@lifesure/auth';
import * as s from '../validators/schemas.js';
import { serializeProduct } from '../services/product.service.js';
import { calculateQuote } from '../calculators/index.js';

const isAdmin = (req) => req.headers['x-user-role'] === ROLES.ADMIN;

/** /api/products: public reads, admin writes */
export function productRoutes({ productService }) {
  const r = Router();

  r.get('/', validate({ query: s.listProductsQuery }), async (req, res) => {
    const admin = isAdmin(req);
    const products = await productService.list({
      type: req.validated.query.type,
      includeInactive: admin && req.validated.query.includeInactive === 'true',
    });
    ok(res, products.map((p) => serializeProduct(p, { withRates: admin })));
  });

  r.get('/:code', validate({ params: s.codeParam }), async (req, res) => {
    const admin = isAdmin(req);
    const product = await productService.get(req.validated.params.code, { includeInactive: admin });
    ok(res, serializeProduct(product, { withRates: admin }));
  });

  const adminOnly = [requireAuth, requireRole(ROLES.ADMIN)];
  r.post('/', adminOnly, validate({ body: s.productSchema }), async (req, res) =>
    created(res, serializeProduct(await productService.create(req.body), { withRates: true })),
  );
  r.put('/:code', adminOnly, validate({ params: s.codeParam, body: s.updateProductSchema }), async (req, res) =>
    ok(res, serializeProduct(await productService.update(req.validated.params.code, req.body), { withRates: true })),
  );
  r.patch('/:code/status', adminOnly, validate({ params: s.codeParam, body: s.productStatusSchema }), async (req, res) =>
    ok(res, serializeProduct(await productService.setActive(req.validated.params.code, req.body.isActive), { withRates: true })),
  );
  return r;
}

/** /api/quotes */
export function quoteRoutes({ quoteService }) {
  const r = Router();

  // Public: price without saving (guests can try every product)
  r.post('/calculate', validate({ body: s.quoteRequestSchema }), async (req, res) =>
    ok(res, await quoteService.calculate(req.body)),
  );

  r.use(requireAuth);
  r.post('/', requireRole(ROLES.CUSTOMER), validate({ body: s.quoteRequestSchema }), async (req, res) =>
    created(res, await quoteService.create(req.user.id, req.body)),
  );
  r.get('/me', requireRole(ROLES.CUSTOMER), validate({ query: s.listQuotesQuery }), async (req, res) => {
    const { data, meta } = await quoteService.listMine(req.user.id, req.validated.query);
    paginated(res, data, meta);
  });
  r.get('/:id', validate({ params: s.objectIdParam }), async (req, res) =>
    ok(res, await quoteService.getForUser(req.validated.params.id, req.user)),
  );
  return r;
}

/** /internal: other services only */
export function internalRoutes({ quoteService, productService, config }) {
  const r = Router();
  r.use(requireInternalKey(config.INTERNAL_API_KEY));

  r.get('/quotes/:id', validate({ params: s.objectIdParam }), async (req, res) =>
    ok(res, await quoteService.getInternal(req.validated.params.id)),
  );

  // Used by the Policy Service to re-price renewals with the current rates
  r.post('/premium/calculate', validate({ body: s.quoteRequestSchema }), async (req, res) => {
    const product = await productService.get(req.body.productCode, { includeInactive: true });
    ok(res, calculateQuote({ product, ...req.body }));
  });
  return r;
}
