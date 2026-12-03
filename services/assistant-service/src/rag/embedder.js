// Embeddings from an Azure AI Foundry embedding deployment (e.g. text-embedding-3-small).
const BATCH_SIZE = 16;

export function createEmbedder({ openai, deployment, dimensions }) {
  async function embedMany(texts) {
    const vectors = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const res = await openai.embeddings.create({ model: deployment, input: texts.slice(i, i + BATCH_SIZE), dimensions });
      // One item per input; `index` is its position in the batch.
      for (const item of [...res.data].sort((a, b) => a.index - b.index)) vectors.push(item.embedding);
    }
    return vectors;
  }
  return {
    embedMany,
    embed: async (text) => (await embedMany([text]))[0],
  };
}
