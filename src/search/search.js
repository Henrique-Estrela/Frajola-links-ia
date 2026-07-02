import { URL } from 'node:url';

const TAVILY_ENDPOINT = 'https://api.tavily.com/search';
const DEFAULT_SEARCH_DEPTH = 'basic';
const MAX_RESULTS_PER_QUERY = 10;

function parseDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function normalizeOrigin(url) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function normalizeResult(item) {
  const origin = normalizeOrigin(item.url || item.link || '');
  return {
    url: origin,
    title: String(item.title || item.name || origin || '').trim(),
    snippet: String(item.snippet || item.description || item.summary || '').trim(),
    description: String(item.description || item.snippet || item.summary || item.title || '').trim(),
    domain: parseDomain(origin),
  };
}

import { getQueryCache, setQueryCache } from '../cache/queryCache.js';

async function fetchTavily(query) {
  const cached = await getQueryCache(query);
  if (cached) {
    return cached;
  }

  const response = await fetch(TAVILY_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.TAVILY_API_KEY || ''}`,
    },
    body: JSON.stringify({
      query,
      search_depth: DEFAULT_SEARCH_DEPTH,
      max_results: MAX_RESULTS_PER_QUERY,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Tavily retornou status ${response.status}: ${body}`);
  }

  const data = await response.json();
  if (!data || !Array.isArray(data.results)) {
    throw new Error('Resposta inesperada da Tavily.');
  }

  const normalized = data.results.map(normalizeResult).filter((item) => item.url && item.domain);
  await setQueryCache(query, normalized);
  return normalized;
}

export async function searchByQueries(searchQueries) {
  if (!Array.isArray(searchQueries) || searchQueries.length === 0) {
    throw new Error('Nenhuma query de busca fornecida.');
  }

  const results = [];
  const seenUrls = new Set();

  await Promise.all(searchQueries.map(async (query) => {
    try {
      const items = await fetchTavily(query);
      for (const item of items) {
        if (!item.url || seenUrls.has(item.url)) continue;
        seenUrls.add(item.url);
        results.push(item);
      }
    } catch {
      // Ignora queries que falham individualmente e continua com as demais.
    }
  }));

  return results;
}
