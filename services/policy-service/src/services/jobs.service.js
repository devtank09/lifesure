// Scheduled jobs (docs/ARCHITECTURE.md §6.3). Each returns a count of affected rows.
import { recipientOf } from '../lib/events.js';
import { addDays, graceDays, iso, toDateOnly } from '../rules/dates.js';

export function createJobs({ prisma, events, logger }) {
  const publishFor = (p, type, data) => events.publish(type, data, { recipient: recipientOf(p) });

  const jobs = {
    /** 30 and 7 days before end_date of annual products. */
    'renewal-reminders': async (now = new Date()) => {
      const today = toDateOnly(now);
      const policies = await prisma.policy.findMany({
        where: {
          status: 'ACTIVE',
          insuranceType: { in: ['HEALTH', 'PERSONAL_ACCIDENT', 'MOTOR'] },
          endDate: { in: [addDays(today, 30), addDays(today, 7)] },
        },
      });
      for (const p of policies) {
        await publishFor(p, 'policy.renewal_due', {
          policyId: p.id,
          policyNumber: p.policyNumber,
          endDate: iso(p.endDate),
          daysLeft: Math.round((toDateOnly(p.endDate) - today) / 86_400_000),
          estimatedAmount: Number(p.premiumAmount),
        });
      }
      return policies.length;
    },

    /** 7 days before a term-life instalment. */
    'premium-due': async (now = new Date()) => {
      const policies = await prisma.policy.findMany({
        where: { status: 'ACTIVE', insuranceType: 'TERM_LIFE', nextDueDate: addDays(toDateOnly(now), 7) },
      });
      for (const p of policies) {
        await publishFor(p, 'policy.premium_due', {
          policyId: p.id,
          policyNumber: p.policyNumber,
          dueDate: iso(p.nextDueDate),
          amount: Number(p.premiumAmount),
        });
      }
      return policies.length;
    },

    /** ACTIVE + overdue -> GRACE; GRACE past the grace period -> LAPSED. */
    'lapse-check': async (now = new Date()) => {
      const today = toDateOnly(now);
      const overdue = await prisma.policy.findMany({
        where: { status: 'ACTIVE', insuranceType: 'TERM_LIFE', nextDueDate: { lt: today } },
      });
      for (const p of overdue) {
        await prisma.$transaction([
          prisma.policy.update({ where: { id: p.id }, data: { status: 'GRACE' } }),
          prisma.policyEvent.create({ data: { policyId: p.id, eventType: 'GRACE', details: { dueDate: iso(p.nextDueDate) } } }),
        ]);
      }
      const inGrace = await prisma.policy.findMany({ where: { status: 'GRACE' } });
      let lapsed = 0;
      for (const p of inGrace) {
        if (addDays(toDateOnly(p.nextDueDate), graceDays(p.paymentFrequency)) >= today) continue;
        await prisma.$transaction([
          prisma.policy.update({ where: { id: p.id }, data: { status: 'LAPSED' } }),
          prisma.policyEvent.create({ data: { policyId: p.id, eventType: 'LAPSED', details: {} } }),
        ]);
        await publishFor(p, 'policy.lapsed', { policyId: p.id, policyNumber: p.policyNumber, date: iso(today) });
        lapsed++;
      }
      return overdue.length + lapsed;
    },

    /** Policies past end_date -> EXPIRED. */
    'expire-policies': async (now = new Date()) => {
      const today = toDateOnly(now);
      const ended = await prisma.policy.findMany({ where: { status: { in: ['ACTIVE', 'GRACE'] }, endDate: { lt: today } } });
      for (const p of ended) {
        await prisma.$transaction([
          prisma.policy.update({ where: { id: p.id }, data: { status: 'EXPIRED' } }),
          prisma.policyEvent.create({ data: { policyId: p.id, eventType: 'EXPIRED', details: {} } }),
        ]);
        await publishFor(p, 'policy.expired', { policyId: p.id, policyNumber: p.policyNumber, date: iso(today) });
      }
      return ended.length;
    },

    /** Stale drafts / unpaid applications -> EXPIRED. */
    'expire-applications': async (now = new Date()) => {
      const res = await prisma.policyApplication.updateMany({
        where: { status: { in: ['DRAFT', 'PAYMENT_PENDING'] }, expiresAt: { lt: now } },
        data: { status: 'EXPIRED' },
      });
      return res.count;
    },
  };

  async function runAll() {
    for (const [name, job] of Object.entries(jobs)) {
      try {
        const count = await job();
        logger.info({ job: name, count }, 'job finished');
      } catch (err) {
        logger.error({ err, job: name }, 'job failed');
      }
    }
  }

  return { jobs, runAll };
}
