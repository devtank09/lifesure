import { NotFoundError } from '@lifesure/common';
import { buildBlobPath, sanitizeFileName } from '@lifesure/storage';
import { nextKycStatus } from '../lib/kyc.js';
import { serializeKycDocument } from '../lib/serializers.js';
import { recipientOf } from './auth.service.js';

export const KYC_CONTAINER = 'kyc-documents';

export function createKycService({ prisma, storage, events }) {
  async function getKyc(userId) {
    const [profile, documents] = await Promise.all([
      prisma.customerProfile.findUnique({ where: { userId } }),
      prisma.kycDocument.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    ]);
    if (!profile) throw new NotFoundError('Profile not found');
    return {
      kycStatus: profile.kycStatus,
      rejectionReason: profile.kycRejectionReason,
      updatedAt: profile.kycUpdatedAt,
      documents: documents.map(serializeKycDocument),
    };
  }

  /** Stores the file, then re-evaluates the (mock) KYC status. */
  async function uploadDocument(userId, docType, file, { correlationId } = {}) {
    const fileName = sanitizeFileName(file.originalname);
    const blobPath = buildBlobPath(userId, 'kyc', fileName);
    await storage.upload({ container: KYC_CONTAINER, path: blobPath, buffer: file.buffer, contentType: file.mimetype });

    const document = await prisma.kycDocument.create({
      data: { userId, docType, fileName, mimeType: file.mimetype, sizeBytes: file.size, blobPath },
    });

    const profile = await prisma.customerProfile.findUnique({ where: { userId } });
    const documents = await prisma.kycDocument.findMany({ where: { userId } });
    const newStatus = nextKycStatus(profile.kycStatus, documents, profile.kycUpdatedAt);
    if (newStatus !== profile.kycStatus) {
      await setStatus(userId, newStatus, null, { correlationId });
    }
    return { document: serializeKycDocument(document), kycStatus: newStatus };
  }

  /** Returns the document row and a readable stream. Ownership is checked by the caller's query. */
  async function openDocument(userId, docId) {
    const doc = await prisma.kycDocument.findFirst({ where: { id: docId, userId } });
    if (!doc) throw new NotFoundError('Document not found');
    const file = await storage.download(KYC_CONTAINER, doc.blobPath);
    return { doc, ...file };
  }

  /** Admin decision (or automatic verification). Publishes user.kyc_status_changed. */
  async function setStatus(userId, kycStatus, reason, { correlationId } = {}) {
    const profile = await prisma.customerProfile.update({
      where: { userId },
      data: { kycStatus, kycRejectionReason: kycStatus === 'REJECTED' ? reason : null, kycUpdatedAt: new Date() },
      include: { user: true },
    });
    await events.publish(
      'user.kyc_status_changed',
      { userId, kycStatus, reason: reason ?? null },
      { recipient: recipientOf({ ...profile.user, profile }), correlationId },
    );
    return profile;
  }

  return { getKyc, uploadDocument, openDocument, setStatus };
}
