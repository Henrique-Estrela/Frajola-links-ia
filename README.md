# Agente de Recomendação de Links Semelhantes — Arquitetura + Prompt para Copilot

## 1. O que o agente faz

Usuário cola um link no seu site → o agente:
1. Extrai o conteúdo real da página (texto principal, ignorando menu/propaganda).
2. Entende do que a página trata (tema, palavras-chave, resumo).
3. Busca na web várias páginas candidatas relacionadas.
4. Reordena essas candidatas por **similaridade semântica real** (não só palavra-chave batendo).
5. Devolve as 5 melhores, com título, URL, resumo curto e "por que é parecido".

## 2. Por que essa arquitetura (e não outra)

O maior risco do projeto é confundir "busca por palavra-chave" com "mesmo sentido". Um link sobre "como treinar cachorro filhote" e outro sobre "adestramento de cães adultos" têm poucas palavras em comum mas o mesmo sentido — busca simples erra isso, embeddings semânticos acertam.

Por isso o pipeline tem **duas etapas separadas**:
- **Busca (recall amplo):** Tavily API — traz 15–20 candidatos prováveis.
- **Reranqueamento (precisão semântica):** embeddings locais via `transformers.js` — comparam o *significado* do link original com cada candidato e ordenam pelos 5 mais próximos.

Rodar os embeddings localmente (não via API paga) é o que garante que o projeto continue free mesmo com uso alto — só a etapa de busca tem cota, e essa cota é a gratuita e recorrente do Tavily.

## 3. Stack (100% free tier)

| Camada | Ferramenta | Por quê | Custo |
|---|---|---|---|
| Backend | Node.js + Express | Sua preferência, leve, fácil pro Copilot gerar | Grátis |
| Extração de conteúdo da URL de entrada | `@mozilla/readability` + `jsdom` (fallback: Jina Reader `r.jina.ai`, gratuito e sem chave) | Extrai só o conteúdo útil da página | Grátis |
| Busca de candidatos | Tavily API | 1.000 créditos/mês recorrentes, sem cartão | Grátis (até 1.000 buscas/mês) |
| Embeddings / similaridade semântica | `@xenova/transformers` (roda no seu servidor, modelo `all-MiniLM-L6-v2`) | Sem limite de uso, sem custo, sem chamada externa | Grátis, ilimitado |
| Cache de resultados | SQLite local (ou `better-sqlite3`) — chave = hash da URL | Evita gastar créditos do Tavily de novo pro mesmo link | Grátis |
| Frontend | HTML/JS simples ou o framework que seu site já usa | Só um input + 5 cards de resultado | Grátis |

> Se o site crescer muito e passar de ~1.000 links processados/mês, a única coisa que precisa de upgrade é o plano do Tavily (~$30/mês). Tudo o resto continua free porque roda no seu próprio servidor.

## 4. Fluxo técnico (pipeline)

```
[URL do usuário]
   → extrair conteúdo (Readability/Jina Reader)
   → gerar embedding do conteúdo original (transformers.js)
   → montar query de busca (título + 5-8 palavras-chave extraídas)
   → Tavily search (retorna ~15-20 candidatos com snippet/conteúdo)
   → filtrar: remover mesmo domínio da URL original, remover duplicatas
   → gerar embedding de cada candidato
   → calcular similaridade de cosseno (original vs cada candidato)
   → ordenar por similaridade, pegar top 5
   → salvar no cache (hash da URL → resultado)
   → retornar JSON: [{titulo, url, resumo, similaridade}]
```

## 5. Variáveis de ambiente necessárias

```
TAVILY_API_KEY=        # tavily.com, gratuito, sem cartão, 1000 créditos/mês
AUTH_EMAIL=            # email de login permitido
AUTH_PASSWORD=         # senha fixa usada para login
AUTH_SECRET=           # chave de assinatura HMAC para gerar tokens de sessão
PORT=3000
CACHE_DB_PATH=./cache.csv
```

> Use apenas um email e uma senha definidos no `.env`. Não há cadastro nem criação de conta.
> O login é feito em `/login` e, se for bem-sucedido, o servidor devolve um token de sessão.

### Exemplo de uso

```bash
curl -X POST http://localhost:3000/login \
  -H "Content-Type: application/json" \
  -d '{"email":"seu@email.com","password":"sua-senha"}'
```

A resposta devolve um token que deve ser usado em `/recommend`:

```bash
curl -X POST http://localhost:3000/recommend \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{"url":"https://example.com"}'
```

## 6. Estrutura de pastas sugerida

```
/agente-links
  /src
    /extract.js       # extração de conteúdo da URL de entrada
    /embeddings.js     # geração de embeddings + similaridade de cosseno
    /search.js          # chamada à Tavily API
    /cache.js           # leitura/escrita no SQLite
    /pipeline.js         # orquestra as etapas acima
    server.js               # Express: rota POST /recommend
  /public
    index.html               # formulário + exibição dos 5 cards
  .env.example
  package.json
```

