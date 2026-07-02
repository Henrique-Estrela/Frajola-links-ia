import { URL } from 'node:url';

// const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
// const CUSTOM_GEMINI_ENDPOINT = process.env.GEMINI_API_ENDPOINT?.trim() || '';
// const DEFAULT_GEMINI_ENDPOINTS = [
//   `https://generativelanguage.googleapis.com/v1beta2/models/${GEMINI_MODEL}:generate`,
//   `https://generativelanguage.googleapis.com/v1/models/${GEMINI_MODEL}:generate`,
// ];

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
const CUSTOM_GEMINI_ENDPOINT = process.env.GEMINI_API_ENDPOINT?.trim() || '';
const DEFAULT_GEMINI_ENDPOINTS = [
  `https://generativelanguage.googleapis.com/v1beta2/models/${GEMINI_MODEL}:generate`,
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
  `https://generativelanguage.googleapis.com/v1beta2/models/${GEMINI_MODEL}:generateContent`,
];

function getGeminiEndpoints() {
  if (CUSTOM_GEMINI_ENDPOINT) {
    return [CUSTOM_GEMINI_ENDPOINT];
  }
  return DEFAULT_GEMINI_ENDPOINTS;
}

function normalizaTexto(text) {
  return String(text || '').trim().replace(/\s+/g, ' ');
}

function getGeminiApiKey() {
  return process.env.GEMINI_API_KEY;
}

function buildGeminiRequest(prompt, maxOutputTokens, endpoint) {
  const key = getGeminiApiKey();
  if (!key) {
    throw new Error('GEMINI_API_KEY não configurado.');
  }

  const url = endpoint.includes('?')
    ? `${endpoint}&key=${encodeURIComponent(key)}`
    : `${endpoint}?key=${encodeURIComponent(key)}`;

  const body = endpoint.includes(':generateContent')
    ? {
      contents: [
        {
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens,
      },
    }
    : {
      prompt: {
        text: prompt,
      },
      temperature: 0,
      maxOutputTokens,
    };

  return {
    url,
    options: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
  };
}

function extractGeminiText(data) {
  return data?.candidates?.[0]?.content?.parts?.[0]?.text ||
    data?.candidates?.[0]?.output ||
    data?.output_text ||
    data?.choices?.[0]?.message?.content ||
    data?.choices?.[0]?.text;
}

function estimateProfile(payload, withSearchQueries) {
  const title = payload.title || payload.domain || 'produto online';
  const summary = payload.text || `Página do site ${payload.domain}`;
  const keywords = Array.from(new Set(
    `${title} ${summary}`
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 3 && !['para', 'com', 'sem', 'sobre', 'pelo', 'essa', 'essa', 'esta', 'esta', 'que'].includes(word))
  )).slice(0, 6);

  const profile = {
    is_product: true,
    product: title,
    category: payload.domain ? `produto/serviço de ${payload.domain}` : 'produto online',
    subcategory: 'serviço online',
    purpose: summary.slice(0, 120),
    problem_solved: `Ajuda usuários a ${summary.slice(0, 120)}`,
    audience: 'usuários interessados no serviço',
    features: keywords.slice(0, 4),
    keywords,
    known_competitors: [],
    summary: summary.slice(0, 240),
  };

  if (withSearchQueries) {
    profile.search_queries = [
      `${title} alternativa`,
      `${title} service`,
      `sites like ${title}`,
      `${payload.domain} competitor`,
      `melhor alternativa a ${title}`,
    ];
  }

  return profile;
}

async function fetchGemini(prompt, maxOutputTokens) {
  const endpoints = getGeminiEndpoints();
  let lastError = null;

  for (const endpoint of endpoints) {
    const { url, options } = buildGeminiRequest(prompt, maxOutputTokens, endpoint);
    const response = await fetch(url, options);
    if (response.ok) return response;

    const body = await response.text();
    lastError = { status: response.status, body, url };
    // Continue trying other compatible endpoints when the current one is unavailable or rate-limited.
    if ([401, 403].includes(response.status)) break;
  }

  const info = lastError ? `${lastError.status} ${lastError.body} (tentado: ${lastError.url})` : 'sem resposta';
  throw new Error(`Falha ao chamar Gemini: ${info}`);
}

function buildPrompt(payloads, withSearchQueries) {
  const header = [`Você é um classificador de produtos e serviços online.`,
    `Receba um conjunto de páginas e retorne sempre JSON válido, sem explicações extras.`,
    `Não inclua nenhuma pontuação de similaridade: apenas descreva o produto/serviço.`,
    `Se for um artigo, review, comparação, diretório ou página que apenas fala sobre produtos, defina is_product como false.`,
    `Caso contrário, preencha o perfil do site como um produto ou serviço.`,
    '',
    `Formato de saída por item:`,
    `{
  "is_product": true,
  "product": "nome do produto/serviço",
  "category": "categoria ampla, ex: assistente de IA",
  "subcategory": "categoria específica, ex: chatbot conversacional baseado em LLM",
  "purpose": "o que o produto faz, em uma frase",
  "problem_solved": "que problema do usuário ele resolve",
  "audience": "público-alvo principal",
  "features": ["funcionalidade 1", "funcionalidade 2"],
  "keywords": ["palavra-chave 1", "palavra-chave 2"],
  "known_competitors": ["nome de concorrente conhecido, se o modelo souber"],
  "summary": "resumo curto, 1-2 frases",
  "search_queries": ["consulta 1", "consulta 2"]
}`,
    '',
    `Se withSearchQueries for true, inclua também o campo search_queries com 5 a 8 buscas em inglês e português para achar concorrentes diretos.`,
    `Os itens devem ser entregues na mesma ordem do input.`,
    `Retorne um único array JSON se houver mais de um item, ou um único objeto JSON se for um item só.`,
    ''];

  const entries = payloads.map((payload, index) => {
    return [`ITEM ${index + 1}:`,
      `title: ${normalizaTexto(payload.title) || 'N/A'}`,
      `domain: ${normalizaTexto(payload.domain) || 'N/A'}`,
      `text: ${normalizaTexto(payload.text) || 'N/A'}`].join('\n');
  });

  return `${header.join('\n')}

${entries.join('\n\n')}
`;
}

