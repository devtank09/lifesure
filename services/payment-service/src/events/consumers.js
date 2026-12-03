import { prismaIdempotency } from '../lib/events.js';

export async function registerConsumers({ broker, prisma, paymentService }) {
  await broker.subscribe(
    ['policy.cancelled'],
    async (event) => {
      if (event.eventType === 'policy.cancelled') await paymentService.handlePolicyCancelled(event);
    },
    { idempotency: prismaIdempotency(prisma) },
  );
}
