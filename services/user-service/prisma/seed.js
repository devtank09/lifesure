// Idempotent demo data: npm run db:seed (docs/LOCAL_SETUP.md "Seed data")
// On a public server, override the demo passwords: SEED_ADMIN_PASSWORD, SEED_OFFICER_PASSWORD, SEED_CUSTOMER_PASSWORD
import { loadEnv } from '@lifesure/common';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '../src/generated/prisma/index.js';

loadEnv('user-service'); // root .env (ADR-023)
const prisma = new PrismaClient();

const users = [
  { email: 'admin@lifesure.local', password: process.env.SEED_ADMIN_PASSWORD || 'Admin@12345', role: 'ADMIN', firstName: 'Priya', lastName: 'Admin' },
  { email: 'officer@lifesure.local', password: process.env.SEED_OFFICER_PASSWORD || 'Officer@12345', role: 'CLAIMS_OFFICER', firstName: 'Rahul', lastName: 'Officer' },
  {
    email: 'customer@lifesure.local',
    password: process.env.SEED_CUSTOMER_PASSWORD || 'Customer@12345',
    role: 'CUSTOMER',
    firstName: 'Asha',
    lastName: 'Rao',
    phone: '9876543210',
    profile: {
      dateOfBirth: new Date('1992-05-14'),
      gender: 'FEMALE',
      addressLine1: '12 MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      cityTier: 1,
      occupation: 'Software Engineer',
      occupationClass: 1,
      annualIncome: 1200000,
      kycStatus: 'VERIFIED',
      kycUpdatedAt: new Date(),
    },
    family: [
      { fullName: 'Vikram Rao', relationship: 'SPOUSE', dateOfBirth: new Date('1990-02-20'), gender: 'MALE' },
      { fullName: 'Aarav Rao', relationship: 'SON', dateOfBirth: new Date('2019-08-03'), gender: 'MALE' },
    ],
  },
];

for (const u of users) {
  const passwordHash = await bcrypt.hash(u.password, 12);
  const profile = { firstName: u.firstName, lastName: u.lastName, ...u.profile };
  const user = await prisma.user.upsert({
    where: { email: u.email },
    update: { role: u.role, passwordHash, status: 'ACTIVE', phone: u.phone },
    create: { email: u.email, role: u.role, passwordHash, phone: u.phone, profile: { create: profile } },
  });
  await prisma.customerProfile.upsert({ where: { userId: user.id }, update: profile, create: { userId: user.id, ...profile } });

  if (u.family && (await prisma.familyMember.count({ where: { userId: user.id } })) === 0) {
    await prisma.familyMember.createMany({ data: u.family.map((m) => ({ ...m, userId: user.id })) });
  }
  console.log(`seeded ${u.role.padEnd(14)} ${u.email}`);
}

await prisma.$disconnect();
