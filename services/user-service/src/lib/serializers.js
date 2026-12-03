// DB rows -> API JSON (camelCase, dates as YYYY-MM-DD, decimals as numbers).

const toDate = (d) => (d ? d.toISOString().slice(0, 10) : null);
const toNumber = (d) => (d === null || d === undefined ? null : Number(d));

export const fullName = (profile) => (profile ? `${profile.firstName} ${profile.lastName}`.trim() : '');

/** Short form used in auth responses and lists. */
export function serializeUser(user) {
  const p = user.profile;
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    firstName: p?.firstName ?? '',
    lastName: p?.lastName ?? '',
    kycStatus: p?.kycStatus ?? 'NOT_STARTED',
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

export function serializeProfile(p) {
  if (!p) return null;
  return {
    firstName: p.firstName,
    lastName: p.lastName,
    dateOfBirth: toDate(p.dateOfBirth),
    gender: p.gender,
    addressLine1: p.addressLine1,
    addressLine2: p.addressLine2,
    city: p.city,
    state: p.state,
    pincode: p.pincode,
    cityTier: p.cityTier,
    occupation: p.occupation,
    occupationClass: p.occupationClass,
    annualIncome: toNumber(p.annualIncome),
    kycStatus: p.kycStatus,
    kycRejectionReason: p.kycRejectionReason,
  };
}

export function serializeFamilyMember(m) {
  return {
    id: m.id,
    fullName: m.fullName,
    relationship: m.relationship,
    dateOfBirth: toDate(m.dateOfBirth),
    gender: m.gender,
  };
}

export function serializeKycDocument(d) {
  return {
    id: d.id,
    docType: d.docType,
    fileName: d.fileName,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    uploadedAt: d.createdAt,
  };
}

/** Full user incl. profile, used by GET /me and admin detail. */
export function serializeUserDetail(user) {
  return {
    ...serializeUser(user),
    profile: serializeProfile(user.profile),
    ...(user.familyMembers && { familyMembers: user.familyMembers.map(serializeFamilyMember) }),
    ...(user.kycDocuments && { kycDocuments: user.kycDocuments.map(serializeKycDocument) }),
  };
}
