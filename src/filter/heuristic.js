import { URL } from 'node:url';

const BLACKLIST_DOMAINS = new Set([
  'youtube.com',
  'play.google.com',
  'apps.apple.com',
  'reddit.com',
  'medium.com',
  'wikipedia.org',
  'g2.com',
  'capterra.com',
  'trustpilot.com',
]);

const LISTICLE_PATTERN = /best|top\s?\d+|alternatives?|vs\.?|review|comparison|comparativo|comparação|melhores/i;
const MIN_SNIPPET_LENGTH = 40;
const MAX_CANDIDATES = 20;

function parseDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function normalizeUrl(url) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function filterCandidates(candidates, originalUrl, options = {}) {
  const originalDomain = parseDomain(originalUrl);
  const seen = new Set();
  const filtered = [];
  const minSnippetLength = Number.isFinite(options.minSnippetLength) ? options.minSnippetLength : MIN_SNIPPET_LENGTH;
  const allowListicle = Boolean(options.allowListicle);
  const allowBlacklist = Boolean(options.allowBlacklist);
  const allowSameDomain = Boolean(options.allowSameDomain);

  for (const item of candidates) {
    if (!item?.url || !item?.domain) continue;

    const url = normalizeUrl(item.url);
    if (!url) continue;

    if (!allowSameDomain && item.domain === originalDomain) continue;
    if (!allowBlacklist && BLACKLIST_DOMAINS.has(item.domain)) continue;
    if (!allowListicle && (LISTICLE_PATTERN.test(item.title) || LISTICLE_PATTERN.test(item.url))) continue;
    if (typeof item.snippet !== 'string' || item.snippet.trim().length < minSnippetLength) continue;

    if (seen.has(item.domain)) continue;
    seen.add(item.domain);
    filtered.push({ ...item, url, title: item.title, description: item.description, snippet: item.snippet });

    if (filtered.length >= MAX_CANDIDATES) {
      break;
    }
  }

  return filtered;
}
