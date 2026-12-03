import { PrismaClient } from '../generated/prisma/index.js';

export const createPrisma = () => new PrismaClient();
