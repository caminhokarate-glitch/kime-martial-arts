# Chamada por fotografia — fase inicial

## O que está implementado
- Após abrir uma aula, o professor pode abrir a câmera do navegador ou escolher um arquivo JPG/PNG/WebP de teste (até 10 MB).
- A imagem é mostrada para **conferência visual manual**, ao lado da chamada existente.
- Ao sair da aba de Chamada, descartar, ou fechar a página, a prévia e o stream da câmera são removidos.
- A imagem não é enviada à API, não é vinculada a alunos e **não é armazenada no Cloudflare D1**.
- O sistema não reconhece, identifica, classifica ou compara rostos.

## Testes
1. Acesse a aplicação protegida pelo Access, entre na aba Chamada e abra uma turma/data de teste.
2. Clique Abrir câmera, permita câmera se solicitado. Capture, confira a prévia e descarte.
3. Repita usando Escolher foto com imagem fictícia/consentida; saia da aba e confirme que a foto não permanece.
4. Negue a permissão e confira se a mensagem de erro aparece e o fluxo manual continua funcionando.
5. Teste com Android/iPhone e navegador desktop. O navegador precisa ser HTTPS e ter permissão de câmera.
6. Confirme que nenhuma requisição de upload de imagem é feita na aba Network do DevTools.

## Próxima fase: identificação biométrica, **não implementada**
A proposta original é comparar rostos de fotografia coletiva com registros cadastrados, com análise **local no dispositivo** e revisão do professor, e jamais tratar rosto não encontrado como falta definitiva. Esta fase exige, antes de desenvolver e ativar:
- Fundamentação documentada da necessidade, proporcionalidade e base legal sob a LGPD; avaliação do melhor interesse de menores e governança das autorizações aplicáveis.
- Alternativa manual equivalente para alunos que não participem da identificação facial.
- Política de retenção, exclusão e gestão dos registros biométricos, criptografia, separação de funções e controles de acesso por turma.
- Definição se o sistema precisa persistir embeddings (preferir minimizar ou evitar persistência quando possível).
- Testes de precisão, iluminação, oclusão, falsos positivos, equidade e revisão humana; sem atribuição automática irreversível de falta/presença.
- Confirmação de que o modelo utilizado permite uso comercial/gratuito e execução em browsers alvo, dentro de limites dos serviços gratuitos.

Contexto: a ANPD classifica biometria vinculada a pessoa identificável como dado pessoal sensível. Em dezembro de 2026, houve medidas e investigação da ANPD ligadas ao uso de reconhecimento facial na frequência de estudantes, reforçando a necessidade de avaliação rigorosa.

Referências:
- https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-instaura-processo-sancionador-contra-governo-do-parana-por-coleta-de-biometria-dos-estudantes
- https://www.gov.br/anpd/pt-br/acesso-a-informacao/perguntas-frequentes
- https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia

## Experimento de detecção de rostos (04/12/2026)
- Após carregar fotografia de teste, botão **Localizar rostos automaticamente (teste)** chama o detector MediaPipe no browser e mostra caixas clicáveis. Detecção apenas localiza regiões faciais: **não descobre nomes e não reconhece indivíduos**.
- O usuário escolhe manualmente o aluno e toca no rosto localizado; esta confirmação grava presença no D1, como já ocorria pela marcação manual. Rostos não detectados e alunos não vistos não recebem falta automática.
- O SDK WebAssembly é carregado via jsDelivr, e o modelo pelo Google Cloud Storage somente após tocar em Localizar rostos; esses servidores recebem solicitações de rede/metadados, mas a imagem não é enviada para detecção. O processamento local depende de navegador, conectividade para obter código/modelo e suporte a WebAssembly. Se falhar, resta opção de marcar manualmente.
- **Não há templates, embeddings, banco biométrico nem identificação futura automática.** Não usar fotos reais de estudantes antes da avaliação legal/técnica, especialmente se menores.
- A versão do SDK no protótipo é fixada em 0.10.22. Antes de produção, migrar a distribuição para arquivos auditados hospedados no próprio domínio e revisar CSP e retenção.
