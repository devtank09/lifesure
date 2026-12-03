import { Router } from 'express';
import { validate, requireInternalKey, ok } from '@lifesure/common';
import { requireAuth, requireRole, ROLES } from '@lifesure/auth';
import { singleFile, requireFile } from '../lib/upload.js';
import * as s from '../validators/users.schemas.js';

/** POST /api/auth/* (public; the gateway applies rate limiting) */
export function authRoutes(c) {
  const r = Router();
  r.post('/register', validate({ body: s.registerSchema }), c.register);
  r.post('/login', validate({ body: s.loginSchema }), c.login);
  r.post('/refresh', c.refresh);
  r.post('/logout', c.logout);
  return r;
}

/** /api/users/me/* (any logged-in user) */
export function meRoutes(c) {
  const r = Router();
  r.use(requireAuth);
  r.get('/', c.getMe);
  r.patch('/', validate({ body: s.updateProfileSchema }), c.updateMe);

  r.get('/family-members', c.listFamily);
  r.post('/family-members', validate({ body: s.familyMemberSchema }), c.addFamilyMember);
  r.patch(
    '/family-members/:id',
    validate({ params: s.uuidParam, body: s.updateFamilyMemberSchema }),
    c.updateFamilyMember,
  );
  r.delete('/family-members/:id', validate({ params: s.uuidParam }), c.removeFamilyMember);

  r.get('/kyc', c.getKyc);
  // multer must run before validation: it parses the multipart body into req.body / req.file
  r.post('/kyc/documents', singleFile, requireFile, validate({ body: s.kycUploadSchema }), c.uploadKycDocument);
  r.get('/kyc/documents/:docId/file', validate({ params: s.docParam }), c.downloadKycDocument);
  return r;
}

/** /api/users/* (admin only) */
export function adminRoutes(c) {
  const r = Router();
  r.use(requireAuth, requireRole(ROLES.ADMIN));
  r.get('/', validate({ query: s.listUsersQuery }), c.listUsers);
  r.post('/', validate({ body: s.createStaffSchema }), c.createStaff);
  r.get('/:id', validate({ params: s.uuidParam }), c.getUser);
  r.patch('/:id/status', validate({ params: s.uuidParam, body: s.userStatusSchema }), c.setStatus);
  r.patch('/:id/kyc', validate({ params: s.uuidParam, body: s.kycDecisionSchema }), c.decideKyc);
  r.get('/:id/kyc/documents/:docId/file', validate({ params: s.userDocParams }), c.downloadKycDocument);
  return r;
}

/** /internal/* (other services only) */
export function internalRoutes({ profileService, config }) {
  const r = Router();
  r.use(requireInternalKey(config.INTERNAL_API_KEY));
  r.get('/users/:id', validate({ params: s.uuidParam }), async (req, res) =>
    ok(res, await profileService.getInternal(req.validated.params.id)),
  );
  return r;
}
