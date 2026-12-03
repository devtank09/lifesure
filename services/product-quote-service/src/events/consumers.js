import { ProcessedEvent } from '../models/index.js';

/** Idempotency store for @lifesure/messaging (docs/EVENTS.md §3). */
export const mongoIdempotency = {
  has: async (eventId) => Boolean(await ProcessedEvent.exists({ _id: eventId })),
  add: async (event) => {
    try {
      await ProcessedEvent.create({ _id: event.eventId, eventType: event.eventType });
    } catch (err) {
      if (err.code !== 11000) throw err; // already recorded
    }
  },
};

export async function registerConsumers({ broker, quoteService }) {
  await broker.subscribe(
    ['application.submitted'],
    async (event) => {
      if (event.eventType === 'application.submitted') await quoteService.markConverted(event.data.quoteId);
    },
    { idempotency: mongoIdempotency },
  );
}
