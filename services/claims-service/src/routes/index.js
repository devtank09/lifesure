import { Router } from 'express';
import { created, ok, paginated, validate } from '@lifesure/common';
import { requireAuth, requireRole, ROLES, STAFF_ROLES } from '@lifesure/auth';
import { requireFile, sendFile, singleFile } from '../lib/upload.js';
import * as s from '../validators.js';

/** /api/claims (docs/API_SPEC.md §5) */
export function claimRoutes({ claimsService }) {
  const r = Router();
  const ctx = (req) => ({ correlationId: req.correlationId });
  const staffOnly = requireRole(...STAFF_ROLES);

  r.use(requireAuth);

  // Static paths first: they would otherwise match /:id
  r.get('/types', validate({ query: s.typesQuery }), async (req, res) =>
    ok(res, await claimsService.claimTypes(req.validated.query.policyId, req.user, ctx(req))),
  );
  r.get('/me', requireRole(ROLES.CUSTOMER), validate({ query: s.myListQuery }), async (req, res) => {
    const { data, meta } = await claimsService.listMine(req.user, req.validated.query);
    paginated(res, data, meta);
  });
  r.get('/', staffOnly, validate({ query: s.listQuery }), async (req, res) => {
    const { data, meta } = await claimsService.listAll(req.user, req.validated.query);
    paginated(res, data, meta);
  });
  r.post('/', validate({ body: s.createClaimSchema }), async (req, res) =>
    created(res, await claimsService.create(req.user, req.body, ctx(req))),
  );

  r.get('/:id', validate({ params: s.idParam }), async (req, res) =>
    ok(res, await claimsService.get(req.validated.params.id, req.user)),
  );
  r.post(
    '/:id/documents',
    validate({ params: s.idParam }),
    singleFile,
    requireFile,
    validate({ body: s.documentSchema }),
    async (req, res) =>
      created(res, await claimsService.uploadDocument(req.validated.params.id, req.user, req.body.docType, req.file)),
  );
  r.get('/:id/documents/:docId/file', validate({ params: s.docParams }), async (req, res) => {
    const { id, docId } = req.validated.params;
    sendFile(res, await claimsService.openDocument(id, docId, req.user));
  });
  r.post('/:id/respond', validate({ params: s.idParam, body: s.noteSchema }), async (req, res) =>
    ok(res, await claimsService.respond(req.validated.params.id, req.user, req.body.note, ctx(req))),
  );
  r.post('/:id/withdraw', validate({ params: s.idParam }), async (req, res) =>
    ok(res, await claimsService.withdraw(req.validated.params.id, req.user, ctx(req))),
  );

  r.post('/:id/assign', staffOnly, validate({ params: s.idParam, body: s.assignSchema }), async (req, res) =>
    ok(res, await claimsService.assign(req.validated.params.id, req.user, req.body.officerId, ctx(req))),
  );
  r.post('/:id/status', staffOnly, validate({ params: s.idParam, body: s.statusSchema }), async (req, res) =>
    ok(res, await claimsService.changeStatus(req.validated.params.id, req.user, req.body, ctx(req))),
  );
  return r;
}
