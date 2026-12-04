# KIME — Fluxo desejado da chamada por fotografia coletiva

Status: **especificação de arquitetura**. Não está implementado nem autorizado para uso real com dados biométricos.

## Objetivo de produto
O professor abre turma e aula, fotografa o grupo, e confirma uma chamada sugerida pelo sistema. A primeira aparição de rosto não cadastrado pede identificação manual, e nas fotos seguintes a associação pode ser sugerida automaticamente, sujeita a revisão do professor.

## Fluxo
1. Abrir aula na turma; fotografar. A imagem fica na memória local durante o processamento.
2. Detectar múltiplos rostos localmente e desenhar caixas numeradas sobre a foto.
3. Para cada rosto:
   - **Aluno cadastrado e associação confiável:** sugerir aluno com indicação "Identificação sugerida; confirmar".
   - **Novo/não identificado/baixo nível de confiança:** mostrar "Não identificado" e oferecer lista de alunos da turma para associação manual.
   - **Múltiplas hipóteses/rosto repetido:** impedir salvamento automático e exigir conferência.
4. Primeira associação **não deve ser considerada válida como autorização para armazenar biometria**. Exigir base legal avaliada, autorização quando pertinente e alternativa manual equivalente. Não criar perfil biométrico de quem não aderiu.
5. Somente mediante configuração formal e autorização comprovada, gerar representação facial (template) no dispositivo e guardar minimamente para uso futuro com criptografia e controle de acesso. Não usar fotos brutas como banco de reconhecimento.
6. Repetir aulas: comparar rostos localmente com templates autorizados, usando limiar conservador. Associação automaticamente sugerida não é confirmação irrevogável. Não usar ausência da foto como prova de falta; deixar não identificados/ausentes da foto como **pendentes**.
7. Professor revisa cada sugestão, corrige e salva presença/falta/justificativa na API D1 com auditoria e autor, usando o sistema de frequência já existente.
8. Toda imagem bruta é descartada imediatamente após a conferência e não é enviada ao backend. O fluxo manual de chamada continua sempre disponível.

## Dados e segurança
- Os templates são dados biométricos sensíveis. Se autorizados, guardar separadamente das tabelas gerais, com criptografia, controle por usuário/turma, retenção mínima, revogação e exclusão irreversível.
- A foto coletiva pode conter pessoas não cadastradas. Não identificar nem criar template delas sem a devida autorização. Consentimento, quando utilizado, precisa ser informado, específico, verificável e revogável; menores exigem análise do melhor interesse.
- Um aluno pode ter várias fotos autorizadas para melhorar precisão sem repetir sua associação em toda chamada. Ajustes só após revisão humana.
- Proibir inferência de idade, gênero, emoção, saúde ou perfil comportamental a partir da face.
- Não estabelecer presença de forma automática sem revisão e não lançar falta automática a partir de ausência em uma única foto.
- Requer avaliação de necessidade/proporcionalidade, base legal LGPD apropriada, registro de tratamento, análise de impacto e plano de segurança antes de processar fotos de alunos reais.

## Componentes técnicos propostos
- **Detecção (não identificação):** MediaPipe Face Detector no browser, processamento local por WASM; carregamento local dos modelos com versão/licença aprovada.
- **Reconhecimento (identificação):** algoritmo separado para gerar e comparar embeddings; escolher somente após análise da licença, precisão em fotos coletivas e segurança. Face Detector *não* fornece identidade.
- **Frontend:** canvas com regiões faciais e associação manual explícita quando desconhecida; indicadores "Confirmado", "Sugerido", "Não identificado", "Não autorizado".
- **Backend:** API Cloudflare Workers protegida por Cloudflare Access, D1 só para frequência/autorizações/indicação de disponibilidade de perfil. Armazenamento de biometria não deve ser adicionado automaticamente em D1.
- **Revisão:** professor é responsável por aceitar as sugestões, completar pendências e registrar a chamada.

## Critérios de aceitação
- Primeiro rosto autorizado não reconhecido: professor escolhe aluno na lista, sem criar presença automática incorreta.
- Rosto autorizado reconhecido em foto seguinte: sugestão correta com revisão; identificações inconclusivas não geram presença automática.
- Novo aluno: pede associação só para desconhecido; não obriga reassociar os demais.
- Foto com oclusão, iluminação ruim ou múltiplas pessoas: pendentes destacados.
- Duas faces atribuídas ao mesmo aluno: conflito sinalizado antes de salvar.
- Aluno fora da fotografia: mantém pendente até conferência.
- Modo sem biometria: chama manual equivalente, sem prejuízo ao aluno.
- Templates podem ser revogados e excluídos; auditoria e acesso são testados.
- Nenhum dado biométrico armazenado antes da aprovação legal e técnica.

## Estado atual do repositório
A implementação existente `public/api-app.js` oferece somente câmera, foto temporária e chamada manual. **Não realiza reconhecimento nem cadastro biométrico**. A fase visual atual não corresponde ainda ao fluxo desejado; o novo fluxo só deve ser apresentado como funcional quando os componentes de detecção, associação, identificação e governança estiverem efetivamente desenvolvidos e testados.

## Referências
- MediaPipe Face Detector: https://developers.google.com/edge/mediapipe/solutions/vision/face_detector
- ANPD, processo relativo a biometria facial em frequência escolar (03/12/2026): https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-instaura-processo-sancionador-contra-governo-do-parana-por-coleta-de-biometria-dos-estudantes
