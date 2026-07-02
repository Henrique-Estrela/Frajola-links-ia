import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE_FILE = process.env.CACHE_DB_PATH || './cache.csv';
const EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000;

function resolveCachePath() {
  const baseDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(baseDir, '..', CACHE_FILE);
}

function escapeCsv(value) {
  const text = String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      fields.push(current);
      current = '';
    } else {
      current += char;
    }
  }

  if (current.length > 0 || line.endsWith(',')) {
    fields.push(current);
  }
  return fields;
}

async function loadCache() {
  try {
    const filePath = resolveCachePath();
    const content = await fs.readFile(filePath, 'utf-8');
    if (filePath.endsWith('.csv')) {
      const rows = content.split(/\r?\n/).filter(Boolean);
      const cache = {};
      for (let i = 1; i < rows.length; i += 1) {
        const [key, url, createdAt, payloadText] = parseCsvLine(rows[i]);
        if (!key || !createdAt || !payloadText) continue;
        try {
          cache[key] = {
            url,
            created_at: Number(createdAt),
            payload: JSON.parse(payloadText),
          };
        } catch {
          continue;
        }
      }
      return cache;
    }
    return JSON.parse(content || '{}');
  } catch {
    return {};
  }
}

async function saveCache(data) {
  const filePath = resolveCachePath();
  if (filePath.endsWith('.csv')) {
    const header = 'key,url,created_at,payload';
    const lines = [header];
    for (const [key, row] of Object.entries(data)) {
      const payload = JSON.stringify(row.payload).replace(/\n/g, '\\n');
      lines.push(`${escapeCsv(key)},${escapeCsv(row.url || '')},${escapeCsv(row.created_at)},${escapeCsv(payload)}`);
    }
    await fs.writeFile(filePath, lines.join('\n'), 'utf-8');
    return;
  }

  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function makeKey(url) {
  return createHash('sha256').update(url).digest('hex');
}

export async function getCache(url) {
  const key = makeKey(url);
  const cache = await loadCache();
  const row = cache[key];
  if (!row) {
    return null;
  }

  if (Date.now() - row.created_at > EXPIRATION_MS) {
    delete cache[key];
    await saveCache(cache);
    return null;
  }

  return row.payload;
}

export async function setCache(url, payload) {
  const key = makeKey(url);
  const cache = await loadCache();
  cache[key] = { url, payload, created_at: Date.now() };
  await saveCache(cache);
}
