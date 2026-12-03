import { randomUUID } from 'node:crypto';
import { BusinessRuleError, ForbiddenError, NotFoundError } from '@lifesure/common';
import { isStaff } from '@lifesure/auth';
import { buildBlobPath, sanitizeFileName } from '@lifesure/storage';
import {
  FINAL_STATUSES,
  allowedClaimTypes,
  claimDefinition,
  maskAccountNumber,
  missingDocuments,
  newClaimReasons,
  requiredDocuments,
  statusChangeProblem,
} from '../rules.js';

export const CLAIM_CONTAINER = 'claim-documents';

const toDate = (d) => (d ? d.toISOString().slice(0, 10) : null);
const toNumber = (d) => (d === null || d === undefined ? null : Number(d));

export function serializeClaim(c, { detail = false } = {}) {
  const payee = c.payeeDetails || {};
  const base = {
    id: c.id,
    claimNumber: c.claimNumber,
    policyId: c.policyId,
    policyNumber: c.policyNumber,
    productName: c.productName,
    userId: c.userId,
    userName: c.userName,
    filedBy: c.filedBy,
    onBehalfOfNominee: c.onBehalfOfNominee,
    insuranceType: c.insuranceType,
    claimType: c.claimType,
    incidentDate: toDate(c.incidentDate),
    description: c.description,
    claimedAmount: toNumber(c.claimedAmount),
    approvedAmount: toNumber(c.approvedAmount),
    status: c.status,
    assignedTo: c.assignedTo,
    typeDetails: c.typeDetails,
    payeeDetails: { ...payee, accountNumber: maskAccountNumber(payee.accountNumber) },
    settlementReference: c.settlementReference,
    rejectionReason: c.rejectionReason,
    settledAt: c.settledAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
  if (!detail) return base;
  const documents = c.documents || [];
  return {
    ...base,
    documents: documents.map((d) => ({
      id: d.id,
      docType: d.docType,
      fileName: d.fileName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      uploadedAt: d.createdAt,
    })),
    history: (c.history || []).map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      note: h.note,
      changedBy: h.changedBy,
      createdAt: h.createdAt,
    })),
    requiredDocuments: requiredDocuments(c),
    missingDocuments: missingDocuments(c, documents),
  };
}

const recipientOf = (c) => ({ userId: c.userId, email: c.userEmail, name: c.userName });
const DETAIL_INCLUDE = {
  documents: { orderBy: { createdAt: 'asc' } },
  history: { orderBy: { createdAt: 'asc' } },
};

