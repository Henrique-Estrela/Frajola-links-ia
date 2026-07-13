import { extractContent } from '../extract/extract.js';
import { analyzeSite } from '../llm/profile.js';
import { searchByQueries } from '../search/search.js';
import { filterCandidates } from '../filter/heuristic.js';
import { filterProducts } from '../filter/productFilter.js';
import { embedFromProfile, warmUpEmbedding } from '../embedding/embedding.js';
import { rankCandidates } from '../ranking/ranking.js';
import { generateReasons } from '../llm/reason.js';
import { getSearchCache, setSearchCache } from '../cache/searchCache.js';

function getCommonText(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9\s]+/g, ' ');
}

function getSurfaceScore(originalProfile, candidate) {
  const source = [
    originalProfile.product,
    originalProfile.category,
    originalProfile.subcategory,
    originalProfile.audience,
    originalProfile.summary,
    ...(Array.isArray(originalProfile.keywords) ? originalProfile.keywords : []),
  ]
    .map(getCommonText)
    .join(' ');
  const target = [candidate.title, candidate.snippet, candidate.description].map(getCommonText).join(' ');
  const sourceWords = new Set(source.split(/\s+/).filter(Boolean));
  const targetWords = new Set(target.split(/\s+/).filter(Boolean));
  const overlap = [...targetWords].reduce((count, word) => (sourceWords.has(word) ? count + 1 : count), 0);
  return overlap + Math.min(target.length / 180, 4);
}

function selectCandidatesToAnalyze(candidates, originalProfile, maxCandidates = 8) {
  if (!Array.isArray(candidates) || candidates.length <= maxCandidates) {
    return candidates;
  }

  return [...candidates]
    .map((candidate) => ({
      candidate,
      score: getSurfaceScore(originalProfile, candidate),
      snippetLength: String(candidate.snippet || '').length,
    }))
    .sort((a, b) => b.score - a.score || b.snippetLength - a.snippetLength)
    .slice(0, maxCandidates)
    .map((item) => item.candidate);
}

function rankFallbackCandidates(originalProfile, candidates, maxItems = 5) {
  return [...candidates]
    .map((candidate) => ({
      ...candidate,
      score: getSurfaceScore(originalProfile, candidate),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxItems)
    .map((candidate) => ({
      ...candidate,
      score: Math.min(candidate.score / 10, 1),
    }));
}

function buildRecommendationResult(originalProfile, recomendacoes) {
  return {
    original: {
      product: originalProfile.product,
      category: originalProfile.category,
      summary: originalProfile.summary,
      audience: originalProfile.audience,
      purpose: originalProfile.purpose,
    },
    recomendacoes,
  };
}

export async function recommend(url) {
  const cachedResponse = await getSearchCache(url);
  if (cachedResponse) {
    return cachedResponse;
  }

  const extracted = await extractContent(url);
  const originalProfile = await analyzeSite(extracted, { withSearchQueries: true });
  const searchQueries = (originalProfile.search_queries || []).slice(0, 5);
  if (searchQueries.length === 0) {
    throw new Error('O Gemini não retornou consultas de busca para concorrentes.');
  }

  const rawCandidates = await searchByQueries(searchQueries);
  let candidatesHeuristic = filterCandidates(rawCandidates, url);
  if (candidatesHeuristic.length === 0) {
    candidatesHeuristic = filterCandidates(rawCandidates, url, { allowListicle: true, minSnippetLength: 20 });
  }
  if (candidatesHeuristic.length === 0 && rawCandidates.length > 0) {
    candidatesHeuristic = rawCandidates.slice(0, 8);
  }
  if (candidatesHeuristic.length === 0) {
    throw new Error('Nenhum candidato passou pelo filtro heurístico.');
  }

  const candidatesToAnalyze = selectCandidatesToAnalyze(candidatesHeuristic, originalProfile, 5);
  const filteredProducts = await filterProducts(candidatesToAnalyze);
  if (filteredProducts.length === 0) {
    const fallbackCandidates = rankFallbackCandidates(originalProfile, candidatesHeuristic, 5);
    if (fallbackCandidates.length > 0) {
      const recomendacoes = fallbackCandidates.map((item) => ({
        title: item.title,
        url: item.url,
        description: item.description || item.snippet || '',
        category: item.domain,
        subcategory: '',
        similarity: Number((item.score * 100).toFixed(1)),
        reason: 'Substituto direto estimado por similaridade de texto.',
      }));

      const result = buildRecommendationResult(originalProfile, recomendacoes);

      await setSearchCache(url, result);
      return result;
    }

    throw new Error('Nenhum candidato product passou pelo filtro.');
  }

  await warmUpEmbedding();
  const originalEmbedding = await embedFromProfile(originalProfile);
  const ranked = rankCandidates(originalProfile, originalEmbedding, filteredProducts);
  if (ranked.length === 0) {
    const fallbackCandidates = rankFallbackCandidates(originalProfile, filteredProducts.length > 0 ? filteredProducts : candidatesHeuristic, 5);
    if (fallbackCandidates.length > 0) {
      const fallbackRecomendacoes = fallbackCandidates.map((item) => ({
        title: item.title,
        url: item.url,
        description: item.description || item.snippet || '',
        category: item.perfil?.category || item.domain,
        subcategory: item.perfil?.subcategory || '',
        similarity: Number((item.score * 100).toFixed(1)),
        reason: 'Substituto direto estimado por similaridade de texto.',
      }));

      const result = buildRecommendationResult(originalProfile, fallbackRecomendacoes);
      await setSearchCache(url, result);
      return result;
    }

    throw new Error('Nenhum candidato obteve score mínimo suficiente.');
  }

  const reasons = await generateReasons(originalProfile, ranked);
  const reasonsByUrl = new Map(reasons.map((item) => [item.url, item.reason]));

  const recomendacoes = ranked.map((item) => ({
    title: item.title,
    url: item.url,
    description: item.description || item.snippet || '',
    category: item.perfil.category,
    subcategory: item.perfil.subcategory,
    similarity: Number((item.score * 100).toFixed(1)),
    reason: reasonsByUrl.get(item.url) || 'Substituto direto com perfil de produto similar.',
  }));

  const result = buildRecommendationResult(originalProfile, recomendacoes);

  await setSearchCache(url, result);
  return result;
}
