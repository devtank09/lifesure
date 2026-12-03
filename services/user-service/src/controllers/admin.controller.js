import { created, ok, paginated } from '@lifesure/common';
import { sendFile } from '../lib/upload.js';

export function createAdminController({ adminService, kycService }) {
  return {
    listUsers: async (req, res) => {
      const { data, meta } = await adminService.listUsers(req.validated.query);
      paginated(res, data, meta);
    },
    getUser: async (req, res) => ok(res, await adminService.getUser(req.validated.params.id)),
    createStaff: async (req, res) => created(res, await adminService.createStaff(req.body)),
    setStatus: async (req, res) =>
      ok(res, await adminService.setStatus(req.user.id, req.validated.params.id, req.body.status)),
    decideKyc: async (req, res) =>
      ok(res, await adminService.decideKyc(req.validated.params.id, req.body, { correlationId: req.correlationId })),
    downloadKycDocument: async (req, res) => {
      const { id, docId } = req.validated.params;
      sendFile(res, await kycService.openDocument(id, docId));
    },
  };
}
