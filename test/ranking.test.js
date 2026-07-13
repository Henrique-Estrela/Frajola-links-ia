import test from 'node:test';
import assert from 'node:assert/strict';
import { rankCandidates } from '../src/ranking/ranking.js';

test('rankCandidates returns the best available candidates even when scores are below the threshold', () => {
  const originalProfile = {
    product: 'Aplicativo de saúde',
    category: 'saude',
    subcategory: 'wellness',
    audience: 'usuários',
    summary: 'Plataforma de acompanhamento de saúde',
    purpose: 'ajudar no monitoramento',
    keywords: ['saude', 'monitoramento'],
  };

  const originalEmbedding = [0.1, 0.2, 0.3];
  const candidates = [
    {
      title: 'Produto A',
      url: 'https://exemplo.com/a',
      description: 'Descrição genérica',
      domain: 'saude',
      perfil: {
        is_product: true,
        product: 'Produto A',
        category: 'educacao',
        subcategory: 'curso',
        audience: 'público geral',
        purpose: 'ensinar',
        summary: 'produto de teste',
        keywords: ['teste'],
      },
      embedding: [0, 0, 0],
    },
  ];

  const ranked = rankCandidates(originalProfile, originalEmbedding, candidates);

  assert.equal(ranked.length, 1);
  assert.ok(ranked[0].score < 0.5);
});
