import { analyzeSite } from '../llm/profile.js';
import { getCandidateProfile, setCandidateProfile } from '../cache/candidateCache.js';
import { embedFromProfile } from '../embedding/embedding.js';

function normalizeText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function estimateLocalProfile(candidate) {
  const title = normalizeText(candidate.title || candidate.domain || 'produto online');
  const summary = normalizeText(candidate.snippet || candidate.description || `Página do site ${candidate.domain}`);
  const keywords = Array.from(
    new Set(
      summary
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, ' ')
        .split(/\s+/)
        .filter((word) => word.length > 3 && !['para', 'com', 'sem', 'sobre', 'pelo', 'essa', 'esta', 'que', 'para'].includes(word)),
    ),
  ).slice(0, 5);

  return {
    is_product: true,
    product: title,
    category: candidate.domain ? `produto/serviço de ${candidate.domain}` : 'produto online',
    subcategory: 'serviço online',
    purpose: summary.slice(0, 120) || 'Descrição do serviço',
    problem_solved: `Ajuda usuários a ${summary.slice(0, 120)}`,
    audience: 'usuários interessados no serviço',
    features: keywords.slice(0, 4),
    keywords,
    known_competitors: [],
    summary: summary.slice(0, 240),
  };
}

async function analyzeCandidatesBatch(candidates) {
  const input = candidates.map((candidate) => ({
    titulo: candidate.title,
    texto: candidate.snippet || candidate.description || '',
    dominio: candidate.domain,
  }));

  try {
    const profiles = await analyzeSite(input, { withSearchQueries: false });
    if (!Array.isArray(profiles) || profiles.length !== input.length) {
      throw new Error('Batch de perfis retornou tamanho diferente do esperado.');
    }
    return profiles;
  } catch (error) {
    console.warn('Batch analyzeSite falhou, tentando individualmente:', error.message);
    const profiles = [];

    for (const candidate of candidates) {
      try {
        const profile = await analyzeSite(
          [{
            titulo: candidate.title,
            texto: candidate.snippet || candidate.description || '',
            dominio: candidate.domain,
          }],
          { withSearchQueries: false },
        );

        profiles.push(Array.isArray(profile) ? profile[0] : profile);
      } catch (individualError) {
        console.warn(`Análise individual falhou para ${candidate.url}:`, individualError.message);
        profiles.push(null);
      }
    }

    return profiles;
  }
}

export async function filterProducts(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return [];
  }

  const cached = [];
  const toAnalyze = [];

  for (const candidate of candidates) {
    const existing = await getCandidateProfile(candidate.url);
    if (existing) {
      cached.push({ ...candidate, perfil: existing.profile, embedding: existing.embedding });
      continue;
    }

    toAnalyze.push(candidate);
  }

  if (toAnalyze.length > 0) {
    const profiles = await analyzeCandidatesBatch(toAnalyze);

    for (let i = 0; i < toAnalyze.length; i += 1) {
      const candidate = toAnalyze[i];
      let perfil = profiles[i];
      if (!perfil || perfil.is_product === false) {
        perfil = estimateLocalProfile(candidate);
      }

      const embedding = await embedFromProfile(perfil);
      await setCandidateProfile(candidate.url, candidate.domain, perfil, embedding);
      cached.push({ ...candidate, perfil, embedding });
    }
  }

  return cached;
}