function safeJsonParse(raw) {
  const trimmed = String(raw).trim();
  const first = Math.min(
    trimmed.indexOf('{') >= 0 ? trimmed.indexOf('{') : Infinity,
    trimmed.indexOf('[') >= 0 ? trimmed.indexOf('[') : Infinity,
  );
  const last = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'));
  if (first === Infinity || last === -1 || last < first) {
    throw new Error('Resposta do Gemini não contém JSON válido.');
  }

  const candidate = trimmed.slice(first, last + 1);
  return JSON.parse(candidate);
}

function validateProfileObject(item, withSearchQueries) {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    throw new Error('Perfil inválido: não é um objeto JSON.');
  }

  if (typeof item.is_product !== 'boolean') {
    throw new Error('Perfil inválido: is_product deve ser booleano.');
  }

  const required = [
    'product',
    'category',
    'subcategory',
    'purpose',
    'problem_solved',
    'audience',
    'features',
    'keywords',
    'known_competitors',
    'summary',
  ];

  for (const field of required) {
    if (typeof item[field] === 'undefined') {
      throw new Error(`Perfil inválido: campo ${field} ausente.`);
    }
  }

  if (!Array.isArray(item.features)) {
    throw new Error('Perfil inválido: features deve ser um array.');
  }
  if (!Array.isArray(item.keywords)) {
    throw new Error('Perfil inválido: keywords deve ser um array.');
  }
  if (!Array.isArray(item.known_competitors)) {
    throw new Error('Perfil inválido: known_competitors deve ser um array.');
  }

  if (withSearchQueries && !Array.isArray(item.search_queries)) {
    throw new Error('Perfil inválido: search_queries deve ser um array quando solicitado.');
  }
}

function normalizeProfile(item) {
  return {
    is_product: item.is_product,
    product: normalizaTexto(item.product),
    category: normalizaTexto(item.category),
    subcategory: normalizaTexto(item.subcategory),
    purpose: normalizaTexto(item.purpose),
    problem_solved: normalizaTexto(item.problem_solved),
    audience: normalizaTexto(item.audience),
    features: Array.isArray(item.features) ? item.features.map(normalizaTexto).filter(Boolean) : [],
    keywords: Array.isArray(item.keywords) ? item.keywords.map(normalizaTexto).filter(Boolean) : [],
    known_competitors: Array.isArray(item.known_competitors) ? item.known_competitors.map(normalizaTexto).filter(Boolean) : [],
    summary: normalizaTexto(item.summary),
    search_queries: Array.isArray(item.search_queries) ? item.search_queries.map(normalizaTexto).filter(Boolean) : undefined,
  };
}

async function callGemini(prompt) {
  const response = await fetchGemini(prompt, 2048);
  const data = await response.json();
  const text = extractGeminiText(data);
  if (!text) {
    console.error('Retorno inesperado do Gemini:', JSON.stringify(data, null, 2));
    throw new Error('Resposta do Gemini não retornou texto processável.');
  }

  return String(text);
}

export async function analyzeSite(rawInput, options = {}) {
  const withSearchQueries = Boolean(options.withSearchQueries);
  const payloads = Array.isArray(rawInput) ? rawInput : [rawInput];
  if (payloads.length === 0) {
    throw new Error('Nenhum conteúdo enviado para análise.');
  }

  const normalized = payloads.map((item) => ({
    title: normalizaTexto(item.titulo || item.title || ''),
    domain: normalizaTexto(item.dominio || item.domain || ''),
    text: normalizaTexto(item.texto || item.text || ''),
  }));

  const prompt = buildPrompt(normalized, withSearchQueries);

  try {
    const rawResponse = await callGemini(prompt);
    const parsed = safeJsonParse(rawResponse);
    const responses = Array.isArray(parsed) ? parsed : [parsed];

    if (responses.length !== normalized.length) {
      throw new Error('O Gemini retornou uma quantidade diferente de perfis do que foi enviada.');
    }

    const validated = responses.map((item) => {
      validateProfileObject(item, withSearchQueries);
      return normalizeProfile(item);
    });

    return Array.isArray(rawInput) ? validated : validated[0];
  } catch (error) {
    if (normalized.length === 1) {
      const estimate = estimateProfile(normalized[0], withSearchQueries);
      return estimate;
    }
    throw error;
  }
}
