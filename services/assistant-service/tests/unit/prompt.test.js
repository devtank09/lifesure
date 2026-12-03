import { describe, it, expect } from 'vitest';
import { buildMessages, citedSourceNumbers, SYSTEM_PROMPT } from '../../src/rag/prompt.js';

const sources = [
  { title: 'Motor wording', section: '9. Making a claim', page: 2, content: 'File within 90 days.' },
  { title: 'Health wording', section: '6. Waiting periods', page: 1, content: '30 day waiting period.' },
];

describe('buildMessages', () => {
  it('puts the system prompt first, keeps history, and numbers the sources in the last user message', () => {
    const history = [
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: 'Hello!' },
    ];
    const messages = buildMessages({ question: 'How long do I have to claim?', history, sources });
    expect(messages[0]).toEqual({ role: 'system', content: SYSTEM_PROMPT });
    expect(messages.slice(1, 3)).toEqual(history);
    const last = messages.at(-1);
    expect(last.role).toBe('user');
    expect(last.content).toContain('[1] Motor wording, section "9. Making a claim", page 2:\nFile within 90 days.');
    expect(last.content).toContain('[2] Health wording');
    expect(last.content.endsWith('QUESTION: How long do I have to claim?')).toBe(true);
  });
});

describe('citedSourceNumbers', () => {
  it('returns cited numbers in order of first use, without duplicates or out-of-range numbers', () => {
    expect(citedSourceNumbers('Within 90 days [2]. Also [1][2] and [7].', 2)).toEqual([2, 1]);
    expect(citedSourceNumbers('I could not find it.', 3)).toEqual([]);
  });
});
