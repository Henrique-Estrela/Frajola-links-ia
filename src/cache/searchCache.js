import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE_PATH = process.env.SEARCH_CACHE_DB_PATH || './cache-search.json';
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

export async function getSearchCache(url) {
  const cache = await loadCache();
  const row = cache[url];
  if (!row) return null;
  if (isExpired(row.created_at)) {
    delete cache[url];
    await saveCache(cache);
    return null;
  }

  try {
    return row.response;
  } catch {
    delete cache[url];
    await saveCache(cache);
    return null;
  }
}

export async function setSearchCache(url, response) {
  const cache = await loadCache();
  cache[url] = {
    response,
    created_at: Date.now(),
  };
  await saveCache(cache);
}