---

## 7. PROMPT PRONTO — cole isso no GitHub Copilot Chat

```
Quero que você crie um projeto Node.js + Express chamado "agente-links-similares" com o seguinte pipeline:

CONTEXTO:
O usuário informa uma URL de um site. O sistema deve extrair o propósito e o tema desse site,
buscar até 20 sites ou páginas candidatas relacionadas na web via Tavily API, e depois
reordenar essas candidatas por similaridade SEMÂNTICA de propósito (não só palavra-chave) usando
embeddings locais, retornando os 5 sites mais parecidos em objetivo.

REQUISITOS TÉCNICOS:

1. Extração de conteúdo (src/extract.js):
   - Receber uma URL, baixar o HTML (fetch), usar @mozilla/readability + jsdom
     para extrair título e texto principal.
   - Se a extração falhar (paywall, JS pesado, erro de rede), usar fallback:
     fazer fetch de `https://r.jina.ai/<URL_ORIGINAL>` (Jina Reader, gratuito,
     sem necessidade de chave), que retorna o conteúdo em markdown limpo.
   - Retornar { titulo, texto, dominio }.

2. Geração de query de busca:
   - A partir do texto extraído, gerar uma query curta (título + até 8 palavras-chave
     relevantes) para usar na busca. Pode usar uma extração simples de termos
     frequentes (TF) removendo stopwords em português, sem precisar de LLM externo.

3. Busca de candidatos (src/search.js):
   - Usar a Tavily API (endpoint /search) com a query gerada, pedindo
     ~15-20 resultados, incluindo conteúdo resumido de cada um (search_depth: "basic"
     para economizar créditos).
   - Filtrar resultados: remover URLs do mesmo domínio da URL original, remover
     duplicatas por domínio (no máximo 1 resultado por domínio, para diversidade).

4. Embeddings e reranqueamento (src/embeddings.js):
   - Usar a biblioteca @xenova/transformers com o modelo "Xenova/all-MiniLM-L6-v2"
     para gerar embeddings localmente (sem chamada de API externa).
   - Gerar o embedding do texto original e de cada candidato (usar título + snippet
     de cada candidato).
   - Calcular similaridade de cosseno entre o original e cada candidato.
   - Ordenar do maior para o menor e retornar os top 5.

5. Cache (src/cache.js):
   - Usar better-sqlite3 para cachear o resultado final por hash SHA-256 da URL
     de entrada, com expiração de 30 dias, para evitar reprocessar (e gastar
     créditos da Tavily) o mesmo link repetidamente.

6. Orquestração (src/pipeline.js):
   - Função async recommend(url) que executa: cache lookup -> extração ->
     geração de query -> busca -> filtro -> embeddings -> ranking -> salvar cache
     -> retornar resultado.
   - Tratar erros em cada etapa com mensagens claras (URL inválida, falha de
     extração, Tavily indisponível, nenhum candidato encontrado).

7. Servidor (src/server.js):
   - Express com rota POST /recommend, body: { url: string }.
   - Validar que é uma URL válida antes de processar.
   - Rate limiting básico (express-rate-limit) para não estourar a cota da Tavily
     por abuso (ex: 20 requisições por IP por hora).
   - Retornar JSON: { original: {titulo, url}, recomendacoes: [{titulo, url, resumo, similaridade}] }.

8. Frontend simples (public/index.html):
   - Um input de URL, botão "Buscar parecidos", loading state, e exibição dos
     5 resultados em cards (título, domínio, resumo curto, badge de % de similaridade).
   - Vanilla JS, sem framework, chamando fetch('/recommend', {method: 'POST', ...}).

9. Configuração:
   - .env.example com TAVILY_API_KEY, PORT, CACHE_DB_PATH.
   - README explicando como conseguir a chave da Tavily gratuitamente
     (tavily.com, sem cartão, 1000 créditos/mês) e como rodar o projeto localmente.

IMPORTANTE:
- Priorize código limpo e modular, cada etapa do pipeline em seu próprio arquivo.
- Não usar nenhuma API paga por padrão — tudo deve funcionar no tier gratuito.
- Adicionar comentários explicando cada etapa do pipeline semântico.
- Adicionar tratamento de erro para quando a URL de entrada não puder ser
  processada de forma alguma (site bloqueado, offline, etc).
