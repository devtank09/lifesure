// Notification templates per event type (docs/EVENTS.md §4–5).
// Kept in one module instead of .hbs files (simpler to review; same Handlebars syntax).
// Context: { data, recipient } from the event envelope. `link` is a frontend path.
import Handlebars from 'handlebars';

const hb = Handlebars.create();
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
hb.registerHelper('money', (n) => (n === null || n === undefined ? '' : inr.format(Number(n))));
hb.registerHelper('date', (d) => (d ? new Date(d).toISOString().slice(0, 10) : ''));
hb.registerHelper('lower', (s) => String(s ?? '').replaceAll('_', ' ').toLowerCase());
hb.registerHelper('eq', (a, b) => a === b);

const policyLink = '/app/policies/{{data.policyId}}';
const appLink = '/app/applications/{{data.applicationId}}';
const claimLink = '/app/claims/{{data.claimId}}';
const paymentTargetLink = '{{#if data.applicationId}}/app/applications/{{data.applicationId}}{{else}}/app/policies/{{data.policyId}}{{/if}}';

export const TEMPLATES = {
  'user.registered': {
    subject: 'Welcome to LifeSure, {{data.firstName}}!',
    body: 'Hi {{data.firstName}}, your LifeSure account is ready. Complete your profile and upload your KYC documents to start buying policies.',
    link: '/app/profile',
  },
  'user.kyc_status_changed': {
    subject: 'Your KYC is {{lower data.kycStatus}}',
    body: '{{#if (eq data.kycStatus "VERIFIED")}}Your identity has been verified. You can now buy policies.{{else}}Your KYC was {{lower data.kycStatus}}{{#if data.reason}}: {{data.reason}}{{/if}}. Please upload your documents again.{{/if}}',
    link: '/app/profile?tab=kyc',
  },
  'application.submitted': {
    subject: 'Application {{data.applicationNumber}} received',
    body: 'We have received your application {{data.applicationNumber}}. We will let you know the underwriting decision shortly.',
    link: appLink,
  },
  'application.approved': {
    subject: 'Application {{data.applicationNumber}} approved: complete your payment',
    body: 'Good news! Your application {{data.applicationNumber}} is approved. Pay {{money data.finalPremium}}{{#if data.loadingPercent}} (includes a {{data.loadingPercent}}% risk loading){{/if}} before {{date data.expiresAt}} to get your policy.',
    link: appLink,
    sms: true,
  },
  'application.referred': {
    subject: 'Application {{data.applicationNumber}} is under review',
    body: 'Your application {{data.applicationNumber}} needs a manual review by our underwriters. This usually takes 1–2 working days.',
    link: appLink,
  },
  'application.rejected': {
    subject: 'Update on application {{data.applicationNumber}}',
    body: 'We are sorry, we cannot offer cover for application {{data.applicationNumber}}.{{#if data.notes}} Note from our underwriter: {{data.notes}}{{/if}}',
    link: appLink,
  },
  'payment.succeeded': {
    subject: 'Payment received: {{money data.amount}}',
    body: 'We received your payment of {{money data.amount}} ({{data.paymentNumber}}). Thank you!',
    link: paymentTargetLink,
    sms: true,
  },
  'payment.failed': {
    subject: 'Payment {{data.paymentNumber}} failed',
    body: 'Your payment of {{money data.amount}} could not be completed: {{data.failureReason}}. You can try again.',
    link: paymentTargetLink,
  },
  'payment.refunded': {
    subject: 'Refund of {{money data.refundAmount}} processed',
    body: 'We have refunded {{money data.refundAmount}} for payment {{data.paymentNumber}}.{{#if data.reason}} Reason: {{data.reason}}.{{/if}}',
    link: '/app/payments',
  },
  'policy.issued': {
    subject: 'Your policy {{data.policyNumber}} is issued',
    body: 'Welcome aboard! Policy {{data.policyNumber}} is active from {{date data.startDate}} to {{date data.endDate}}. You can download your policy document anytime.',
    link: policyLink,
    sms: true,
  },
  'policy.renewed': {
    subject: 'Policy {{data.policyNumber}} renewed',
    body: 'Your policy {{data.policyNumber}} is renewed until {{date data.newEndDate}}.',
    link: policyLink,
  },
  'policy.premium_due': {
    subject: 'Premium due for policy {{data.policyNumber}}',
    body: 'Your premium of {{money data.amount}} for policy {{data.policyNumber}} is due on {{date data.dueDate}}.',
    link: policyLink,
  },
  'policy.renewal_due': {
    subject: 'Policy {{data.policyNumber}} expires in {{data.daysLeft}} days',
    body: 'Your policy {{data.policyNumber}} ends on {{date data.endDate}}. Renew now{{#if data.estimatedAmount}} for about {{money data.estimatedAmount}}{{/if}} to stay covered.',
    link: policyLink,
  },
  'policy.lapsed': {
    subject: 'Policy {{data.policyNumber}} has lapsed',
    body: 'Policy {{data.policyNumber}} lapsed on {{date data.date}} because the premium was not paid within the grace period.',
    link: policyLink,
  },
  'policy.expired': {
    subject: 'Policy {{data.policyNumber}} has expired',
    body: 'Policy {{data.policyNumber}} expired on {{date data.date}}. Get a new quote to stay protected.',
    link: policyLink,
  },
  'policy.cancelled': {
    subject: 'Policy {{data.policyNumber}} cancelled',
    body: 'Policy {{data.policyNumber}} has been cancelled.{{#if data.refundAmount}} A refund of {{money data.refundAmount}} is on its way.{{/if}}',
    link: policyLink,
  },
  'claim.filed': {
    subject: 'Claim {{data.claimNumber}} received',
    body: 'We have registered claim {{data.claimNumber}} for {{money data.claimedAmount}} on policy {{data.policyNumber}}. Please upload the required documents.',
    link: claimLink,
  },
  'claim.status_changed': {
    subject: 'Claim {{data.claimNumber}}: {{lower data.toStatus}}',
    body: 'Your claim {{data.claimNumber}} is now {{lower data.toStatus}}.{{#if data.approvedAmount}} Approved amount: {{money data.approvedAmount}}.{{/if}}{{#if data.note}} Note: {{data.note}}{{/if}}',
    link: claimLink,
  },
  'claim.settled': {
    subject: 'Claim {{data.claimNumber}} settled',
    body: 'We have paid {{money data.approvedAmount}} for claim {{data.claimNumber}} (reference {{data.settlementReference}}).',
    link: claimLink,
    sms: true,
  },
};

export const SUBSCRIBED_EVENTS = Object.keys(TEMPLATES);

const compiled = Object.fromEntries(
  Object.entries(TEMPLATES).map(([type, t]) => [
    type,
    {
      subject: hb.compile(t.subject, { noEscape: true }),
      body: hb.compile(t.body, { noEscape: true }),
      link: hb.compile(t.link, { noEscape: true }),
      sms: Boolean(t.sms),
    },
  ]),
);

/** Renders { templateCode, subject, body, link, sms } for an event, or null if there is no template. */
export function renderNotification(event) {
  const t = compiled[event.eventType];
  if (!t) return null;
  const ctx = { data: event.data || {}, recipient: event.recipient || {} };
  return {
    templateCode: event.eventType.replaceAll('.', '-').replaceAll('_', '-'),
    subject: t.subject(ctx),
    body: t.body(ctx),
    link: t.link(ctx),
    sms: t.sms,
  };
}
