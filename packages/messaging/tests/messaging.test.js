import { describe, it, expect } from 'vitest';
import { buildEvent } from '../src/index.js';

describe('event envelope', () => {
  it('matches docs/EVENTS.md §1', () => {
    const event = buildEvent('policy-service', 'policy.issued', { policyId: 'p1' }, {
      correlationId: 'c1',
      recipient: { userId: 'u1', email: 'a@b.com', name: 'A' },
    });
    expect(event).toMatchObject({
      eventType: 'policy.issued',
      version: 1,
      source: 'policy-service',
      correlationId: 'c1',
      recipient: { userId: 'u1' },
      data: { policyId: 'p1' },
    });
    expect(event.eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Date(event.occurredAt).toString()).not.toBe('Invalid Date');
  });

  it('omits recipient when not given', () => {
    expect(buildEvent('s', 'x.y', {})).not.toHaveProperty('recipient');
  });
});
