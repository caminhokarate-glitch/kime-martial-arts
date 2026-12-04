# KIME MARTIAL ARTS

Sistema de gestão de frequência para o projeto **KIME KARATE SOCIAL**.

## Estado
MVP experimental. Interface em português, cadastro de turmas e alunos, chamada manual, justificativas auditáveis e relatórios. **Não inserir dados reais de alunos nesta versão:** ainda não há autenticação, controle de acesso ou armazenamento servidor seguro. Dados de demonstração ficam apenas no navegador (localStorage).

### Uso local
Abra `public/index.html` em um servidor estático local (por exemplo `python -m http.server 8000 -d public`). Alternativamente publique a pasta `public` em hospedagem estática para demonstração **sem dados pessoais reais**.

### Próximos passos para produção
1. Configurar autenticação/autorização de professores e administradores.
2. Criar API Cloudflare Workers + D1 e migrar armazenamento local.
3. Implementar consentimento e governança LGPD, especialmente para menores.
4. Validar testes, backups, limites de serviço e deploy.
5. Avaliar reconhecimento facial opcional apenas depois da proteção de dados e revisão humana.

Relatórios podem ser copiados para WhatsApp ou impressos/salvos como PDF pelo navegador. Nenhuma mensagem é enviada automaticamente.

## Estrutura
- `public/`: protótipo da interface PWA.
- `database/schema.sql`: proposta de estrutura D1 futura, não ligada ao protótipo.
- `wrangler.toml.example`: configuração-base para integração futura.
