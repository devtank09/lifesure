import bcrypt from 'bcryptjs';
import { BusinessRuleError, ConflictError, NotFoundError } from '@lifesure/common';
import { serializeUser, serializeUserDetail } from '../lib/serializers.js';
import { BCRYPT_COST } from './auth.service.js';

export function createAdminService({ prisma, kycService }) {
  async function listUsers({ role, status, kycStatus, q, page, limit }) {
    const where = {
      ...(role && { role }),
      ...(status && { status }),
      ...(kycStatus && { profile: { kycStatus } }),
      ...(q && {
        OR: [
          { email: { contains: q, mode: 'insensitive' } },
          { profile: { firstName: { contains: q, mode: 'insensitive' } } },
          { profile: { lastName: { contains: q, mode: 'insensitive' } } },
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        include: { profile: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);
    return { data: rows.map(serializeUser), meta: { page, limit, total } };
  }

  async function getUser(id) {
    const user = await prisma.user.findUnique({
      where: { id },
      include: { profile: true, familyMembers: true, kycDocuments: { orderBy: { createdAt: 'desc' } } },
    });
    if (!user) throw new NotFoundError('User not found');
    return serializeUserDetail(user);
  }

  async function createStaff({ email, password, role, firstName, lastName, phone }) {
    if (await prisma.user.findUnique({ where: { email } })) {
      throw new ConflictError('An account with this email already exists');
    }
    const user = await prisma.user.create({
      data: {
        email,
        phone,
        role,
        passwordHash: await bcrypt.hash(password, BCRYPT_COST),
        profile: { create: { firstName, lastName } },
      },
      include: { profile: true },
    });
    return serializeUser(user);
  }

  async function setStatus(adminId, id, status) {
    if (adminId === id) throw new BusinessRuleError('SELF_STATUS_CHANGE', 'You cannot change your own status');
    await ensureExists(id);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status } });
      // Suspended users lose every session immediately
      if (status === 'SUSPENDED') {
        await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
    });
    return getUser(id);
  }

  async function decideKyc(id, { kycStatus, reason }, ctx) {
    await ensureExists(id);
    await kycService.setStatus(id, kycStatus, reason, ctx);
    return getUser(id);
  }

  async function ensureExists(id) {
    if (!(await prisma.user.findUnique({ where: { id }, select: { id: true } }))) {
      throw new NotFoundError('User not found');
    }
  }

  return { listUsers, getUser, createStaff, setStatus, decideKyc };
}
