// Renders the Markdown policy wordings in knowledge-src/ into the PDFs in knowledge/ that the RAG pipeline ingests.
//   npm run docs:generate -w services/assistant-service
// Supports the small Markdown subset the sources use: "# title", "## heading", "- bullet" and paragraphs.
// Amounts are written as "Rs." because the built-in PDF fonts have no rupee glyph (ADR-020).
import { createWriteStream, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'knowledge-src');
const outDir = join(root, 'knowledge');

function render(markdown, outFile) {
  const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: markdown.match(/^# (.+)$/m)?.[1] } });
  const done = new Promise((resolve, reject) => {
    const stream = doc.pipe(createWriteStream(outFile));
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  for (const block of markdown.split(/\r?\n\s*\r?\n/)) {
    const text = block.trim();
    if (!text) continue;
    if (text.startsWith('# ')) {
      doc.font('Helvetica-Bold').fontSize(20).fillColor('#0b5394').text(text.slice(2)).moveDown(0.6);
    } else if (text.startsWith('## ')) {
      doc.moveDown(0.4).font('Helvetica-Bold').fontSize(13).fillColor('#0b5394').text(text.slice(3)).moveDown(0.3);
    } else {
      const lines = text.split(/\r?\n/);
      const intro = lines.filter((l) => !l.startsWith('- '));
      const bullets = lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
      doc.font('Helvetica').fontSize(10.5).fillColor('#222222');
      if (intro.length) doc.text(intro.join(' '), { align: 'justify', lineGap: 2 });
      if (bullets.length) doc.list(bullets, { bulletRadius: 2, lineGap: 2, indent: 12, textIndent: 12 });
      doc.moveDown(0.6);
    }
  }
  doc.end();
  return done;
}

for (const file of readdirSync(srcDir).filter((f) => f.endsWith('.md'))) {
  const out = join(outDir, `${basename(file, '.md')}.pdf`);
  await render(readFileSync(join(srcDir, file), 'utf8'), out);
  console.log(`wrote ${out}`);
}
