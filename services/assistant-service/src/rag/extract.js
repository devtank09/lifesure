// Ingestion step 1: turn a source file into plain text per page.
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';

export const SUPPORTED_EXTENSIONS = ['.pdf', '.md', '.txt'];

/** Returns [{ page, text }] with 1-based page numbers. Markdown and text files are a single "page". */
export async function extractPages(filePath) {
  const ext = extname(filePath).toLowerCase();
  const buffer = await readFile(filePath);
  if (ext === '.pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    return text.map((t, i) => ({ page: i + 1, text: t }));
  }
  if (ext === '.md' || ext === '.txt') return [{ page: 1, text: buffer.toString('utf8') }];
  throw new Error(`Unsupported file type: ${ext}`);
}
