// Ingestion step 2: split page text into overlapping, section-aware chunks.
//
// - Hard-wrapped PDF lines are joined back into sentences ("claim-" + "free" -> "claim-free").
// - A heading ("## Renewal" in Markdown, "10. Renewal" in the PDFs) starts a new section. Chunks never span
//   sections, so each chunk is about one topic and carries its section name (shown in citations, and embedded).
// - Long sections are split at sentence boundaries into chunks of about `targetChars`. The last
//   `overlapSentences` sentences are repeated at the start of the next chunk so no fact is cut in half.

const MARKDOWN_HEADING = /^#{1,6}\s+(.+)$/;
const NUMBERED_HEADING = /^(\d{1,2})\.\s+([A-Z][A-Za-z ,&()'/-]{2,60})$/;
// Split after . ! ? when a capital letter or "(" follows, but not after "Rs." (amounts like "Rs. 3 lakh").
const SENTENCE_BREAK = /(?<!\bRs\.)(?<=[.!?])\s+(?=[A-Z(])/;

export function headingOf(line) {
  const md = line.match(MARKDOWN_HEADING);
  if (md) return md[1].trim();
  const num = line.match(NUMBERED_HEADING);
  return num ? `${num[1]}. ${num[2].trim()}` : null;
}

/** Groups page text into sections: [{ section, sentences: [{ text, page }] }]. */
export function toSections(pages, { title } = {}) {
  const sections = [];
  let current = { section: 'Introduction', sentences: [] };
  let buffer = '';
  let bufferPage = 1;

  const flush = () => {
    const text = buffer.replace(/\s+/g, ' ').trim();
    if (text) {
      for (const s of text.split(SENTENCE_BREAK)) {
        if (s.trim()) current.sentences.push({ text: s.trim(), page: bufferPage });
      }
    }
    buffer = '';
  };

  for (const { page, text } of pages) {
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) {
        flush();
        continue;
      }
      const heading = headingOf(line);
      if (heading) {
        flush();
        if (current.sentences.length) sections.push(current);
        current = { section: heading, sentences: [] };
        continue;
      }
      if (title && line === title) continue; // the title is stored (and embedded) separately
      if (!buffer) bufferPage = page;
      if (!buffer) buffer = line;
      else buffer = buffer.endsWith('-') ? buffer + line : `${buffer} ${line}`;
    }
    // A sentence wrapped across a page break stays together; a finished sentence is flushed with its page.
    if (/[.!?:]$/.test(buffer)) flush();
  }
  flush();
  if (current.sentences.length) sections.push(current);
  return sections;
}

/** Returns [{ chunkIndex, section, page, content }]. */
export function chunkPages(pages, { title, targetChars = 1000, overlapSentences = 1 } = {}) {
  const chunks = [];
  for (const { section, sentences } of toSections(pages, { title })) {
    let start = 0;
    while (start < sentences.length) {
      let end = start;
      let length = 0;
      while (end < sentences.length && (end === start || length + sentences[end].text.length <= targetChars)) {
        length += sentences[end].text.length + 1;
        end += 1;
      }
      const part = sentences.slice(start, end);
      chunks.push({
        chunkIndex: chunks.length,
        section,
        page: part[0].page,
        content: part.map((s) => s.text).join(' '),
      });
      if (end >= sentences.length) break;
      start = Math.max(end - overlapSentences, start + 1);
    }
  }
  return chunks;
}

/** The text that is embedded: the title and section give the vector context that a bare paragraph lacks. */
export const embeddingText = (title, chunk) => `${title}\nSection: ${chunk.section}\n${chunk.content}`;
