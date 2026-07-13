# frajola.IA

Projeto: Frajola Links IA — assistente virtual para recomendar links semelhantes por significado.

## Sobre

O `frajola.IA` é um protótipo de agente que recebe uma URL de site de entrada, busca sites relacionados na web e ordena esses resultados por similaridade semântica de propósito.

O fluxo do projeto é:

1. Recebe a URL do usuário.
2. Extrai o conteúdo principal da página com `@mozilla/readability`.
3. Gera uma query de busca com palavras-chave relevantes.
4. Busca candidatos na Tavily API.
5. Filtra resultados do mesmo domínio e reduz duplicatas.
6. Calcula embeddings locais com `@xenova/transformers`.
7. Ordena os resultados por similaridade de cosseno.
8. Retorna as 5 melhores recomendações.

## Estrutura

- `src/`
  - `extract.js`: extrai título e texto principal da URL.
  - `search.js`: busca candidatos na Tavily e filtra domínios repetidos.
  - `embeddings.js`: gera embeddings e calcula similaridade.
  - `cache.js`: armazena resultado em cache local JSON.
  - `pipeline.js`: orquestra todas as etapas.
  - `server.js`: servidor Express com rota `/recommend`.
- `public/index.html`: interface para testar a aplicação.
- `.env.example`: modelo de configuração para a chave da Tavily.
- `package.json`: dependências e script de inicialização.

## Como rodar

1. Copie o arquivo `.env.example` para `.env`.
2. Ajuste as variáveis `TAVILY_API_KEY`, `AUTH_EMAIL`, `AUTH_PASSWORD` e `AUTH_SECRET`.
3. Opcional: ajuste `PORT` e `CACHE_DB_PATH`.
   - Use `./cache.csv` para armazenar o cache local em CSV.
   - Use `./cache.json` para cache em JSON.
4. Execute:

```bash
npm install
npm start
```

5. Acesse `http://localhost:3000`.
6. Faça login com email e senha.
7. Cole uma URL e clique em "Buscar parecidos".



## Resposta da API
A resposta agora inclui mini descrições separadas e um motivo simples para cada recomendação:

- `titulo`
- `url`
- `mini_descricao`
- `similaridade`
- `motivo`

![Visual](/exemplo.png)

## Observações

- O cache local evita processar a mesma URL repetida por 30 dias.
- O resultado em cache persiste em `CACHE_DB_PATH` dentro do projeto.
- Você pode usar CSV para manter o histórico de buscas sem depender de banco externo.
- O projeto usa somente a cota gratuita da Tavily para busca.
- Os embeddings são gerados localmente, sem custos adicionais.
- O foco hoje é recomendar sites similares por propósito, não artigos individuais.

## Rodando em produção

Para produção, basta hospedar o backend Node.js em um servidor compatível e expor o frontend estático. Garanta que a variável `TAVILY_API_KEY` esteja definida no ambiente de execução.
