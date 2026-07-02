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

export async function extractPageContent(sourceUrl) {
  if (!sourceUrl) {
    throw new Error('URL de entrada ausente');
  }

  const domain = parseDomain(sourceUrl);
  if (!domain) {
    throw new Error('URL inválida');
  }

  try {
    const response = await fetch(sourceUrl, { headers: COMMON_HEADERS, timeout: 15000 });
    if (!response.ok) {
      throw new Error(`Falha ao baixar a página: ${response.status}`);
    }

    const html = await response.text();
    const dom = new JSDOM(html, { url: sourceUrl });
    const article = new Readability(dom.window.document).parse();

    const metaDescription =
      dom.window.document.querySelector('meta[name="description"]')?.content?.trim() ||
      dom.window.document.querySelector('meta[property="og:description"]')?.content?.trim() ||
      dom.window.document.querySelector('meta[name="twitter:description"]')?.content?.trim() ||
      '';

    const pageTitle = (article?.title || dom.window.document.querySelector('title')?.textContent || domain).trim();
    const articleText = article?.textContent?.trim() || '';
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

    const pathname = new URL(sourceUrl).pathname;
    const isHomepage = ['/', '', '/index.html', '/index.htm', '/home', '/home/'].includes(pathname.toLowerCase());

    if ((articleText && articleText.length > 150) || summary.length > 50) {
      return {
        titulo: pageTitle || domain,
        texto: articleText || summary,
        descricao: summary || pageTitle,
        dominio: domain,
        isHomepage,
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
    const response = await fetch(jinaUrl, { headers: COMMON_HEADERS, timeout: 15000 });
    if (!response.ok) {
      throw new Error(`Fallback Jina falhou: ${response.status}`);
    }

    const markdown = await response.text();
    const texto = markdown.replace(/\s+/g, ' ').trim();
    if (texto.length < 100) {
      throw new Error('Fallback Jina retornou conteúdo insuficiente');
    }

    return {
      titulo: domain,
      texto,
      descricao: texto.slice(0, 500),
      dominio: domain,
    };
  } catch (fallbackError) {
    const message = originalError ? `${originalError.message}; fallback Jina também falhou: ${fallbackError.message}` : `Fallback Jina falhou: ${fallbackError.message}`;
    throw new Error(`Não foi possível extrair o conteúdo da URL. ${message}`);
  }
}
