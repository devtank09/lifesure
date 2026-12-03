import { describe, it, expect } from 'vitest';
import { processMockPayment, refundableAmount, refundedTotal, statusAfterRefund } from '../../src/lib/mock-gateway.js';
import { confirmSchema, createPaymentSchema } from '../../src/validators/schemas.js';
import { buildReceiptPdf } from '../../src/lib/receipt.js';

const card = (number) => ({ method: 'CARD', card: { number, expiry: '12/29', cvv: '123', name: 'Asha Rao' } });

describe('mock gateway outcomes (SERVICES.md §5 test values)', () => {
  it('cards succeed unless the number ends in 0000, and only last4 is kept', () => {
    const ok = processMockPayment('CARD', card('4242424242424242'));
    expect(ok.success).toBe(true);
    expect(ok.methodDetails).toEqual({ cardLast4: '4242', cardName: 'Asha Rao' });
    expect(JSON.stringify(ok)).not.toContain('424242424242');
    expect(ok.gatewayTxnId).toMatch(/^MOCK-/);

    const declined = processMockPayment('CARD', card('4000000000000000'));
    expect(declined).toMatchObject({ success: false, failureReason: 'Card declined' });
  });

  it('UPI fails only for fail@mock', () => {
    expect(processMockPayment('UPI', { upiId: 'demo@okbank' }).success).toBe(true);
    expect(processMockPayment('UPI', { upiId: 'fail@mock' })).toMatchObject({
      success: false,
      failureReason: 'UPI transaction failed',
    });
  });

  it('net banking fails only for FAILBANK', () => {
    expect(processMockPayment('NETBANKING', { bankCode: 'hdfc' }).methodDetails).toEqual({ bankCode: 'HDFC' });
    expect(processMockPayment('NETBANKING', { bankCode: 'FAILBANK' }).failureReason).toBe('Bank unavailable');
  });
});

describe('refund limits', () => {
  const payment = (status, amount, refunds = []) => ({ status, amount, refunds });

  it('only succeeded payments are refundable, minus earlier refunds', () => {
    expect(refundableAmount(payment('FAILED', 1000))).toBe(0);
    expect(refundableAmount(payment('CREATED', 1000))).toBe(0);
    expect(refundableAmount(payment('SUCCEEDED', 1000))).toBe(1000);
    expect(refundableAmount(payment('PARTIALLY_REFUNDED', 1000, [{ amount: 400, status: 'SUCCEEDED' }]))).toBe(600);
    expect(refundedTotal([{ amount: 400, status: 'SUCCEEDED' }, { amount: 50, status: 'FAILED' }])).toBe(400);
  });

  it('full refunds become REFUNDED, partial ones PARTIALLY_REFUNDED', () => {
    expect(statusAfterRefund(payment('SUCCEEDED', 1000), 1000)).toBe('REFUNDED');
    expect(statusAfterRefund(payment('SUCCEEDED', 1000), 300)).toBe('PARTIALLY_REFUNDED');
    expect(statusAfterRefund(payment('PARTIALLY_REFUNDED', 1000, [{ amount: 300, status: 'SUCCEEDED' }]), 700)).toBe(
      'REFUNDED',
    );
  });
});

describe('validation', () => {
  it('NEW_POLICY needs an applicationId, renewals a policyId', () => {
    const id = '7b6f1d36-6c43-4c2a-9f37-1c2e4c7a1a11';
    expect(createPaymentSchema.safeParse({ purpose: 'NEW_POLICY', applicationId: id }).success).toBe(true);
    expect(createPaymentSchema.safeParse({ purpose: 'NEW_POLICY', policyId: id }).success).toBe(false);
    expect(createPaymentSchema.safeParse({ purpose: 'RENEWAL', policyId: id }).success).toBe(true);
  });

  it('card numbers may contain spaces; expiry and cvv are checked', () => {
    expect(confirmSchema.safeParse(card('4242 4242 4242 4242')).data.card.number).toBe('4242424242424242');
    expect(confirmSchema.safeParse({ ...card('4242'), method: 'CARD' }).success).toBe(false);
    expect(confirmSchema.safeParse({ method: 'UPI', upiId: 'not-an-id' }).success).toBe(false);
  });
});

describe('receipt', () => {
  it('renders a PDF', async () => {
    const pdf = await buildReceiptPdf({
      paymentNumber: 'PAY-2026-000001',
      userId: 'u1',
      userName: 'Asha Rao',
      purpose: 'NEW_POLICY',
      description: 'Premium for APP-2026-000001',
      amount: 4734.75,
      method: 'CARD',
      methodDetails: { cardLast4: '4242' },
      gatewayTxnId: 'MOCK-1',
      completedAt: new Date('2026-12-01T00:00:00Z'),
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
