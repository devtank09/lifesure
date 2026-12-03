import { PrismaClient } from '../generated/prisma/index.js';

export const createPrisma = () => new PrismaClient();

/** Next human-readable number from the counters table, e.g. APP-2026-000001 (atomic). */
export async function nextNumber(prisma, prefix, date = new Date()) {
  const year = date.getUTCFullYear();
  const id = `${prefix}-${year}`;
  const rows = await prisma.$queryRaw`
    INSERT INTO counters (id, seq) VALUES (${id}, 1)
    ON CONFLICT (id) DO UPDATE SET seq = counters.seq + 1
    RETURNING seq`;
  return `${prefix}-${year}-${String(rows[0].seq).padStart(6, '0')}`;
}

/** Idempotency store for @lifesure/messaging consumers (docs/EVENTS.md §3). */
export const prismaIdempotency = (prisma) => ({
  has: async (eventId) => Boolean(await prisma.processedEvent.findUnique({ where: { eventId } })),
  add: async (event) => {
    await prisma.processedEvent
      .create({ data: { eventId: event.eventId, eventType: event.eventType } })
      .catch((err) => {
        if (err.code !== 'P2002') throw err;
      });
  },
});
