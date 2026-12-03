// Mock payment gateway (ADR-008, docs/SERVICES.md §5). No external calls.
// Test values: card ending 0000, UPI fail@mock and bank FAILBANK fail; everything else succeeds.
import { randomUUID } from 'node:crypto';

const r2 = (x) => Math.round(x * 100) / 100;

/**
 * Decides the outcome of a mock payment. Returns
 *   { success, failureReason, methodDetails, gatewayTxnId }
 * methodDetails never contains a full card number or CVV.
 */
export function processMockPayment(method, details) {
  switch (method) {
    case 'CARD': {
      const number = String(details.card.number).replace(/\s+/g, '');
      const methodDetails = { cardLast4: number.slice(-4), cardName: details.card.name };
      if (number.endsWith('0000')) return fail('Card declined', methodDetails);
      return succeed(methodDetails);
    }
    case 'UPI': {
      const methodDetails = { upiId: details.upiId };
      if (details.upiId.toLowerCase() === 'fail@mock') return fail('UPI transaction failed', methodDetails);
      return succeed(methodDetails);
    }
    case 'NETBANKING': {
      const methodDetails = { bankCode: details.bankCode.toUpperCase() };
      if (methodDetails.bankCode === 'FAILBANK') return fail('Bank unavailable', methodDetails);
      return succeed(methodDetails);
    }
    default:
      return fail('Unsupported payment method', {});
  }
}

const succeed = (methodDetails) => ({
  success: true,
  failureReason: null,
  methodDetails,
  gatewayTxnId: `MOCK-${randomUUID()}`,
});
const fail = (failureReason, methodDetails) => ({
  success: false,
  failureReason,
  methodDetails,
  gatewayTxnId: `MOCK-${randomUUID()}`,
});

/** Sum of successful refunds. */
export const refundedTotal = (refunds = []) =>
  r2(refunds.filter((r) => r.status === 'SUCCEEDED').reduce((s, r) => s + Number(r.amount), 0));

/** How much of a payment can still be refunded. */
export const refundableAmount = (payment) =>
  ['SUCCEEDED', 'PARTIALLY_REFUNDED'].includes(payment.status)
    ? r2(Number(payment.amount) - refundedTotal(payment.refunds))
    : 0;

/** Status after refunding `amount` more. */
export const statusAfterRefund = (payment, amount) =>
  r2(refundedTotal(payment.refunds) + amount) >= Number(payment.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

export const delay = (ms) => new Promise((r) => setTimeout(r, ms));
