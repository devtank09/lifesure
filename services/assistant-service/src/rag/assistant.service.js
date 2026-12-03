// Policy Q&A: retrieve (hybrid search) -> augment (numbered sources in the prompt) -> generate (Foundry chat model).
import { UpstreamError } from '@lifesure/common';
import { buildMessages, citedSourceNumbers, NO_SOURCES_ANSWER } from './prompt.js';
import { ingestKnowledgeBase } from './ingest.js';

const EXCERPT_CHARS = 300;

/**
 * deps: { embedder, store, chat, config, logger }
 *   chat({ messages, maxTokens }) -> { text, usage }
 * Any dependency can be a fake in tests.
 */
export function createAssistantService({ embedder, store, chat, config, logger }) {
  // Azure failures become 502 so the client sees "the assistant is unavailable", with details only in the log.
  const upstream = async (step, fn) => {
    try {
      return await fn();
    } catch (err) {
      logger.error({ step, err: err.message, status: err.status }, 'azure call failed');
      throw new UpstreamError('The policy assistant is temporarily unavailable. Please try again later.');
    }
  };

  async function ask({ question, history = [], insuranceType }) {
    // For a follow-up ("and for motor?") the previous question carries the topic, so search with both.
    const lastUserTurn = [...history].reverse().find((h) => h.role === 'user')?.content;
    const searchText = lastUserTurn ? `${lastUserTurn}\n${question}` : question;

    const vector = await upstream('embed', () => embedder.embed(searchText));
    const sources = await upstream('search', () =>
      store.search({ text: searchText, vector, top: config.ASSISTANT_TOP_K, insuranceType }),
    );
    if (!sources.length) return { answer: NO_SOURCES_ANSWER, citations: [] };

    const { text, usage } = await upstream('chat', () =>
      chat({ messages: buildMessages({ question, history, sources }), maxTokens: config.ASSISTANT_MAX_ANSWER_TOKENS }),
    );
    logger.info({ sources: sources.length, usage }, 'assistant answered');

    const answer = text?.trim() || NO_SOURCES_ANSWER;
    const citations = citedSourceNumbers(answer, sources.length).map((n) => {
      const s = sources[n - 1];
      return {
        number: n,
        title: s.title,
        insuranceType: s.insuranceType,
        section: s.section,
        page: s.page,
        excerpt: s.content.length > EXCERPT_CHARS ? `${s.content.slice(0, EXCERPT_CHARS)}…` : s.content,
      };
    });
    return { answer, citations };
  }

  return {
    ask,
    listDocuments: () => upstream('list', () => store.listDocuments()),
    ingest: () =>
      upstream('ingest', () => ingestKnowledgeBase({ dir: config.KNOWLEDGE_DIR, embedder, store, logger })),
  };
}

/** Chat completion on a Foundry deployment (Azure OpenAI v1 API). */
export function createChat({ openai, deployment }) {
  return async ({ messages, maxTokens }) => {
    // max_completion_tokens (not max_tokens) works for both GPT-4.x and reasoning models such as gpt-5 / o-series.
    // No temperature: reasoning models reject it.
    const res = await openai.chat.completions.create({
      model: deployment,
      messages,
      max_completion_tokens: maxTokens,
    });
    const choice = res.choices[0];
    if (choice?.finish_reason === 'content_filter') {
      return { text: 'I cannot answer that question. Please rephrase it.', usage: res.usage };
    }
    return { text: choice?.message?.content ?? '', usage: res.usage };
  };
}
