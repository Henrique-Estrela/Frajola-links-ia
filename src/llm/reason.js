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

function normalizeText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function buildLocalReasons(candidates) {
  return candidates.map((candidate) => ({
    url: String(candidate.url || '').trim(),
    reason: `Substituto direto com foco em ${normalizeText(candidate.perfil?.category || candidate.category || candidate.title || 'produto similar')}.`,
  })).filter((item) => item.url);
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

function buildReasonPrompt(originalProfile, candidates) {
  const header = [`Você é um assistente que explica por que concorrentes são substitutos diretos.`,
    `Receba o perfil do produto original e uma lista de candidatos aprovados.`,
    `Retorne somente JSON válido em formato de array, sem texto adicional.`,
    '',
    `Formato esperado: [{"url":"...","reason":"frase curta"}, ...]`,
    '',
    `O motivo deve ser breve e focado no que torna o candidato um substituto direto.`,
    ''];

  const originalText = [`ORIGINAL:`,
    `product: ${normalizeText(originalProfile.product)}`,
    `category: ${normalizeText(originalProfile.category)}`,
    `subcategory: ${normalizeText(originalProfile.subcategory)}`,
    `purpose: ${normalizeText(originalProfile.purpose)}`].join('\n');

  const items = candidates.map((candidate, index) => [`CANDIDATO ${index + 1}:`,
    `url: ${normalizeText(candidate.url)}`,
    `product: ${normalizeText(candidate.perfil.product)}`,
    `category: ${normalizeText(candidate.perfil.category)}`,
    `subcategory: ${normalizeText(candidate.perfil.subcategory)}`,
    `summary: ${normalizeText(candidate.perfil.summary)}`].join('\n'));

  return `${header.join('\n')}

${originalText}

${items.join('\n\n')}`;
}

function safeJsonParse(raw) {
  const trimmed = String(raw || '').trim();
  const first = Math.min(
    trimmed.indexOf('[') >= 0 ? trimmed.indexOf('[') : Infinity,
    trimmed.indexOf('{') >= 0 ? trimmed.indexOf('{') : Infinity,
  );
  const last = Math.max(trimmed.lastIndexOf(']'), trimmed.lastIndexOf('}'));
  if (first === Infinity || last === -1 || last < first) {
    throw new Error('Resposta do Gemini não contém JSON válido.');
  }
  return JSON.parse(trimmed.slice(first, last + 1));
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
    if (response.status !== 404) break;
  }

  const info = lastError ? `${lastError.status} ${lastError.body} (tentado: ${lastError.url})` : 'sem resposta';
  throw new Error(`Falha ao chamar Gemini: ${info}`);
}

async function callGemini(prompt) {
  const response = await fetchGemini(prompt, 2048);
  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || data?.candidates?.[0]?.output || data?.output_text || data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text;
  if (!text) {
    console.error('Retorno inesperado do Gemini:', JSON.stringify(data, null, 2));
    throw new Error('Resposta do Gemini não retornou texto processável.');
  }

  return String(text);
}

export async function generateReasons(originalProfile, candidates) {
  if (!originalProfile || !Array.isArray(candidates)) {
    return [];
  }

  if (candidates.length === 0) return [];

  try {
    const prompt = buildReasonPrompt(originalProfile, candidates);
    const rawResponse = await callGemini(prompt);
    const parsed = safeJsonParse(rawResponse);

    if (!Array.isArray(parsed)) {
      throw new Error('Resposta de reason do Gemini não é um array.');
    }

    return parsed.map((item) => ({
      url: String(item.url || '').trim(),
      reason: String(item.reason || '').trim(),
    })).filter((item) => item.url && item.reason);
  } catch (error) {
    console.warn('Falha ao gerar reasons com Gemini, usando fallback local:', error.message);
    return buildLocalReasons(candidates);
  }
}
