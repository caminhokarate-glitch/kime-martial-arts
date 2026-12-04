# KIME — Worker + D1

O projeto Cloudflare existente usa **Workers**, não Pages. O arquivo `wrangler.toml` na raiz agora define o Worker `kime-martial-arts`, o código em `src/worker.js`, os arquivos estáticos em `public` e a ligação D1 `DB`.

## Publicação a partir do GitHub
1. No Cloudflare → Workers & Pages → `kime-martial-arts` → Settings → Build, verifique que a raiz do projeto é a raiz do repositório e o comando de deploy é `npx wrangler deploy`.
2. No menu Deployments, confirme uma nova implantação posterior ao commit deste ajuste; se necessário use `Retry deployment` no painel.
3. Na aba Bindings confira `DB → kime-martial-arts`. Não adicione outro binding com o mesmo nome caso apareça.
4. Verifique que a interface permanece acessível. As rotas `/api/*` devem retornar **503** enquanto `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ADMIN_EMAILS` não estiverem configuradas (comportamento intencional de segurança).
5. Antes de ativar autenticação real, instale Cloudflare Access cobrindo **todo o domínio**, não apenas as rotas de API. Na ausência disso, a UI está publicamente acessível e não pode receber dados pessoais.

## Segurança/estado
O banco D1 existe e seis tabelas foram criadas manualmente. Este passo cria apenas a **ligação do Worker ao banco**; não significa que dados já sejam salvos nele. A interface ainda usa localStorage e deve ser usada somente com exemplos fictícios.

Não publicar o banco, e-mails de alunos, dados biométricos ou segredos em repositório. O ID do banco no Wrangler não é uma senha.

Atenção: `wrangler.toml.example` é um modelo antigo. O arquivo ativo para este projeto Worker é `wrangler.toml`.
