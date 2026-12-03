/**
 * Publishes after the DB work is committed. A failed publish is logged but does not fail the request
 * (ADR-013: no outbox yet).
 */
export function createEventPublisher(broker, logger) {
  return {
    async publish(eventType, data, opts) {
      try {
        return await broker.publish(eventType, data, opts);
      } catch (err) {
        logger.error({ err, eventType }, 'failed to publish event');
        return null;
      }
    },
  };
}

/** Idempotency store for @lifesure/messaging backed by the processed_events table. */
export const prismaIdempotency = (prisma) => ({
  has: async (eventId) => Boolean(await prisma.processedEvent.findUnique({ where: { eventId } })),
  add: async (event) => {
    await prisma.processedEvent.upsert({
      where: { eventId: event.eventId },
      create: { eventId: event.eventId, eventType: event.eventType },
      update: {},
    });
  },
});
