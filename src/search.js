import { URL } from 'node:url';

const TAVILY_ENDPOINT = 'https://api.tavily.com/search';

function parseDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function getOrigin(url) {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

function normalizeCandidates(items, originalDomain) {
  const seenDomains = new Set();
  return items
    .map((item) => {
      const origin = getOrigin(item.url);
      return {
        titulo: item.title?.trim() || origin,
        url: origin,
        snippet: item.snippet?.trim() || item.description?.trim() || '',
        descricao: item.snippet?.trim() || item.description?.trim() || item.title?.trim() || origin,
        dominio: parseDomain(origin),
      };
    })
    .filter((item) => item.url && item.dominio && item.dominio !== originalDomain)
    .filter((item) => {
      if (seenDomains.has(item.dominio)) {
        return false;
      }
      seenDomains.add(item.dominio);
      return true;
    });
}

export async function fetchCandidates(query, originalUrl) {
  if (!query) {
    throw new Error('Query de busca não pode ser vazia');
  }

  const response = await fetch(TAVILY_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.TAVILY_API_KEY || ''}`,
    },
    body: JSON.stringify({
      query,
      search_depth: 'basic',
      size: 12,
    }),
    timeout: 15000,
  });

  if (!response.ok) {
    throw new Error(`Tavily retornou status ${response.status}`);
  }

  const data = await response.json();
  if (!data || !Array.isArray(data.results)) {
    throw new Error('Resposta inesperada da Tavily');
  }

  const originalDomain = parseDomain(originalUrl);
  const candidates = normalizeCandidates(data.results, originalDomain);
  if (candidates.length === 0) {
    throw new Error('Nenhum candidato relevante encontrado na busca');
  }

  return candidates.slice(0, 12);
}
