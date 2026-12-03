// Azure AI Search index that holds the chunks and their vectors. Queries are *hybrid*: BM25 keyword search
// and vector (HNSW, cosine) search run together and are merged with Reciprocal Rank Fusion by the service.

const VECTOR_PROFILE = 'lifesure-vector-profile';
const HNSW_CONFIG = 'lifesure-hnsw';
const FETCH_ALL = 1000; // far more chunks than one document has

const escapeOData = (value) => String(value).replace(/'/g, "''");

/** Index definition. Changing a field (e.g. vector dimensions) needs the index to be deleted and rebuilt. */
export function indexDefinition(name, dimensions) {
  return {
    name,
    fields: [
      { name: 'id', type: 'Edm.String', key: true, filterable: true },
      { name: 'docId', type: 'Edm.String', filterable: true, facetable: true },
      { name: 'title', type: 'Edm.String', searchable: true, filterable: true, facetable: true },
      { name: 'insuranceType', type: 'Edm.String', filterable: true, facetable: true },
      { name: 'productCode', type: 'Edm.String', filterable: true },
      { name: 'sourceFile', type: 'Edm.String', filterable: true },
      { name: 'section', type: 'Edm.String', searchable: true, analyzerName: 'en.microsoft' },
      { name: 'page', type: 'Edm.Int32', filterable: true, sortable: true },
      { name: 'chunkIndex', type: 'Edm.Int32', filterable: true, sortable: true },
      { name: 'content', type: 'Edm.String', searchable: true, analyzerName: 'en.microsoft' },
      {
        name: 'contentVector',
        type: 'Collection(Edm.Single)',
        searchable: true,
        hidden: true, // never returned in results: 1536 floats per hit is wasted bandwidth
        vectorSearchDimensions: dimensions,
        vectorSearchProfileName: VECTOR_PROFILE,
      },
      { name: 'ingestedAt', type: 'Edm.DateTimeOffset', filterable: true, sortable: true },
    ],
    vectorSearch: {
      algorithms: [{ name: HNSW_CONFIG, kind: 'hnsw', parameters: { metric: 'cosine' } }],
      profiles: [{ name: VECTOR_PROFILE, algorithmConfigurationName: HNSW_CONFIG }],
    },
  };
}

export function createSearchStore({ indexClient, searchClient, indexName, dimensions }) {
  async function idsOf(filter) {
    const res = await searchClient.search('*', { filter, select: ['id'], top: FETCH_ALL });
    const ids = [];
    for await (const r of res.results) ids.push(r.document.id);
    return ids;
  }

  return {
    ensureIndex: () => indexClient.createOrUpdateIndex(indexDefinition(indexName, dimensions)),

    /** Uploads the new chunks of a document first, then deletes its chunks that no longer exist (no empty window). */
    async replaceDocumentChunks(docId, docs) {
      for (let i = 0; i < docs.length; i += 100) await searchClient.mergeOrUploadDocuments(docs.slice(i, i + 100));
      const keep = new Set(docs.map((d) => d.id));
      const stale = (await idsOf(`docId eq '${escapeOData(docId)}'`)).filter((id) => !keep.has(id));
      if (stale.length) await searchClient.deleteDocuments('id', stale);
      return { uploaded: docs.length, deleted: stale.length };
    },

    async deleteDocument(docId) {
      const ids = await idsOf(`docId eq '${escapeOData(docId)}'`);
      if (ids.length) await searchClient.deleteDocuments('id', ids);
      return ids.length;
    },

    /** [{ docId, title, insuranceType, chunks }] for every document in the index. */
    async listDocuments() {
      const res = await searchClient.search('*', { top: FETCH_ALL, select: ['docId', 'title', 'insuranceType'] });
      const docs = new Map();
      for await (const { document: d } of res.results) {
        const entry = docs.get(d.docId) || { docId: d.docId, title: d.title, insuranceType: d.insuranceType, chunks: 0 };
        entry.chunks += 1;
        docs.set(d.docId, entry);
      }
      return [...docs.values()].sort((a, b) => a.title.localeCompare(b.title));
    },

    /** Hybrid search. Returns [{ score, id, title, section, page, content, ... }]. */
    async search({ text, vector, top, insuranceType }) {
      const res = await searchClient.search(text, {
        top,
        filter: insuranceType ? `insuranceType eq '${escapeOData(insuranceType)}'` : undefined,
        select: ['id', 'docId', 'title', 'insuranceType', 'sourceFile', 'section', 'page', 'content'],
        vectorSearchOptions: {
          queries: [{ kind: 'vector', vector, kNearestNeighborsCount: top * 3, fields: ['contentVector'] }],
        },
      });
      const hits = [];
      for await (const r of res.results) hits.push({ score: r.score, ...r.document });
      return hits;
    },

    async check() {
      await indexClient.getIndex(indexName);
    },
  };
}
