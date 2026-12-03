// The ingestion pipeline: files in KNOWLEDGE_DIR -> text per page -> chunks -> embeddings -> Azure AI Search.
// Re-running it is safe: chunk ids are deterministic (`<docId>-<chunkIndex>`), so documents are replaced in place,
// and documents whose file was removed from the folder are deleted from the index.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { extractPages, SUPPORTED_EXTENSIONS } from './extract.js';
import { chunkPages, embeddingText } from './chunker.js';

export const docIdOf = (file) =>
  basename(file, extname(file))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

async function loadManifest(dir) {
  const path = join(dir, 'manifest.json');
  if (!existsSync(path)) return new Map();
  const { documents = [] } = JSON.parse(await readFile(path, 'utf8'));
  return new Map(documents.map((d) => [d.file, d]));
}

/** Ingests one file. Returns { docId, title, pages, chunks, uploaded, deleted }. */
export async function ingestFile({ dir, file, meta = {}, embedder, store, now = new Date() }) {
  const pages = await extractPages(join(dir, file));
  const title = meta.title || pages[0]?.text.split(/\r?\n/)[0].trim() || file;
  const chunks = chunkPages(pages, { title });
  if (!chunks.length) throw new Error(`No text found in ${file} (scanned PDFs need OCR first)`);

  const vectors = await embedder.embedMany(chunks.map((c) => embeddingText(title, c)));
  const docId = docIdOf(file);
  const docs = chunks.map((c, i) => ({
    id: `${docId}-${c.chunkIndex}`,
    docId,
    title,
    insuranceType: meta.insuranceType || 'GENERAL',
    productCode: meta.productCode || '',
    sourceFile: file,
    section: c.section,
    page: c.page,
    chunkIndex: c.chunkIndex,
    content: c.content,
    contentVector: vectors[i],
    ingestedAt: now,
  }));
  const result = await store.replaceDocumentChunks(docId, docs);
  return { docId, title, pages: pages.length, chunks: chunks.length, ...result };
}

/** Ingests every supported file in `dir`. Returns a summary; one failing file does not stop the others. */
export async function ingestKnowledgeBase({ dir, embedder, store, logger }) {
  const manifest = await loadManifest(dir);
  const files = (await readdir(dir)).filter((f) => SUPPORTED_EXTENSIONS.includes(extname(f).toLowerCase())).sort();

  await store.ensureIndex();
  const documents = [];
  const failed = [];
  for (const file of files) {
    try {
      const result = await ingestFile({ dir, file, meta: manifest.get(file), embedder, store });
      logger?.info(result, 'ingested document');
      documents.push(result);
    } catch (err) {
      logger?.error({ file, err: err.message }, 'ingestion failed');
      failed.push({ file, error: err.message });
    }
  }

  // Remove documents whose source file is gone (only when every file was read, to avoid deleting on errors).
  const removed = [];
  if (!failed.length) {
    const current = new Set(files.map(docIdOf));
    for (const doc of await store.listDocuments()) {
      if (!current.has(doc.docId)) {
        await store.deleteDocument(doc.docId);
        removed.push(doc.docId);
      }
    }
  }
  return { documents, failed, removed };
}
