import { cosineSimilarity } from '../embedding/embedding.js';

const THRESHOLD = Number(process.env.SIMILARITY_THRESHOLD || 0.5);

function jaccardSimilarity(setA, setB) {
  const a = new Set(setA || []);
  const b = new Set(setB || []);
  const intersection = [...a].filter((item) => b.has(item)).length;
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : intersection / union;
}

function normalizeText(value) {
  return String(value || '').trim().toLowerCase();
}

function areAudiencesSimilar(audienceA, audienceB) {
  if (!audienceA || !audienceB) return false;
  const normalizedA = normalizeText(audienceA);
  const normalizedB = normalizeText(audienceB);
  return normalizedA === normalizedB || normalizedA.includes(normalizedB) || normalizedB.includes(normalizedA);
}

export function scoreCandidate(originalProfile, candidateProfile, originalEmbedding, candidateEmbedding) {
  if (!candidateProfile?.is_product) return null;
  const base = cosineSimilarity(originalEmbedding, candidateEmbedding);
  let score = base;

  if (normalizeText(originalProfile.category) && normalizeText(candidateProfile.category) && normalizeText(originalProfile.category) === normalizeText(candidateProfile.category)) {
    score += 0.05;
  }

  if (areAudiencesSimilar(originalProfile.audience, candidateProfile.audience)) {
    score += 0.03;
  }

  const keywordScore = jaccardSimilarity(originalProfile.keywords, candidateProfile.keywords);
  if (keywordScore > 0.2) {
    score += 0.03;
  }

  if (normalizeText(originalProfile.category) && normalizeText(candidateProfile.category) && normalizeText(originalProfile.category) === normalizeText(candidateProfile.category)) {
    if (normalizeText(originalProfile.subcategory) && normalizeText(candidateProfile.subcategory) && normalizeText(originalProfile.subcategory) !== normalizeText(candidateProfile.subcategory)) {
      score -= 0.15;
    }
  }

  return Math.min(Math.max(score, 0), 1);
}

export function rankCandidates(originalProfile, originalEmbedding, candidates) {
  const scored = candidates
    .map((candidate) => {
      if (!candidate.perfil || !candidate.embedding) return null;
      const score = scoreCandidate(originalProfile, candidate.perfil, originalEmbedding, candidate.embedding);
      return score !== null ? { ...candidate, score } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  if (scored.length === 0) {
    return [];
  }

  const aboveThreshold = scored.filter((candidate) => candidate.score >= THRESHOLD);
  return aboveThreshold.length > 0 ? aboveThreshold : scored;
}
