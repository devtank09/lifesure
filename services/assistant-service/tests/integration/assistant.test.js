// HTTP tests for /api/assistant with the real pipeline (extract -> chunk -> ingest -> retrieve -> prompt) and
// in-memory fakes for Azure: a bag-of-words "embedder", a keyword "search index" and a scripted chat model.
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../../src/app.js';
import { createAssistantService } from '../../src/rag/assistant.service.js';

const logger = pino({ level: 'silent' });
const config = {
  SERVICE_NAME: 'assistant-service',
  KNOWLEDGE_DIR: fileURLToPath(new URL('../../knowledge', import.meta.url)),
  ASSISTANT_TOP_K: 3,
  ASSISTANT_MAX_ANSWER_TOKENS: 500,
  ASSISTANT_RATE_LIMIT_PER_MIN: 100,
  AZURE_OPENAI_ENDPOINT: 'x',
  AZURE_OPENAI_API_KEY: 'x',
  AZURE_OPENAI_CHAT_DEPLOYMENT: 'x',
  AZURE_OPENAI_EMBEDDING_DEPLOYMENT: 'x',
  AZURE_SEARCH_ENDPOINT: 'x',
  AZURE_SEARCH_API_KEY: 'x',
};

const words = (t) => t.toLowerCase().match(/[a-z0-9]+/g) || [];
const fakeEmbedder = {
  embedMany: async (texts) => texts.map((t) => words(t)),
  embed: async (t) => words(t),
};

function createFakeStore() {
  const docs = new Map();
  return {
    docs,
    ensureIndex: async () => {},
    check: async () => {},
    async replaceDocumentChunks(docId, chunks) {
      for (const [id, d] of docs) if (d.docId === docId) docs.delete(id);
      for (const c of chunks) docs.set(c.id, c);
      return { uploaded: chunks.length, deleted: 0 };
    },
    async deleteDocument(docId) {
      for (const [id, d] of docs) if (d.docId === docId) docs.delete(id);
    },
    async listDocuments() {
      const byDoc = new Map();
      for (const d of docs.values()) {
        const e = byDoc.get(d.docId) || { docId: d.docId, title: d.title, insuranceType: d.insuranceType, chunks: 0 };
        e.chunks += 1;
        byDoc.set(d.docId, e);
      }
      return [...byDoc.values()];
    },
    // "Similarity" = number of query words found in the chunk's embedded words.
    async search({ vector, top, insuranceType }) {
      return [...docs.values()]
        .filter((d) => !insuranceType || d.insuranceType === insuranceType)
        .map((d) => ({ ...d, score: vector.filter((w) => d.contentVector.includes(w)).length }))
        .filter((d) => d.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, top);
    },
  };
}

const chatCalls = [];
const fakeChat = async ({ messages }) => {
  chatCalls.push(messages);
  return { text: 'You must file within 90 days of the incident [1].', usage: { total_tokens: 42 } };
};

const as = (req, role = 'CUSTOMER') => req.set('x-user-id', `user-${role}`).set('x-user-role', role);

let app;
let store;
beforeAll(() => {
  store = createFakeStore();
  const assistant = createAssistantService({ embedder: fakeEmbedder, store, chat: fakeChat, config, logger });
  app = createApp({ config, logger, assistant, store });
});

describe('POST /api/assistant/ingest', () => {
  it('is admin only', async () => {
    await as(request(app).post('/api/assistant/ingest')).expect(403);
    await request(app).post('/api/assistant/ingest').expect(401);
  });

  it('ingests the three bundled policy wordings with their manifest metadata', async () => {
    const res = await as(request(app).post('/api/assistant/ingest'), 'ADMIN').expect(200);
    expect(res.body.data.failed).toEqual([]);
    expect(res.body.data.documents.map((d) => d.docId).sort()).toEqual([
      'family-health-shield-policy-wording',
      'lifeprotect-term-plan-policy-wording',
      'securedrive-motor-policy-wording',
    ]);
    const motor = [...store.docs.values()].find((d) => d.docId === 'securedrive-motor-policy-wording');
    expect(motor).toMatchObject({ insuranceType: 'MOTOR', productCode: 'MOTOR_SECURE_DRIVE', title: 'SecureDrive Motor - Policy Wording' });

    // Re-running is idempotent: same chunk ids, same count.
    const before = store.docs.size;
    await as(request(app).post('/api/assistant/ingest'), 'ADMIN').expect(200);
    expect(store.docs.size).toBe(before);
  });
});

