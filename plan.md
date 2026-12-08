# Plano de implementação — ELLY.ia

## Objetivo
Transformar a base existente da ELLY.ia em uma aplicação web executável, preservando a interface, os fluxos narrativos e os dados lógicos já implementados, enquanto reforçamos a sessão persistente, o gerenciamento seguro de várias chaves de IA e a memória narrativa.

## Abordagem
- Reutilizar o frontend React/Vite e o backend Express existentes.
- Manter a autenticação própria existente, mas trocar a persistência do token no navegador por cookie HttpOnly persistente e restauração via `/api/auth/me`.
- Preservar isolamento por `user_id` e criptografia server-side das chaves.
- Evoluir o gerenciador de provedores para seleção ordenada, rotação entre chaves, cooldown por falha e limites de tentativa.
- Preservar o sistema de memória global, memória por história, memória narrativa 4D, versões, deduplicação, conflitos e resumo automático já existente.
- Manter o SQLite como camada de execução inicial para validar a aplicação; preparar a separação de esquema para uma futura migração controlada ao banco gerenciado MySQL, sem importar sessões ou chaves antigas.

## Design
- **Estilos considerados:** editorial noturno narrativo (0,07); dashboard SaaS roxo (0,08); biblioteca digital minimalista (0,06).
- **Escolhido:** editorial noturno narrativo.
- **Movimento:** interface inspirada em cadernos de roteiro, salas de escrita e ficção especulativa, com painéis laterais e camadas de profundidade.
- **Princípios:** foco no texto; continuidade visível; controles densos, mas compreensíveis; privacidade explícita.
- **Paleta:** fundo escuro violeta-azulado para reduzir fadiga, superfícies em ameixa para hierarquia e lilás elétrico como assinatura de ação e memória.
- **Layout:** workspace de leitura e escrita com navegação lateral, drawers contextuais e composição responsiva para celular.
- **Elementos de assinatura:** marca ELLY, chips de memória, painéis de cena e estados de continuidade.
- **Interação:** ações críticas têm confirmação e feedback; memória e chaves mostram estado, origem e segurança.
- **Animação:** transições curtas e discretas em drawers, loading e troca de contexto; sem movimento ornamental contínuo.
- **Tipografia:** sans-serif legível para interface e fonte monoespaçada apenas para chaves, comandos e dados técnicos.
- **Essência da marca:** parceira de escrita narrativa que sustenta mundos complexos sem tomar o controle da autora; íntima, consistente, protetora.

## Estrutura principal
- `src/`: aplicação React, telas, drawers, tipos, serviços de API e motores narrativos.
- `server.ts`: API Express, autenticação, sessões, histórias, chaves e endpoints narrativos.
- `server/`: provedores de IA, criptografia, banco, memória, busca, backups e segurança de armazenamento.
- `data/`: banco de execução local e diretório de backups, mantidos fora do pacote de migração com dados reais.
- `public/`: ícones, PWA e assets de prompts/documentação.

## Entrega técnica
A primeira entrega deve iniciar, compilar e exibir a ELLY.ia no Preview. Em seguida, as melhorias de sessão, fallback de chaves e memória serão validadas com os testes existentes e novos testes focados. Nenhuma chave real ou dado privado será colocado no código, no Git ou no frontend.

## Escopo prioritário autorizado — memória persistente e narrativa profunda
- A memória persistida continua sendo a fonte integral: nenhuma compactação de prompt pode sobrescrever ou apagar registros SQLite.
- Cada versão de memória deve preservar o snapshot completo, incluindo dimensão, personagem/alvo, testemunhas, exclusões, polaridade e estado epistêmico, categoria, importância, estado de resolução, impacto emocional, tags, contradições e origem.
- Exclusões de memória são soft delete e criam snapshot versionado antes da exclusão para permitir recuperação segura.
- A seleção contextual deve priorizar promessas, segredos, traumas, mudanças de relação, evoluções e conhecimento individual, mas possuir orçamento finito; memórias longas podem ser compactadas apenas na representação enviada ao modelo.
- O prompt deve manter a barreira “quem sabe o quê” e o isolamento por personagem, testemunha, ausente e narrador ativo.
- A extração assíncrona deve permanecer recuperável por log/retry/idempotência; falhas não podem apagar a resposta salva nem bloquear a continuidade manual.
- A extração 4D utiliza fila SQLite persistente com fingerprint por história/turno, claim concorrente único, estados queued/running/succeeded/failed e backoff curto.
- Memórias preservam IDs de personagem, alvo, testemunhas e excluídos em colunas aditivas, sem remover nomes, apelidos ou dados legados.
- A validação inclui seleção limitada, orçamento, isolamento, deduplicação, versionamento/restauração, exclusão recuperável, extração e continuidade emocional.
