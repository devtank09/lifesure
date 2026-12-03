import { describe, it, expect } from 'vitest';
import { fileURLToPath } from 'node:url';
import { chunkPages, headingOf, toSections } from '../../src/rag/chunker.js';
import { extractPages } from '../../src/rag/extract.js';

describe('headingOf', () => {
  it('recognises Markdown and numbered PDF headings', () => {
    expect(headingOf('## Renewal')).toBe('Renewal');
    expect(headingOf('10. Renewal and no claim bonus')).toBe('10. Renewal and no claim bonus');
    expect(headingOf('4. Insured declared value (IDV)')).toBe('4. Insured declared value (IDV)');
  });
  it('does not treat numbered sentences or sub-clauses as headings', () => {
    expect(headingOf('9.1 Time limit: file your claim within 90 days.')).toBeNull();
    expect(headingOf('2 claims in the last 3 years; the vehicle has been modified')).toBeNull();
    expect(headingOf('Sum insured options: Rs. 3 lakh.')).toBeNull();
  });
});

describe('toSections', () => {
  it('joins hard-wrapped lines and hyphenated words, and keeps "Rs." amounts in one sentence', () => {
    const pages = [{ page: 1, text: '1. Definitions\nNo claim bonus is earned for each claim-\nfree year. The\nfee is Rs. 375 flat. Done.' }];
    const [section] = toSections(pages);
    expect(section.section).toBe('1. Definitions');
    expect(section.sentences.map((s) => s.text)).toEqual([
      'No claim bonus is earned for each claim-free year.',
      'The fee is Rs. 375 flat.',
      'Done.',
    ]);
  });

  it('records the page where each sentence starts and skips the title line', () => {
    const pages = [
      { page: 1, text: 'My Policy\n1. Cover\nFirst sentence.' },
      { page: 2, text: 'Second sentence.\n2. Claims\nThird.' },
    ];
    const sections = toSections(pages, { title: 'My Policy' });
    expect(sections.map((s) => s.section)).toEqual(['1. Cover', '2. Claims']);
    expect(sections[0].sentences).toEqual([
      { text: 'First sentence.', page: 1 },
      { text: 'Second sentence.', page: 2 },
    ]);
  });
});

describe('chunkPages', () => {
  const sentence = (i) => `Sentence number ${i} is about forty characters long.`;

  it('splits long sections with a one-sentence overlap and never mixes sections', () => {
    const body = Array.from({ length: 10 }, (_, i) => sentence(i)).join(' ');
    const pages = [{ page: 1, text: `## A\n${body}\n## B\nShort section.` }];
    const chunks = chunkPages(pages, { targetChars: 200 });
    const a = chunks.filter((c) => c.section === 'A');
    expect(a.length).toBeGreaterThan(1);
    for (const c of a) expect(c.content.length).toBeLessThanOrEqual(260);
    // overlap: the last sentence of a chunk starts the next one
    const lastOfFirst = a[0].content.split(/(?<=\.) /).at(-1);
    expect(a[1].content.startsWith(lastOfFirst)).toBe(true);
    expect(chunks.at(-1)).toMatchObject({ section: 'B', content: 'Short section.' });
    expect(chunks.map((c) => c.chunkIndex)).toEqual(chunks.map((_, i) => i));
  });

  it('chunks the bundled motor policy wording by its numbered sections', async () => {
    const pages = await extractPages(fileURLToPath(new URL('../../knowledge/securedrive-motor-policy-wording.pdf', import.meta.url)));
    const chunks = chunkPages(pages, { title: 'SecureDrive Motor - Policy Wording' });
    const sections = new Set(chunks.map((c) => c.section));
    expect(sections).toContain('7. How the premium is calculated');
    expect(sections).toContain('10. Renewal and no claim bonus');
    const ncb = chunks.find((c) => c.content.includes('5 or more years 50%'));
    expect(ncb.section).toBe('7. How the premium is calculated');
    expect(ncb.page).toBeGreaterThanOrEqual(1);
  });
});
