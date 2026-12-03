import { ProcessedEvent } from '../models/index.js';
import { SUBSCRIBED_EVENTS } from '../templates/index.js';

/** Idempotency store for @lifesure/messaging (docs/EVENTS.md §3). */
export const mongoIdempotency = {
  has: async (eventId) => Boolean(await ProcessedEvent.exists({ _id: eventId })),
  add: async (event) => {
    try {
      await ProcessedEvent.create({ _id: event.eventId, eventType: event.eventType });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  },
};

export async function registerConsumers({ broker, notificationService }) {
  await broker.subscribe(SUBSCRIBED_EVENTS, (event) => notificationService.handleEvent(event), {
    idempotency: mongoIdempotency,
  });
}