```

## 8. Limites e cuidados a saber desde já

- **Cota Tavily:** 1.000 créditos/mês grátis = até 1.000 análises de link novo/mês (o cache reduz isso para links repetidos). Se o site bombar, o próximo degrau é ~$30/mês.
- **Robots.txt / ToS:** o agente busca páginas de terceiros publicamente indexadas via Tavily, não faz scraping direto de sites que bloqueiam bots — isso já é responsabilidade da própria Tavily.
- **Qualidade dos 5 links:** a similaridade semântica é boa, mas não é perfeita — vale mostrar o "% de similaridade" na UI para o usuário calibrar a confiança do resultado.
- **Latência:** o pipeline completo (extração + busca + embeddings) deve levar de 3 a 8 segundos — importante ter um loading state decente no frontend.



# Contexto do Projeto — Agente de Recomendação de Links Semelhantes

> Salve este arquivo como `.github/copilot-instructions.md` na raiz do repositório.
> O GitHub Copilot lê esse arquivo automaticamente em toda sugestão/chat dentro do projeto,
> então ele serve como "memória permanente" — evita ter que reexplicar o projeto toda vez.

## O que é este projeto

Um agente/serviço que roda no meu site. O usuário informa uma URL, e o sistema retorna
5 outras URLs da web aberta que têm o **mesmo sentido/tema** da URL informada — não apenas
palavras em comum, mas conteúdo semanticamente relacionado.

Exemplo: se o usuário cola um artigo sobre "benefícios do jejum intermitente", um bom
resultado é um artigo sobre "como o corpo reage à restrição calórica" mesmo sem usar as
palavras "jejum intermitente".

## Objetivo de negócio

Isso é uma feature do meu site (não é o produto principal). O objetivo é manter o usuário
engajado sugerindo leituras complementares relevantes. Deve ser leve, rápido o suficiente
para uso interativo (poucos segundos), e **operar dentro de tiers gratuitos de API** — este
é um projeto pessoal/pequeno, não uma empresa com orçamento de infraestrutura.

## Stack e decisões já tomadas (não sugerir alternativas sem justificativa forte)

- **Backend:** Node.js + Express.
- **Busca de candidatos na web:** Tavily API (free tier: 1.000 créditos/mês, sem cartão).
  Não trocar por SerpAPI, Google Custom Search ou scraping direto do Google — já avaliamos
  e Tavily é o único free tier recorrente sem cartão adequado para agentes de IA.
- **Similaridade semântica:** embeddings gerados **localmente** via `@xenova/transformers`
  (modelo `all-MiniLM-L6-v2`). Isso é proposital: mantém essa etapa sem custo e sem limite
  de requisições, mesmo se o tráfego do site crescer.
- **Extração de conteúdo da URL de entrada:** `@mozilla/readability` + `jsdom`, com fallback
  para `r.jina.ai` (Jina Reader, gratuito, sem chave) quando a extração direta falhar.
- **Cache:** SQLite local (`better-sqlite3`), por hash da URL, para não reprocessar o mesmo
  link e economizar créditos da Tavily.
- **Frontend:** simples, vanilla JS ou o que já existe no site — sem necessidade de framework
  novo só para isso.

Se eu pedir algo que quebre uma dessas decisões (ex: "usa uma API paga aqui"), aponte o
conflito com o objetivo de custo zero antes de implementar.

## Como devo receber ajuda do Copilot neste projeto

- Gerar código **um arquivo por vez**, não o projeto inteiro de uma vez — quero revisar e
  testar cada etapa do pipeline isoladamente antes de integrar.
- Priorizar clareza e comentários explicando o *porquê* de cada etapa do pipeline semântico,
  já que esse é o core da lógica e não é trivial.
- Qualquer sugestão que envolva chamada de API externa nova deve vir acompanhada do custo/tier
  gratuito dela — não presumir que "tem uma API que resolve isso" sem checar se é grátis.
- Tratar erros de forma explícita (URL inválida, site bloqueado, Tavily fora do ar, nenhum
  candidato relevante encontrado) — nunca falhar silenciosamente.
- Não adicionar autenticação de usuário, painel admin, banco de dados robusto (Postgres etc.)
  ou infraestrutura de produção pesada — este é um serviço pequeno e focado, não uma plataforma.

## O que este agente NÃO faz (escopo negativo)

- Não resume o conteúdo da própria URL de forma extensa (não é um summarizer).
- Não gera conteúdo novo nem reescreve texto de terceiros.
- Não indexa nem armazena o conteúdo completo das páginas de terceiros — apenas título,
  snippet e URL, o suficiente para calcular similaridade e exibir ao usuário.
- Não faz scraping direto de sites que bloqueiam bots — a busca de candidatos passa pela
  Tavily, que já lida com isso.

## Pipeline de referência (não alterar a ordem sem discutir)

```
URL de entrada
  → extrair conteúdo (Readability / Jina Reader fallback)
  → gerar query de busca (título + palavras-chave)
  → buscar candidatos (Tavily, ~15-20 resultados)
  → filtrar (remover mesmo domínio, deduplicar por domínio)
  → gerar embeddings (original + candidatos, local)
  → ordenar por similaridade de cosseno
  → top 5 + cache do resultado
```

## Convenções de código

- JavaScript moderno (ES modules, async/await), sem TypeScript por enquanto (pode sugerir
  migração futura, mas não implementar agora sem eu pedir).
- Nomes de variáveis e comentários em português; nomes de funções/arquivos em inglês (padrão
  do ecossistema Node).
- Sem frameworks de teste pesados por enquanto — se sugerir testes, usar algo leve
  (ex: `node:test` nativo).