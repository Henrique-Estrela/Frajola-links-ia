import crypto from 'node:crypto';

const BEARER_PREFIX = 'Bearer ';
const SESSION_EXPIRY_MS = 1000 * 60 * 60 * 4; // 4 horas

function timingSafeEqual(a, b) {
  const bufferA = Buffer.from(a, 'utf8');
  const bufferB = Buffer.from(b, 'utf8');

  if (bufferA.length !== bufferB.length) {
    return false;
  }

  return crypto.timingSafeEqual(bufferA, bufferB);
}

function base64UrlEncode(value) {
  return Buffer.from(value, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(value) {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), '=');
  return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function getAuthorizationToken(req) {
  const authorization = String(req.headers.authorization || '').trim();
  if (!authorization.startsWith(BEARER_PREFIX)) {
    return '';
  }
  return authorization.slice(BEARER_PREFIX.length).trim();
}

function getEnvCredentials() {
  return {
    email: process.env.AUTH_EMAIL?.trim() || '',
    password: process.env.AUTH_PASSWORD?.trim() || '',
    secret: process.env.AUTH_SECRET?.trim() || process.env.AUTH_PASSWORD?.trim() || 'frajola-secret',
  };
}

function createSignature(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

function createSessionToken(email, secret) {
  const expiry = Date.now() + SESSION_EXPIRY_MS;
  const payload = JSON.stringify({ email, exp: expiry });
  const encoded = base64UrlEncode(payload);
  const signature = createSignature(encoded, secret);
  return `${encoded}.${signature}`;
}

function verifySessionToken(token, secret, validEmail) {
  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) {
    return false;
  }

  const expected = createSignature(encoded, secret);
  if (!timingSafeEqual(signature, expected)) {
    return false;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encoded));
    return payload.email === validEmail && payload.exp && Date.now() < payload.exp;
  } catch {
    return false;
  }
}

export function validateCredentials(req, res, next) {
  const { email, password } = req.body || {};
  const { email: validEmail, password: validPassword } = getEnvCredentials();

  if (!validEmail || !validPassword) {
    return res.status(500).json({ error: 'Credenciais não configuradas no servidor.' });
  }

  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email e senha são obrigatórios.' });
  }

  if (email.trim() !== validEmail || password.trim() !== validPassword) {
    return res.status(401).json({ error: 'Email ou senha inválidos.' });
  }

  const { secret } = getEnvCredentials();
  const token = createSessionToken(validEmail, secret);
  res.json({ success: true, token, expires_in: SESSION_EXPIRY_MS / 1000 });
}

export function requireAuth(req, res, next) {
  const authToken = getAuthorizationToken(req);
  if (!authToken) {
    return res.status(401).json({ error: 'Autenticação obrigatória. Use Authorization: Bearer <token>.' });
  }

  const { email: validEmail, password: validPassword, secret } = getEnvCredentials();
  if (!validEmail || !validPassword) {
    return res.status(500).json({ error: 'Credenciais não configuradas no servidor.' });
  }

  const valid = verifySessionToken(authToken, secret, validEmail);
  if (!valid) {
    console.warn(`Autenticação inválida para ${req.ip} ${req.method} ${req.originalUrl}`);
    return res.status(401).json({ error: 'Token inválido ou expirado. Faça login novamente.' });
  }

  next();
}
