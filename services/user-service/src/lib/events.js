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
