import { Router } from 'express';
import { ForbiddenError, created, ok, paginated, requireInternalKey, validate } from '@lifesure/common';
import { STAFF_ROLES, ROLES, requireAuth, requireRole } from '@lifesure/auth';
import * as s from '../validators/schemas.js';

const ctx = (req) => ({ correlationId: req.correlationId });

/** /api/applications */
export function applicationRoutes({ applicationService: svc }) {
  const r = Router();
  r.use(requireAuth);
  const customer = requireRole(ROLES.CUSTOMER);

  r.post('/', customer, validate({ body: s.createApplicationSchema }), async (req, res) =>
    created(res, await svc.create(req.user, req.body, ctx(req))),
  );
  r.get('/me', customer, validate({ query: s.listApplicationsQuery }), async (req, res) => {
    const { data, meta } = await svc.listMine(req.user.id, req.validated.query);
    paginated(res, data, meta);
  });
  r.get('/', requireRole(ROLES.ADMIN), validate({ query: s.listApplicationsQuery }), async (req, res) => {
    const { data, meta } = await svc.listAll(req.validated.query);
    paginated(res, data, meta);
  });
  r.get('/:id', validate({ params: s.uuidParam }), async (req, res) => ok(res, await svc.get(req.validated.params.id, req.user)));
  r.patch('/:id', customer, validate({ params: s.uuidParam, body: s.updateApplicationSchema }), async (req, res) =>
    ok(res, await svc.update(req.user, req.validated.params.id, req.body)),
  );
  r.post('/:id/submit', customer, validate({ params: s.uuidParam }), async (req, res) =>
    ok(res, await svc.submit(req.user, req.validated.params.id, ctx(req))),
  );
  r.post('/:id/cancel', customer, validate({ params: s.uuidParam }), async (req, res) =>
    ok(res, await svc.cancel(req.user, req.validated.params.id)),
  );
  r.post('/:id/decision', requireRole(ROLES.ADMIN), validate({ params: s.uuidParam, body: s.decisionSchema }), async (req, res) =>
    ok(res, await svc.decide(req.user, req.validated.params.id, req.body, ctx(req))),
  );
  return r;
}

/** /api/policies */
export function policyRoutes({ policyService: svc }) {
  const r = Router();
  r.use(requireAuth);
  const customer = requireRole(ROLES.CUSTOMER);

  r.get('/me', customer, validate({ query: s.listPoliciesQuery }), async (req, res) => {
    const { data, meta } = await svc.listMine(req.user.id, req.validated.query);
    paginated(res, data, meta);
  });
  r.get('/', requireRole(...STAFF_ROLES), validate({ query: s.listPoliciesQuery }), async (req, res) => {
    const { data, meta } = await svc.listAll(req.validated.query);
    paginated(res, data, meta);
  });
  r.get('/:id', validate({ params: s.uuidParam }), async (req, res) => ok(res, await svc.get(req.validated.params.id, req.user)));
  r.get('/:id/document', validate({ params: s.uuidParam }), async (req, res) => {
    const { stream, contentType, contentLength, fileName } = await svc.openDocument(req.user, req.validated.params.id);
    res.setHeader('Content-Type', contentType || 'application/pdf');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
  r.get('/:id/renewal-quote', validate({ params: s.uuidParam }), async (req, res) =>
    ok(res, await svc.renewalQuote(req.validated.params.id, req.user, ctx(req))),
  );
  r.post('/:id/cancel', customer, validate({ params: s.uuidParam, body: s.cancelSchema }), async (req, res) =>
    ok(res, await svc.cancel(req.user, req.validated.params.id, req.body, ctx(req))),
  );
  r.put('/:id/nominees', customer, validate({ params: s.uuidParam, body: s.nomineesSchema }), async (req, res) =>
    ok(res, await svc.replaceNominees(req.user, req.validated.params.id, req.body)),
  );
  return r;
}

/** /internal: other services only */
export function internalRoutes({ policyService, jobs, config }) {
  const r = Router();
  r.use(requireInternalKey(config.INTERNAL_API_KEY));
  r.get('/policies/:id', validate({ params: s.uuidParam }), async (req, res) =>
    ok(res, await policyService.getInternal(req.validated.params.id)),
  );
  r.get('/payables', validate({ query: s.payablesQuery }), async (req, res) =>
    ok(res, await policyService.payable(req.validated.query, ctx(req))),
  );
  r.post('/jobs/:jobName/run', validate({ params: s.jobParam }), async (req, res) => {
    if (!config.ALLOW_JOB_TRIGGER) throw new ForbiddenError('Job triggering is disabled');
    const count = await jobs.jobs[req.validated.params.jobName]();
    ok(res, { job: req.validated.params.jobName, count });
  });
  return r;
}

