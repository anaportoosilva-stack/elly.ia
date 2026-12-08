# TODO — ELLY.ia

## Execução e Preview
- [x] Instalar dependências com lockfile compatível e fazer o servidor ouvir na porta do projeto.
- [x] Servir `manus-routes.json` com a rota principal da aplicação.
- [x] Declarar o comando de desenvolvimento no runtime gerenciado e verificar o Preview.

## Sessão persistente
- [x] Depois do login, manter a sessão por cookie persistente após recarregamento e reabertura do app.
- [x] Restaurar a sessão automaticamente ao abrir o app usando cookie persistente e `/api/auth/me`.
- [x] Não armazenar token de sessão em `localStorage`.
- [x] Encerrar a sessão somente pelo logout manual, invalidando o registro no servidor.
- [x] Manter a sessão após reinício/publicação usando o banco gerenciado, sem exigir novo login enquanto a usuária não sair manualmente.

## Chaves de IA
- [x] Permitir várias chaves por provedor com rótulo, prioridade, ativação, teste, máscara e exclusão.
- [x] Manter as chaves criptografadas no servidor e isoladas por usuário.
- [x] Tentar primeiro a chave ativa de maior prioridade e alternar entre chaves disponíveis.
- [x] Aplicar fallback para 401/403, cooldown progressivo, retry limitado e mensagens sem vazamento de credenciais.
- [x] Exibir no painel o estado seguro da chave quando há falha ou cooldown.
- [x] Persistir sessões, chave-mestra e chaves de IA no banco gerenciado para que reinícios/publicações não as apaguem.

## Memória narrativa
- [x] Preservar memória global, memória por história, memória por personagem, memória 4D, versões e deduplicação.
- [x] Extrair fatos relevantes sem salvar todas as mensagens como memória.
- [x] Consolidar conversa longa em resumo e recuperar apenas contexto relevante.
- [x] Priorizar memórias fixadas e importantes, detectar contradições e manter isolamento entre usuários e histórias.
- [x] Permitir visualizar, editar, fixar, restaurar versão e excluir memórias.

## Segurança, dados e qualidade
- [x] Não importar sessões, senhas, chaves ou registros privados do SQLite original.
- [x] Manter autorização por `user_id` nas rotas privadas existentes.
- [x] Executar lint, testes focados e build; corrigir falhas introduzidas.
- [x] Validar a resposta do servidor, manifesto de rotas e inicialização no Preview.
- [ ] Migrar o esquema SQLite para o banco gerenciado MySQL e documentar secrets da publicação.

## Correções mobile, personagens e RPG
- [x] No iPhone/PWA, manter as ações de voltar visíveis enquanto formulários longos são rolados, respeitando safe areas e `100dvh`.
- [x] Na criação de história, oferecer abertura explícita do estúdio completo de personagens; ao salvar, manter o personagem na biblioteca geral.
- [x] Ao anexar personagem à história, usar uma cópia independente para que a edição daquela história não altere a ficha global.
- [x] Disponibilizar modo RPG, pontos de vista hierárquicos e formatação de falas com nome em negrito e cor individual.
- [x] Manter confirmação +20 e informar que políticas do provedor de IA continuam aplicáveis; não prometer suporte irrestrito a conteúdo sexual envolvendo incesto.

## Memória persistente — auditoria e estabilização autorizada
- [x] Preservar snapshots completos de memória nas versões, incluindo barreiras epistemológicas, testemunhas, exclusões, categorias, impacto emocional, tags e contradições.
- [x] Criar uma versão recuperável antes do soft delete de uma memória, sem exclusão física.
- [x] Impor orçamento finito na seleção contextual e compactar somente o texto enviado ao modelo, mantendo o registro persistido intacto.
- [x] Contabilizar texto, imagens e PDFs anexados ao histórico e compactar somente o turno enviado ao provider quando exceder o teto.
- [x] Cobrir com testes a compactação limitada, a não mutação do registro original, a restauração de metadados e a versão pré-exclusão.
- [ ] Substituir deduplicação exclusivamente semântica por identidade canônica + detecção de fatos distintos, preservando contradições como registros separados.
- [x] Persistir IDs de personagem/testemunha/alvo/excluído junto aos nomes legados, mantendo compatibilidade com nomes e apelidos; concluir o uso desses IDs nas consultas contextuais.
- [x] Transformar a extração assíncrona em fila persistente com fingerprint idempotente, estados queued/running/succeeded/failed, claim concorrente e retry com backoff curto.
- [ ] Retomar automaticamente jobs queued/failed após reinício, com worker persistente e resolução explícita dos erros abertos.
- [ ] Unificar o orçamento de prompt entre perfil, memória, histórico, anexos, imagens e documentos, com telemetria de truncamento e prioridade narrativa.
- [ ] Validar continuidade narrativa em reinício de processo, falha de provider e restauração de snapshot sem alterar automaticamente o banco atual.
