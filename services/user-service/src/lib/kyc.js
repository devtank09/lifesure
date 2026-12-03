// Mock KYC (ADR-012): VERIFIED as soon as an ID proof and an address proof exist.
// After an admin rejection, both documents must be uploaded again.

export const REQUIRED_KYC_DOCS = ['ID_PROOF', 'ADDRESS_PROOF'];

export function nextKycStatus(currentStatus, documents, statusChangedAt) {
  if (currentStatus === 'VERIFIED') return 'VERIFIED';
  const relevant =
    currentStatus === 'REJECTED' && statusChangedAt
      ? documents.filter((d) => new Date(d.createdAt) > new Date(statusChangedAt))
      : documents;
  const types = new Set(relevant.map((d) => d.docType));
  return REQUIRED_KYC_DOCS.every((t) => types.has(t)) ? 'VERIFIED' : currentStatus;
}
