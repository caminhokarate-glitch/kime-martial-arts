# Implantação segura no Cloudflare — KIME MARTIAL ARTS

**Estado:** não implantado. A interface demonstrativa continua usando armazenamento local e **não** está conectada à API. Não adicione dados reais antes de autenticação, testes e revisão de privacidade.

## 1. Proteger o repositório e planejar acesso
O repositório pode ser privado para evitar exposição de planos internos. Nunca inclua fotos, CPF, planilhas de alunos, chaves ou tokens no GitHub. Privacidade exige configuração tanto no backend quanto no acesso ao site.

## 2. Configurar Cloudflare Pages
- Criar projeto Pages conectado ao repositório GitHub `kime-martial-arts`.
- Selecionar implantação estática sem comando de compilação e diretório de saída `public`.
- O diretório `functions/api` da raiz do repositório contém Cloudflare Pages Functions, detectadas pelo Pages.
- Não disponibilizar a URL para alunos nem inserir dados reais enquanto a UI ainda usa `localStorage`.

## 3. Criar banco de dados D1
No painel Cloudflare, criar banco `kime-martial-arts`. Aplicar `database/schema.sql` com Wrangler D1 ou console de consultas, conferindo cuidadosamente o banco selecionado. **Não execute o esquema sobre banco existente sem avaliar migrações/backup.**
Criar uma ligação (binding) chamada exatamente `DB` no projeto Pages para o banco D1.

## 4. Configurar Cloudflare Access
- Criar aplicação de acesso do tipo self-hosted para o domínio usado pelo Pages (incluindo subdomínios/URLs alternativos relevantes).
- Limitar acesso aos e-mails de administradores/professores autorizados. Garantir que **todo o site** esteja protegido, além da API.
- Configurar as variáveis de ambiente no projeto Pages:
  - `ACCESS_TEAM_DOMAIN`: domínio do time Access, por exemplo `minha-equipe.cloudflareaccess.com` (sem `https://`).
  - `ACCESS_AUD`: AUD da aplicação Cloudflare Access.
  - `ADMIN_EMAILS`: lista de e-mails administradores, separados por vírgula.
- Não gravar essas variáveis reais no GitHub. A API valida assinatura RS256, emissor, audiência e expiração do JWT `CF-Access-Jwt-Assertion`. Se uma configuração estiver ausente, a API responde `503` e não libera dados.
- Professores não administradores exigem cadastro na tabela `users`, com e-mail correspondente ao Access e role `professor`.

## 5. Verificações obrigatórias
- Confirmar que visitantes não autorizados não visualizam **nem** a interface e obtêm 401/403 na API.
- Confirmar a ligação D1 e aplicação do esquema.
- Confirmar `GET /api/me` com sessão Access válida.
- Conferir que professor não consegue cadastrar turmas/alunos; administrador consegue.
- Verificar que alteração de frequência cria `attendance_audit` com autor, horário e status anterior/novo.
- Testar duas turmas, múltiplos alunos, presença, falta justificada e relatório com filtros.
- Configurar e testar backup, retenção e restauração, canais de suporte e revisão LGPD antes de dados reais, especialmente crianças.

## 6. Limitações desta versão
- A UI ainda é demonstrativa e continua salvando somente no navegador; a API D1 está separada, aguardando integração após teste.
- A API não tem gerenciamento de professores via interface; administradores precisam cadastrar os usuários autorizados com procedimento controlado.
- A data usada na API está em UTC; o calendário do estabelecimento deverá usar o fuso `America/Belem` na integração.
- O reconhecimento facial não está implementado. Não coletar nem cadastrar biometria nesta fase.
- Cloudflare Pages, Access e D1 têm condições e limites de gratuidade sujeitos a alteração. Verifique planos e quotas atuais antes de produção.

Documentação:
- https://developers.cloudflare.com/pages/functions/
- https://developers.cloudflare.com/pages/functions/bindings/
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