describe('GET /api/assistant/documents', () => {
  it('lists the indexed documents', async () => {
    const res = await as(request(app).get('/api/assistant/documents')).expect(200);
    expect(res.body.data).toHaveLength(3);
    expect(res.body.data.every((d) => d.chunks > 0)).toBe(true);
  });
});

describe('POST /api/assistant/ask', () => {
  it('retrieves motor chunks, sends them as numbered sources and returns the cited one', async () => {
    const res = await as(request(app).post('/api/assistant/ask'))
      .send({ question: 'How many days do I have to file a motor own damage claim?', insuranceType: 'MOTOR' })
      .expect(200);
    expect(res.body.data.answer).toContain('90 days');
    expect(res.body.data.citations).toHaveLength(1);
    expect(res.body.data.citations[0]).toMatchObject({ number: 1, insuranceType: 'MOTOR', title: 'SecureDrive Motor - Policy Wording' });
    const prompt = chatCalls.at(-1).at(-1).content;
    expect(prompt).toContain('SOURCES:\n[1] SecureDrive Motor - Policy Wording');
    expect(prompt).not.toContain('Family Health Shield');
  });

  it('passes history through and uses the previous question for retrieval', async () => {
    await as(request(app).post('/api/assistant/ask'))
      .send({
        question: 'And what documents do I need?',
        history: [
          { role: 'user', content: 'How do I claim for theft of my car?' },
          { role: 'assistant', content: 'File within 90 days [1].' },
        ],
      })
      .expect(200);
    const messages = chatCalls.at(-1);
    expect(messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(messages.at(-1).content).toContain('SecureDrive Motor');
  });

  it('answers without calling the model when nothing relevant is found', async () => {
    const calls = chatCalls.length;
    const res = await as(request(app).post('/api/assistant/ask')).send({ question: 'zzzz qqqq xxxx' }).expect(200);
    expect(res.body.data.citations).toEqual([]);
    expect(res.body.data.answer).toMatch(/could not find/);
    expect(chatCalls.length).toBe(calls);
  });

  it('validates the body', async () => {
    const res = await as(request(app).post('/api/assistant/ask')).send({ question: 'x', insuranceType: 'BOATS' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires a logged-in user', async () => {
    await request(app).post('/api/assistant/ask').send({ question: 'What is IDV?' }).expect(401);
  });

  it('turns Azure failures into 502 without leaking details', async () => {
    const failing = createAssistantService({
      embedder: { embed: async () => Promise.reject(new Error('401 key invalid')) },
      store,
      chat: fakeChat,
      config,
      logger,
    });
    const res = await as(request(createApp({ config, logger, assistant: failing, store })).post('/api/assistant/ask'))
      .send({ question: 'What is IDV?' })
      .expect(502);
    expect(res.body.error.message).not.toContain('key');
  });
});

describe('when Azure is not configured', () => {
  const unconfigured = { ...config, AZURE_SEARCH_API_KEY: '' };
  const offApp = createApp({ config: unconfigured, logger, assistant: null, store: null });

  it('answers 503 and reports the missing settings on /ready', async () => {
    const res = await as(request(offApp).post('/api/assistant/ask')).send({ question: 'What is IDV?' }).expect(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    const ready = await request(offApp).get('/ready').expect(503);
    expect(ready.body.checks.azure).toContain('AZURE_SEARCH_API_KEY');
    await request(offApp).get('/health').expect(200);
  });
});

describe('rate limit', () => {
  it('limits questions per user', async () => {
    const limited = createApp({
      config: { ...config, ASSISTANT_RATE_LIMIT_PER_MIN: 1 },
      logger,
      assistant: createAssistantService({ embedder: fakeEmbedder, store, chat: fakeChat, config, logger }),
      store,
    });
    await as(request(limited).post('/api/assistant/ask')).send({ question: 'What is IDV?' }).expect(200);
    const res = await as(request(limited).post('/api/assistant/ask')).send({ question: 'What is IDV?' }).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});
