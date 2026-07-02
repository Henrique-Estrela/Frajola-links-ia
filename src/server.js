import express from 'express';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { URL } from 'node:url';
import { recommend } from './recommend/pipeline.js';
import { warmUpEmbedding } from './embedding/embedding.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 3000);

const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { error: 'Muitas requisições. Tente novamente em 1 hora.' },
});

function isValidUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

app.use(express.json());
app.use(express.static('public'));
app.use('/recommend', limiter);

app.post('/recommend', async (req, res) => {
  try {
    const { url } = req.body;
    if (!url || typeof url !== 'string' || !isValidUrl(url)) {
      return res.status(400).json({ error: 'Informe uma URL válida.' });
    }

    const result = await recommend(url);
    res.json(result);
  } catch (error) {
    console.error('Erro interno /recommend:', error);
    res.status(500).json({ error: error.message || 'Erro interno ao processar a URL.' });
  }
});

app.listen(port, async () => {
  await warmUpEmbedding();
  console.log(`Servidor rodando em http://localhost:${port}`);
});