export function createClaimsService({ prisma, storage, events, policyApi }) {
  async function fetchPolicy(policyId, correlationId) {
    try {
      return await policyApi.get(`/internal/policies/${policyId}`, { correlationId });
    } catch (err) {
      if (err instanceof NotFoundError) throw new NotFoundError('Policy not found');
      throw err;
    }
  }

  /** Customers only see their own policy; staff see any. */
  async function policyForUser(policyId, user, correlationId) {
    const policy = await fetchPolicy(policyId, correlationId);
    if (!isStaff(user) && policy.userId !== user.id) throw new NotFoundError('Policy not found');
    return policy;
  }

  async function nextClaimNumber(tx, date = new Date()) {
    const year = date.getUTCFullYear();
    const counter = await tx.counter.upsert({
      where: { id: `claim-${year}` },
      create: { id: `claim-${year}`, seq: 1 },
      update: { seq: { increment: 1 } },
    });
    return `CLM-${year}-${String(counter.seq).padStart(6, '0')}`;
  }

  /** Owner (customer) or staff; others get 404. */
  async function findForUser(id, user, include) {
    const claim = await prisma.claim.findUnique({ where: { id }, include });
    if (!claim || (!isStaff(user) && claim.userId !== user.id)) throw new NotFoundError('Claim not found');
    return claim;
  }

  async function claimTypes(policyId, user, { correlationId } = {}) {
    const policy = await policyForUser(policyId, user, correlationId);
    return allowedClaimTypes(policy).filter((t) => isStaff(user) || !t.staffOnly);
  }

  async function create(user, body, { correlationId } = {}) {
    const policy = await policyForUser(body.policyId, user, correlationId);
    const reasons = newClaimReasons({
      policy,
      claimType: body.claimType,
      incidentDate: body.incidentDate,
      claimedAmount: body.claimedAmount,
      typeDetails: body.typeDetails,
      actor: { isStaff: isStaff(user), onBehalfOfNominee: body.onBehalfOfNominee },
    });
    if (reasons.length) throw new BusinessRuleError('CLAIM_NOT_ALLOWED', 'This claim cannot be filed', reasons);

    const claim = await prisma.$transaction(async (tx) => {
      const created = await tx.claim.create({
        data: {
          claimNumber: await nextClaimNumber(tx),
          policyId: policy.id,
          policyNumber: policy.policyNumber,
          productName: policy.productName,
          userId: policy.userId,
          userEmail: policy.userEmail,
          userName: policy.userName,
          filedBy: user.id,
          onBehalfOfNominee: isStaff(user) && body.onBehalfOfNominee,
          insuranceType: policy.insuranceType,
          claimType: body.claimType,
          incidentDate: new Date(`${body.incidentDate}T00:00:00Z`),
          description: body.description,
          claimedAmount: body.claimedAmount,
          typeDetails: body.typeDetails,
          payeeDetails: body.payeeDetails,
        },
      });
      await tx.claimStatusHistory.create({
        data: {
          claimId: created.id,
          toStatus: 'SUBMITTED',
          note: isStaff(user) ? 'Filed by staff on behalf of the nominee' : 'Filed by the policyholder',
          changedBy: user.id,
        },
      });
      return tx.claim.findUnique({ where: { id: created.id }, include: DETAIL_INCLUDE });
    });

    await events.publish(
      'claim.filed',
      {
        claimId: claim.id,
        claimNumber: claim.claimNumber,
        policyId: claim.policyId,
        policyNumber: claim.policyNumber,
        claimType: claim.claimType,
        claimedAmount: Number(claim.claimedAmount),
      },
      { recipient: recipientOf(claim), correlationId },
    );
    return serializeClaim(claim, { detail: true });
  }

  async function list(filter, { page, limit }) {
    const [rows, total] = await Promise.all([
      prisma.claim.findMany({ where: filter, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.claim.count({ where: filter }),
    ]);
    return { data: rows.map((c) => serializeClaim(c)), meta: { page, limit, total } };
  }

  const listMine = (user, { status, page, limit }) => list({ userId: user.id, ...(status && { status }) }, { page, limit });

  function listAll(user, { status, assignedTo, insuranceType, page, limit }) {
    const assigned =
      assignedTo === 'me' ? user.id : assignedTo === 'unassigned' ? null : assignedTo;
    return list(
      {
        ...(status && { status }),
        ...(insuranceType && { insuranceType }),
        ...(assignedTo !== undefined && { assignedTo: assigned }),
      },
      { page, limit },
    );
  }

  async function get(id, user) {
    return serializeClaim(await findForUser(id, user, DETAIL_INCLUDE), { detail: true });
  }

  async function uploadDocument(id, user, docType, file) {
    const claim = await findForUser(id, user);
    if (FINAL_STATUSES.includes(claim.status)) {
      throw new BusinessRuleError('CLAIM_CLOSED', `Documents cannot be added to a ${claim.status.toLowerCase()} claim`);
    }
    const fileName = sanitizeFileName(file.originalname);
    const blobPath = buildBlobPath(claim.userId, claim.id, fileName);
    await storage.upload({ container: CLAIM_CONTAINER, path: blobPath, buffer: file.buffer, contentType: file.mimetype });
    await prisma.claimDocument.create({
      data: { claimId: claim.id, docType, fileName, mimeType: file.mimetype, sizeBytes: file.size, blobPath, uploadedBy: user.id },
    });
    return get(id, user);
  }

  async function openDocument(id, docId, user) {
    const claim = await findForUser(id, user);
    const doc = await prisma.claimDocument.findFirst({ where: { id: docId, claimId: claim.id } });
    if (!doc) throw new NotFoundError('Document not found');
    return { doc, ...(await storage.download(CLAIM_CONTAINER, doc.blobPath)) };
  }

  /** Applies a validated status change, writes history and publishes the event. */
  async function applyStatus(claim, user, change, extra = {}, { correlationId } = {}) {
    const docs = await prisma.claimDocument.findMany({ where: { claimId: claim.id } });
    const problem = statusChangeProblem(claim, docs, change);
    if (problem) throw new BusinessRuleError(problem.reason, problem.message);

    const { toStatus } = change;
    const settled = toStatus === 'SETTLED';
    const data = {
      status: toStatus,
      ...extra,
      ...(toStatus === 'APPROVED' && { approvedAmount: change.approvedAmount }),
      ...(toStatus === 'REJECTED' && { rejectionReason: change.rejectionReason }),
      ...(settled && { settlementReference: `SETTLE-${randomUUID()}`, settledAt: new Date() }),
    };
    const note = change.note || (toStatus === 'REJECTED' ? change.rejectionReason : null);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.claim.update({ where: { id: claim.id }, data });
      await tx.claimStatusHistory.create({
        data: { claimId: claim.id, fromStatus: claim.status, toStatus, note, changedBy: user.id },
      });
      return tx.claim.findUnique({ where: { id: claim.id }, include: DETAIL_INCLUDE });
    });

    const approvedAmount = toNumber(updated.approvedAmount);
    if (settled) {
      await events.publish(
        'claim.settled',
        {
          claimId: updated.id,
          claimNumber: updated.claimNumber,
          policyId: updated.policyId,
          claimType: updated.claimType,
          approvedAmount,
          settlementReference: updated.settlementReference,
          terminatesPolicy: !!claimDefinition(updated.insuranceType, updated.claimType)?.terminates,
        },
        { recipient: recipientOf(updated), correlationId },
      );
    } else {
      await events.publish(
        'claim.status_changed',
        {
          claimId: updated.id,
          claimNumber: updated.claimNumber,
          fromStatus: claim.status,
          toStatus,
          note,
          approvedAmount,
        },
        { recipient: recipientOf(updated), correlationId },
      );
    }
    return serializeClaim(updated, { detail: true });
  }

  /** Customer answers an info request: INFO_REQUESTED -> UNDER_REVIEW. */
  async function respond(id, user, note, ctx) {
    const claim = await findForUser(id, user);
    if (claim.status !== 'INFO_REQUESTED') {
      throw new BusinessRuleError('INVALID_TRANSITION', 'This claim is not waiting for information');
    }
    return applyStatus(claim, user, { toStatus: 'UNDER_REVIEW', note }, {}, ctx);
  }

  async function withdraw(id, user, ctx) {
    const claim = await findForUser(id, user);
    if (isStaff(user) && claim.userId !== user.id) throw new ForbiddenError('Only the policyholder can withdraw a claim');
    return applyStatus(claim, user, { toStatus: 'WITHDRAWN', note: 'Withdrawn by the policyholder' }, {}, ctx);
  }

  /** Officers may only assign claims to themselves; admins to anyone. SUBMITTED claims move to UNDER_REVIEW. */
  async function assign(id, user, officerId, ctx) {
    if (user.role === 'CLAIMS_OFFICER' && officerId !== user.id) {
      throw new ForbiddenError('Claims officers can only assign claims to themselves');
    }
    const claim = await findForUser(id, user);
    if (FINAL_STATUSES.includes(claim.status)) {
      throw new BusinessRuleError('CLAIM_CLOSED', `A ${claim.status.toLowerCase()} claim cannot be assigned`);
    }
    if (claim.status === 'SUBMITTED') {
      return applyStatus(claim, user, { toStatus: 'UNDER_REVIEW', note: 'Assigned for review' }, { assignedTo: officerId }, ctx);
    }
    const updated = await prisma.claim.update({ where: { id }, data: { assignedTo: officerId }, include: DETAIL_INCLUDE });
    return serializeClaim(updated, { detail: true });
  }

  async function changeStatus(id, user, change, ctx) {
    const claim = await findForUser(id, user);
    // Picking up an unassigned claim assigns it to the reviewer
    const extra = change.toStatus === 'UNDER_REVIEW' && !claim.assignedTo ? { assignedTo: user.id } : {};
    return applyStatus(claim, user, change, extra, ctx);
  }

  return {
    claimTypes,
    create,
    listMine,
    listAll,
    get,
    uploadDocument,
    openDocument,
    respond,
    withdraw,
    assign,
    changeStatus,
  };
}
