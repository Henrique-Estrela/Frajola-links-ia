import { pipeline } from '@xenova/transformers';

let embedPipeline;

async function getEmbedPipeline() {
  if (!embedPipeline) {
    embedPipeline = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
  }
  return embedPipeline;
}

function averageVector(vector) {
  if (!Array.isArray(vector) || vector.length === 0) {
    return [];
  }
  if (Array.isArray(vector[0])) {
    const sum = vector[0].slice();
    for (let i = 1; i < vector.length; i++) {
      for (let j = 0; j < sum.length; j++) {
        sum[j] += vector[i][j];
      }
    }
    return sum.map((value) => value / vector.length);
  }
  return vector;
}

function cosineSimilarity(a, b) {
  const dot = a.reduce((acc, value, index) => acc + value * b[index], 0);
  const normA = Math.sqrt(a.reduce((acc, value) => acc + value * value, 0));
  const normB = Math.sqrt(b.reduce((acc, value) => acc + value * value, 0));
  if (!normA || !normB) {
    return 0;
  }
  return dot / (normA * normB);
}

export async function warmUpEmbedding() {
  await getEmbedPipeline();
}

export async function computeEmbedding(text) {
  const extractor = await getEmbedPipeline();
  const result = await extractor(text, { truncation: true });
  return averageVector(result);
}

export async function computeEmbeddings(texts) {
  const extractor = await getEmbedPipeline();
  const results = await extractor(texts, { truncation: true });
  if (!Array.isArray(results)) {
    return [averageVector(results)];
  }
  return results.map(averageVector);
}

export async function rankBySimilarity(originalText, candidates) {
  const originalEmbedding = (await computeEmbeddings([originalText]))[0];
  const candidateTexts = candidates.map((candidate) => `${candidate.titulo}\n${candidate.descricao}`.slice(0, 1600));
  const candidateEmbeddings = await computeEmbeddings(candidateTexts);

  return candidates
    .map((candidate, index) => {
      const similarity = cosineSimilarity(originalEmbedding, candidateEmbeddings[index] || []);
      return {
        ...candidate,
        similaridade: Number((similarity * 100).toFixed(1)),
      };
    })
    .sort((a, b) => b.similaridade - a.similaridade)
    .slice(0, 5);
}
