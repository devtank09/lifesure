import { describe, it, expect } from 'vitest';
import { renderNotification, SUBSCRIBED_EVENTS } from '../../src/templates/index.js';

// Sample `data` for every event (docs/EVENTS.md §5)
const SAMPLES = {
  'user.registered': { userId: 'u1', email: 'a@b.com', firstName: 'Asha' },
  'user.kyc_status_changed': { userId: 'u1', kycStatus: 'REJECTED', reason: 'Blurry ID' },
  'application.submitted': { applicationId: 'a1', applicationNumber: 'APP-2026-000001', quoteId: 'q', productCode: 'X', insuranceType: 'HEALTH' },
  'application.approved': { applicationId: 'a1', applicationNumber: 'APP-2026-000001', finalPremium: 24226.16, loadingPercent: 10, expiresAt: '2026-12-31T00:00:00Z' },
  'application.referred': { applicationId: 'a1', applicationNumber: 'APP-2026-000001', reasons: ['TL_HIGH_SUM_ASSURED'] },
  'application.rejected': { applicationId: 'a1', applicationNumber: 'APP-2026-000001', reasons: [], notes: 'High risk' },
  'payment.succeeded': { paymentId: 'p1', paymentNumber: 'PAY-2026-000001', purpose: 'NEW_POLICY', applicationId: 'a1', amount: 4734.75 },
  'payment.failed': { paymentId: 'p1', paymentNumber: 'PAY-2026-000001', purpose: 'RENEWAL', policyId: 'pol1', amount: 100, failureReason: 'Card declined' },
  'payment.refunded': { paymentId: 'p1', paymentNumber: 'PAY-2026-000001', refundId: 'r1', refundAmount: 500, reason: 'Free look' },
  'policy.issued': { policyId: 'pol1', policyNumber: 'LS-HLT-2026-000001', startDate: '2026-12-01', endDate: '2027-11-30' },
  'policy.renewed': { policyId: 'pol1', policyNumber: 'LS-HLT-2026-000001', newEndDate: '2028-11-30', premiumAmount: 100 },
  'policy.premium_due': { policyId: 'pol1', policyNumber: 'LS-TRM-2026-000001', dueDate: '2027-01-01', amount: 1003.95 },
  'policy.renewal_due': { policyId: 'pol1', policyNumber: 'LS-MOT-2026-000001', endDate: '2027-11-30', daysLeft: 30, estimatedAmount: 22557.99 },
  'policy.lapsed': { policyId: 'pol1', policyNumber: 'LS-TRM-2026-000001', date: '2027-02-15' },
  'policy.expired': { policyId: 'pol1', policyNumber: 'LS-MOT-2026-000001', date: '2027-12-01' },
  'policy.cancelled': { policyId: 'pol1', policyNumber: 'LS-PAC-2026-000001', reason: 'x', paymentId: 'p1', refundAmount: 4734.75, withinFreeLook: true },
  'claim.filed': { claimId: 'c1', claimNumber: 'CLM-2026-000001', policyId: 'pol1', policyNumber: 'LS-HLT-2026-000001', claimType: 'HOSPITALIZATION', claimedAmount: 50000 },
  'claim.status_changed': { claimId: 'c1', claimNumber: 'CLM-2026-000001', fromStatus: 'UNDER_REVIEW', toStatus: 'APPROVED', note: 'ok', approvedAmount: 45000 },
  'claim.settled': { claimId: 'c1', claimNumber: 'CLM-2026-000001', policyId: 'pol1', claimType: 'HOSPITALIZATION', approvedAmount: 45000, settlementReference: 'SETTLE-1' },
};

describe('templates', () => {
  it('cover every customer-facing event in EVENTS.md §4', () => {
    expect(SUBSCRIBED_EVENTS.sort()).toEqual(Object.keys(SAMPLES).sort());
  });

  it.each(Object.entries(SAMPLES))('%s renders subject, body and link without gaps', (eventType, data) => {
    const n = renderNotification({ eventType, data, recipient: { userId: 'u1' } });
    expect(n.subject.length).toBeGreaterThan(5);
    expect(n.body.length).toBeGreaterThan(10);
    expect(n.link).toMatch(/^\/app\//);
    for (const text of [n.subject, n.body, n.link]) {
      expect(text).not.toContain('undefined');
      expect(text).not.toContain('{{');
    }
  });

  it('formats money and dates, and builds deep links', () => {
    const n = renderNotification({ eventType: 'application.approved', data: SAMPLES['application.approved'] });
    expect(n.body).toContain('₹24,226.16');
    expect(n.body).toContain('10% risk loading');
    expect(n.body).toContain('2026-12-31');
    expect(n.link).toBe('/app/applications/a1');
    expect(n.templateCode).toBe('application-approved');
  });

  it('payment links go to the application or the policy', () => {
    expect(renderNotification({ eventType: 'payment.succeeded', data: SAMPLES['payment.succeeded'] }).link).toBe('/app/applications/a1');
    expect(renderNotification({ eventType: 'payment.failed', data: SAMPLES['payment.failed'] }).link).toBe('/app/policies/pol1');
  });

  it('KYC verified vs rejected wording', () => {
    expect(renderNotification({ eventType: 'user.kyc_status_changed', data: { kycStatus: 'VERIFIED' } }).body).toContain('verified');
    expect(renderNotification({ eventType: 'user.kyc_status_changed', data: SAMPLES['user.kyc_status_changed'] }).body).toContain('Blurry ID');
  });

  it('returns null for unknown events; marks SMS events', () => {
    expect(renderNotification({ eventType: 'nope.happened', data: {} })).toBeNull();
    expect(renderNotification({ eventType: 'policy.issued', data: SAMPLES['policy.issued'] }).sms).toBe(true);
    expect(renderNotification({ eventType: 'claim.filed', data: SAMPLES['claim.filed'] }).sms).toBe(false);
  });
});
