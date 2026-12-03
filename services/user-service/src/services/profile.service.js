import { BusinessRuleError, NotFoundError } from '@lifesure/common';
import { cityTier } from '../lib/city-tier.js';
import { serializeFamilyMember, serializeUserDetail } from '../lib/serializers.js';

const MAX_FAMILY_MEMBERS = 10;
const asDate = (s) => (s ? new Date(`${s}T00:00:00Z`) : s);

export function createProfileService({ prisma }) {
  async function getMe(userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, familyMembers: { orderBy: { createdAt: 'asc' } } },
    });
    if (!user) throw new NotFoundError('User not found');
    return serializeUserDetail(user);
  }

  async function updateMe(userId, input) {
    const { phone, dateOfBirth, city, ...rest } = input;
    const profileData = {
      ...rest,
      ...(dateOfBirth !== undefined && { dateOfBirth: asDate(dateOfBirth) }),
      ...(city !== undefined && { city, cityTier: cityTier(city) }),
    };

    await prisma.$transaction(async (tx) => {
      if (phone !== undefined) await tx.user.update({ where: { id: userId }, data: { phone } });
      if (Object.keys(profileData).length) {
        await tx.customerProfile.update({ where: { userId }, data: profileData });
      }
    });
    return getMe(userId);
  }

  // ---------- family members (always scoped to the owner)
  async function listFamily(userId) {
    const members = await prisma.familyMember.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
    return members.map(serializeFamilyMember);
  }

  async function addFamilyMember(userId, input) {
    const count = await prisma.familyMember.count({ where: { userId } });
    if (count >= MAX_FAMILY_MEMBERS) {
      throw new BusinessRuleError('FAMILY_LIMIT', `You can add at most ${MAX_FAMILY_MEMBERS} family members`);
    }
    const member = await prisma.familyMember.create({
      data: { ...input, userId, dateOfBirth: asDate(input.dateOfBirth) },
    });
    return serializeFamilyMember(member);
  }

  async function updateFamilyMember(userId, id, input) {
    await findOwnMember(userId, id);
    const member = await prisma.familyMember.update({
      where: { id },
      data: { ...input, ...(input.dateOfBirth && { dateOfBirth: asDate(input.dateOfBirth) }) },
    });
    return serializeFamilyMember(member);
  }

  async function removeFamilyMember(userId, id) {
    await findOwnMember(userId, id);
    await prisma.familyMember.delete({ where: { id } });
  }

  async function findOwnMember(userId, id) {
    const member = await prisma.familyMember.findFirst({ where: { id, userId } });
    if (!member) throw new NotFoundError('Family member not found');
    return member;
  }

  /** Shape used by other services (GET /internal/users/:id). */
  async function getInternal(userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, familyMembers: true },
    });
    if (!user) throw new NotFoundError('User not found');
    const detail = serializeUserDetail(user);
    return {
      id: detail.id,
      email: detail.email,
      phone: detail.phone,
      name: `${detail.firstName} ${detail.lastName}`.trim(),
      role: detail.role,
      status: detail.status,
      kycStatus: detail.kycStatus,
      profile: detail.profile,
      familyMembers: detail.familyMembers,
    };
  }

  return { getMe, updateMe, listFamily, addFamilyMember, updateFamilyMember, removeFamilyMember, getInternal };
}
