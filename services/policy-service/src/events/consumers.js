import { prismaIdempotency } from '../lib/prisma.js';

/** payment.succeeded -> issue / renew / advance instalment; claim.settled -> claimed total (docs/EVENTS.md §6). */
export function createHandler({ policyService }) {
  return async (event) => {
    const ctx = { correlationId: event.correlationId };
    if (event.eventType === 'payment.succeeded') await policyService.applyPayment(event.data, ctx);
    if (event.eventType === 'claim.settled') await policyService.applyClaimSettled(event.data, ctx);
  };
}

export async function registerConsumers({ broker, prisma, policyService }) {
  await broker.subscribe(['payment.succeeded', 'claim.settled'], createHandler({ policyService }), {
    idempotency: prismaIdempotency(prisma),
  });
}
