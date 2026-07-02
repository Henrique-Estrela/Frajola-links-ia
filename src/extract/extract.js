import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { URL } from 'node:url';

const COMMON_HEADERS = {
  'User-Agent': 'Frajola-Links-IA/1.0 (+https://github.com)',
};

function parseDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function isHomepagePath(pathname) {
  const normalized = pathname.toLowerCase();
  return ['/', '', '/index.html', '/index.htm', '/home', '/home/'].includes(normalized);
}

function buildTextContent(dom, article) {
  const metaDescription =
    dom.window.document.querySelector('meta[name="description"]')?.content?.trim() ||
    dom.window.document.querySelector('meta[property="og:description"]')?.content?.trim() ||
    dom.window.document.querySelector('meta[name="twitter:description"]')?.content?.trim() ||
    '';

  const pageTitle =
    (article?.title || dom.window.document.querySelector('title')?.textContent || '').trim();

  const articleText = (article?.textContent || '').trim();
  const paragraphs = Array.from(dom.window.document.querySelectorAll('p'))
    .map((p) => p.textContent?.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(' ')
    .trim();

  const summary = [metaDescription, paragraphs, articleText.slice(0, 1000)]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    title: pageTitle,
    text: articleText,
    summary,
  };
}

function createAbortController(timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return { controller, timer };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const { controller, timer } = createAbortController(timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function extractContent(sourceUrl) {
  if (!sourceUrl || typeof sourceUrl !== 'string') {
    throw new Error('URL de entrada ausente ou inválida.');
  }

  const domain = parseDomain(sourceUrl);
  if (!domain) {
    throw new Error('URL inválida. Informe um endereço completo com http:// ou https://.');
  }

  try {
    const response = await fetchWithTimeout(sourceUrl, { headers: COMMON_HEADERS }, 15000);
    if (!response.ok) {
      throw new Error(`Falha ao baixar a página: ${response.status}`);
    }

    const html = await response.text();
    const dom = new JSDOM(html, { url: sourceUrl });
    const article = new Readability(dom.window.document).parse();
    const { title, text, summary } = buildTextContent(dom, article);

    if ((text && text.length > 150) || summary.length > 50) {
      return {
        titulo: title || domain,
        texto: text || summary,
        dominio: domain,
        isHomepage: isHomepagePath(new URL(sourceUrl).pathname),
      };
    }

    return await extractWithJina(sourceUrl, domain);
  } catch (error) {
    return await extractWithJina(sourceUrl, domain, error);
  }
}

async function extractWithJina(sourceUrl, domain, originalError) {
  try {
    const cleanedUrl = sourceUrl.replace(/^https?:\/\//, '');
    const jinaUrl = `https://r.jina.ai/http://${cleanedUrl}`;
    const response = await fetchWithTimeout(jinaUrl, { headers: COMMON_HEADERS }, 15000);
    if (!response.ok) {
      throw new Error(`Fallback Jina falhou: ${response.status}`);
    }

    const markdown = await response.text();
    const texto = markdown.replace(/\s+/g, ' ').trim();
    if (texto.length < 100) {
      throw new Error('Fallback Jina retornou conteúdo insuficiente.');
    }

    return {
      titulo: domain,
      texto,
      dominio: domain,
      isHomepage: isHomepagePath(new URL(sourceUrl).pathname),
    };
  } catch (fallbackError) {
    const message = originalError
      ? `${originalError.message}; fallback Jina também falhou: ${fallbackError.message}`
      : `Fallback Jina falhou: ${fallbackError.message}`;
    throw new Error(`Não foi possível extrair o conteúdo da URL. ${message}`);
  }
}
