import { created, ok } from '@lifesure/common';
import { sendFile } from '../lib/upload.js';

export function createMeController({ profileService, kycService }) {
  return {
    getMe: async (req, res) => ok(res, await profileService.getMe(req.user.id)),
    updateMe: async (req, res) => ok(res, await profileService.updateMe(req.user.id, req.body)),

    listFamily: async (req, res) => ok(res, await profileService.listFamily(req.user.id)),
    addFamilyMember: async (req, res) => created(res, await profileService.addFamilyMember(req.user.id, req.body)),
    updateFamilyMember: async (req, res) =>
      ok(res, await profileService.updateFamilyMember(req.user.id, req.validated.params.id, req.body)),
    removeFamilyMember: async (req, res) => {
      await profileService.removeFamilyMember(req.user.id, req.validated.params.id);
      res.status(204).end();
    },

    getKyc: async (req, res) => ok(res, await kycService.getKyc(req.user.id)),
    uploadKycDocument: async (req, res) =>
      created(
        res,
        await kycService.uploadDocument(req.user.id, req.body.docType, req.file, { correlationId: req.correlationId }),
      ),
    downloadKycDocument: async (req, res) =>
      sendFile(res, await kycService.openDocument(req.user.id, req.validated.params.docId)),
  };
}
