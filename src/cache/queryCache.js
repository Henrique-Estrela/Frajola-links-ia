import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE_PATH = process.env.QUERY_CACHE_DB_PATH || './cache-query.json';
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

const cacheFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', CACHE_PATH);

async function ensureCacheFile() {
  try {
    await fs.access(cacheFile);
  } catch {
    await fs.writeFile(cacheFile, JSON.stringify({}), 'utf-8');
  }
}

async function loadCache() {
  await ensureCacheFile();
  try {
    const content = await fs.readFile(cacheFile, 'utf-8');
    return JSON.parse(content || '{}');
  } catch {
    return {};
  }
}

async function saveCache(cache) {
  await fs.writeFile(cacheFile, JSON.stringify(cache, null, 2), 'utf-8');
}

function isExpired(createdAt) {
  return Date.now() - createdAt > TTL_MS;
}

export async function getQueryCache(query) {
  if (!query) return null;
  const cache = await loadCache();
  const row = cache[query];
  if (!row || !row.results) return null;
  if (isExpired(row.created_at)) {
    delete cache[query];
    await saveCache(cache);
    return null;
  }

  return row.results;
}

export async function setQueryCache(query, results) {
  if (!query) return;
  const cache = await loadCache();
  cache[query] = {
    results,
    created_at: Date.now(),
  };
  await saveCache(cache);
}
