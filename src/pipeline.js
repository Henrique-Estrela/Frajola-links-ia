import { extractPageContent } from './extract.js';
import { fetchCandidates } from './search.js';
import { rankBySimilarity } from './embeddings.js';
import { getCache, setCache } from './cache.js';

function buildSearchQuery(page) {
  const base = [page.titulo, page.descricao || page.texto, page.dominio].filter(Boolean).join(' ');
  const stopwords = new Set(['de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'para', 'por', 'com', 'um', 'uma', 'e', 'o', 'a', 'os', 'as', 'que', 'como', 'se', 'mais', 'não', 'sobre', 'site', 'sites', 'página', 'artigo']);
  const tokens = base
    .toLowerCase()
    .replace(/[^a-zà-ú0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 3 && !stopwords.has(token));

  const frequency = tokens.reduce((acc, token) => {
    acc[token] = (acc[token] || 0) + 1;
    return acc;
  }, {});

  const best = Object.entries(frequency)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8)
    .map(([token]) => token);

  const homepageExtras = page.isHomepage ? ['plataforma', 'serviço', 'e-commerce', 'site oficial', 'loja online'] : [];
  const query = [`site semelhante a`, page.dominio, page.titulo, ...(page.isHomepage ? ['plataforma', 'serviço', 'site oficial'] : []), ...best]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    query: query.length > 0 ? query : page.dominio || page.titulo,
    keywords: page.isHomepage ? ['plataforma', 'serviço', 'site oficial'] : best.slice(0, 4),
  };
}

export async function recommend(url) {
  const cached = await getCache(url);
  if (cached) {
    return cached;
  }

  const page = await extractPageContent(url);
  const { query, keywords } = buildSearchQuery(page);
  const candidates = await fetchCandidates(query, url);
  const results = await rankBySimilarity(`${page.titulo}\n${page.texto}`, candidates);

  const recomendacoes = results.map((item) => ({
    titulo: item.titulo,
    url: item.url,
    mini_descricao: item.descricao,
    similaridade: item.similaridade,
    motivo: keywords.length > 0
      ? `Site similar baseado em: ${keywords.join(', ')}.`
      : 'Site similar por propósito e conteúdo.',
  }));

  const payload = {
    original: {
      titulo: page.titulo,
      url,
    },
    recomendacoes,
  };

  await setCache(url, payload);
  return payload;
}
