import { pipeline } from '@xenova/transformers';

const MODEL_NAME = 'Xenova/all-MiniLM-L6-v2';
let embedder = null;

function normalizeText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

export async function warmUpEmbedding() {
  if (embedder) return;
  embedder = await pipeline('feature-extraction', MODEL_NAME);
}

function buildProfileText(perfil) {
  return [perfil.category, perfil.subcategory, perfil.purpose, perfil.problem_solved, perfil.summary, ...(perfil.features || []), ...(perfil.keywords || [])]
    .filter(Boolean)
    .map(normalizeText)
    .join(' ');
}

export async function embedFromProfile(perfil) {
  await warmUpEmbedding();
  const text = buildProfileText(perfil);
  const result = await embedder(text, { pooling: 'mean' });
  return Array.isArray(result) ? result.flat() : result;
}

export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i += 1) {
    const a = Number(vecA[i]) || 0;
    const b = Number(vecB[i]) || 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
