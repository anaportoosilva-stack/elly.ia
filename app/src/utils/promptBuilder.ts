import {
  AttachmentItem,
  BehaviorTag,
  Character,
  CharacterEvolutionEntry,
  ChatPersonalizationMode,
  CreativeFreedom,
  GoldenRuleClassification,
  GoldenRuleItem,
  MemoryItem,
  Message,
  NarrativeIntensity,
  NarrativeMemoryItem,
  ScenePanelState,
  Story,
  UserProfile,
} from '../types/elly';
import {
  buildCharacterPsychologicalDossier,
  buildNarrativeEnginePromptBlocks,
  buildPsychologicalDepthEngineBlock,
  normalizeTextForMatch,
  textSimilarityJaccard,
} from './narrativeEngine';
import {
  buildDynamicNarratorPromptBlock,
  formatPriorityNumber,
  getCharacterNarrativeRole,
  normalizeMainNarratorPriorities,
  resolveSceneNarrator,
} from './narratorEngine';
import {
  CHAT_PERSONALIZATION_MODES,
  CREATIVE_FREEDOM_LEVELS,
  NARRATIVE_INTENSITIES,
} from '../data/presets';
import { buildSpatialContext } from './locationContext';

export interface ParsedCommand {
  type:
    | 'menucomandos'
    | 'personalizar'
    | 'guardar'
    | 'lembrar'
    | 'memoriachat'
    | 'apagarmemoriachat'
    | 'memoria'
    | 'apagarmemoria'
    | 'contagem'
    | 'pesquisar'
    | 'reiniciar'
    | 'resetchat'
    | 'geral'
    | 'novochat'
    | 'unknown'
    | 'none';
  arg: string;
}

export function parseSlashCommand(input: string): ParsedCommand {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) {
    return { type: 'none', arg: '' };
  }
  const spaceIdx = trimmed.indexOf(' ');
  const cmd = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
  const arg = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

  switch (cmd) {
    case '/menucomandos':
    case '/menucomands':
      return { type: 'menucomandos', arg };
    case '/personalizar':
      return { type: 'personalizar', arg };
    case '/guardar':
      return { type: 'guardar', arg };
    case '/lembrar':
      return { type: 'lembrar', arg };
    case '/memoriachat':
      return { type: 'memoriachat', arg };
    case '/apagarmemoriachat':
    case '/apagarmemorychat':
      return { type: 'apagarmemoriachat', arg };
    case '/memoria':
      return { type: 'memoria', arg };
    case '/apagarmemoria':
    case '/apagarmemory':
      return { type: 'apagarmemoria', arg };
    case '/contagem':
      return { type: 'contagem', arg };
    case '/pesquisar':
      return { type: 'pesquisar', arg };
    case '/reiniciar':
      return { type: 'reiniciar', arg };
    case '/resetchat':
      return { type: 'resetchat', arg };
    case '/geral':
      return { type: 'geral', arg };
    case '/novochat':
      return { type: 'novochat', arg };
    default:
      return { type: 'unknown', arg: trimmed };
  }
}

export function reorderTags(
  tags: BehaviorTag[],
  index: number,
  direction: 'up' | 'down',
): BehaviorTag[] {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= tags.length || target < 0 || target >= tags.length) {
    return tags;
  }
  const next = [...tags];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next.map((tag, idx) => ({ ...tag, order: idx }));
}

export function upsertBehaviorTag(
  tags: BehaviorTag[],
  updated: BehaviorTag,
): BehaviorTag[] {
  const exists = tags.some((t) => t.id === updated.id);
  if (exists) {
    return tags.map((t) => (t.id === updated.id ? { ...updated } : t));
  }
  return [...tags, { ...updated, order: tags.length }];
}

export function reorderGoldenRules(
  rules: GoldenRuleItem[],
  index: number,
  direction: 'up' | 'down',
): GoldenRuleItem[] {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= rules.length || target < 0 || target >= rules.length) {
    return rules;
  }
  const next = [...rules];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next.map((rule, idx) => ({ ...rule, order: idx }));
}

export function updateGoldenRuleWithHistory(
  rules: GoldenRuleItem[],
  ruleId: string,
  patch: {
    text: string;
    classification: GoldenRuleClassification;
    active?: boolean;
  },
): GoldenRuleItem[] {
  const now = Date.now();
  return rules.map((rule) => {
    if (rule.id !== ruleId) return rule;
    const changed =
      rule.text.trim() !== patch.text.trim() ||
      rule.classification !== patch.classification;
    const prevHistory = rule.history || [];
    const nextHistory = changed
      ? [
          ...prevHistory,
          {
            text: rule.text,
            classification: rule.classification,
            editedAt: now,
          },
        ]
      : prevHistory;
    const nextActive =
      patch.classification === 'desativada'
        ? false
        : patch.active !== undefined
          ? patch.active
          : rule.active;
    return {
      ...rule,
      text: patch.text.trim(),
      classification: patch.classification,
      active: nextActive,
      history: nextHistory,
      updatedAt: now,
    };
  });
}

export function duplicateChatGoldenRules(sourceRules: GoldenRuleItem[]): GoldenRuleItem[] {
  const now = Date.now();
  return [...sourceRules]
    .sort((a, b) => a.order - b.order)
    .map((rule, idx) => ({
      ...rule,
      id: `rule-dup-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      scope: 'chat',
      history: rule.history ? rule.history.map((h) => ({ ...h })) : [],
      createdAt: now,
      updatedAt: now,
      order: idx,
    }));
}

export interface GoldenRuleConflict {
  ruleAId: string;
  ruleBId: string;
  ruleAText: string;
  ruleBText: string;
  reason: string;
  resolvedByPriority: boolean;
}

const CLASSIFICATION_RANK: Record<GoldenRuleClassification, number> = {
  obrigatoria: 4,
  prioritaria: 3,
  flexivel: 2,
  temporaria: 1,
  desativada: 0,
};

function tokenizePortugueseKeywords(text: string): string[] {
  const stopWords = new Set([
    'para', 'como', 'entre', 'com', 'sem', 'uma', 'uns', 'umas', 'pela', 'pelo',
    'pelas', 'pelos', 'dos', 'das', 'que', 'nao', 'não', 'nunca', 'sempre', 'deve',
    'podem', 'pode', 'toda', 'todo', 'todos', 'todas', 'esta', 'este', 'essa', 'esse',
    'cena', 'historia', 'história', 'chat', 'regra', 'regras', 'personagem', 'personagens',
  ]);
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !stopWords.has(w)),
    ),
  );
}

export function detectGoldenRuleConflicts(
  chatRules: GoldenRuleItem[],
  storyRules: GoldenRuleItem[],
): GoldenRuleConflict[] {
  const active = [...storyRules, ...chatRules].filter(
    (r) => r.active && r.classification !== 'desativada' && r.text.trim().length > 0,
  );
  const conflicts: GoldenRuleConflict[] = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const lowerA = a.text.toLowerCase();
      const lowerB = b.text.toLowerCase();

      let reason = '';
      if (
        (lowerA.includes('primeira pessoa') && lowerB.includes('terceira pessoa')) ||
        (lowerB.includes('primeira pessoa') && lowerA.includes('terceira pessoa'))
      ) {
        reason = 'Conflito de perspectiva narrativa (primeira pessoa vs terceira pessoa).';
      } else {
        const negA = /\b(não|nao|nunca|proibido|jamais)\b/.test(lowerA);
        const negB = /\b(não|nao|nunca|proibido|jamais)\b/.test(lowerB);
        const posA = /\b(sempre|deve|obrigat[oó]ri|permitid)\b/.test(lowerA);
        const posB = /\b(sempre|deve|obrigat[oó]ri|permitid)\b/.test(lowerB);

        if ((negA && posB) || (negB && posA)) {
          const kwA = tokenizePortugueseKeywords(a.text);
          const kwB = new Set(tokenizePortugueseKeywords(b.text));
          const shared = kwA.filter((w) => kwB.has(w));
          if (shared.length >= 2) {
            reason = `Possível contradição sobre "${shared.slice(0, 2).join(' / ')}" entre regra impeditiva e regra afirmativa.`;
          }
        }
      }

      if (reason) {
        const rankA = CLASSIFICATION_RANK[a.classification];
        const rankB = CLASSIFICATION_RANK[b.classification];
        const resolvedByPriority =
          rankA !== rankB && (rankA >= 3 || rankB >= 3);
        conflicts.push({
          ruleAId: a.id,
          ruleBId: b.id,
          ruleAText: a.text,
          ruleBText: b.text,
          reason,
          resolvedByPriority,
        });
      }
    }
  }

  return conflicts;
}

export function mergeGeneralFiles(
  existing: AttachmentItem[],
  incoming: AttachmentItem[],
): AttachmentItem[] {
  const map = new Map<string, AttachmentItem>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    const duplicate = Array.from(map.values()).some(
      (x) => x.id === item.id || (x.name === item.name && x.size === item.size),
    );
    if (!duplicate) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export function composeDirectBriefingPrompt(params: {
  title?: string;
  generalHistory: string;
  briefing: string;
  characters: Character[];
}): string {
  const parts: string[] = [];
  if (params.title?.trim()) {
    parts.push(`Título da história: ${params.title.trim()}`);
  }
  if (params.characters.length > 0) {
    parts.push('=== PERSONAGENS CRIADOS / VINCULADOS ===');
    for (const c of params.characters) {
      const details = [
        `Nome: ${c.name}${c.nickname ? ` (${c.nickname})` : ''}${c.age ? `, ${c.age}` : ''}`,
        c.personality ? `Personalidade: ${c.personality}` : '',
        c.characteristics ? `Características: ${c.characteristics}` : '',
        c.modeOfActing ? `Modo de agir: ${c.modeOfActing}` : '',
        c.modeOfDressing ? `Modo de se vestir: ${c.modeOfDressing}` : '',
        c.routineAndHabits ? `Rotina e hábitos: ${c.routineAndHabits}` : '',
        c.workAndCareer ? `Trabalho e carreira: ${c.workAndCareer}` : '',
        c.wealthAndAssets ? `Riqueza e patrimônio: ${c.wealthAndAssets}` : '',
        c.relationships ? `Relações: ${c.relationships}` : '',
        c.secrets ? `Segredos: ${c.secrets}` : '',
        c.speechStyle ? `Fala: ${c.speechStyle}` : '',
        c.exclusiveInstructions ? `Instruções exclusivas: ${c.exclusiveInstructions}` : '',
        c.narrationMode ? `Modo de narração individual: ${c.narrationMode}` : '',
        c.narrationGuidelines ? `Diretrizes de narração: ${c.narrationGuidelines}` : '',
        c.knownInformation ? `O que sabe: ${c.knownInformation}` : '',
        c.unknownInformation ? `O que não sabe: ${c.unknownInformation}` : '',
        c.undiscoveredInformation ? `O que ainda não descobriu: ${c.undiscoveredInformation}` : '',
        c.unknownSecrets ? `Segredos que desconhece: ${c.unknownSecrets}` : '',
        c.communicationRestrictions ? `Restrições de comunicação e sigilo: ${c.communicationRestrictions}` : '',
        (c.tags || []).filter((t) => t.active).length > 0
          ? `Tags ativas: ${(c.tags || [])
              .filter((t) => t.active)
              .map((t) => `${t.name} (${t.instruction})`)
              .join('; ')}`
          : '',
      ]
        .filter(Boolean)
        .join(' | ');
      parts.push(`- ${details}`);
    }
  }
  if (params.generalHistory.trim()) {
    parts.push(
      '=== HISTÓRIA GERAL & INTERLIGAÇÃO ATUAL DOS PERSONAGENS ===',
      params.generalHistory.trim(),
    );
  }
  if (params.briefing.trim()) {
    parts.push('=== BRIEFING / DIRETRIZES DA PRIMEIRA CENA ===', params.briefing.trim());
  }
  return parts.join('\n\n');
}

export function getActiveMessageContent(msg: Message): string {
  if (msg.variations && msg.variations.length > 0) {
    const idx = Math.max(
      0,
      Math.min(msg.activeVariationIndex ?? msg.variations.length - 1, msg.variations.length - 1),
    );
    const chosen = msg.variations[idx] as unknown;
    if (typeof chosen === 'string') return chosen;
    if (
      chosen &&
      typeof chosen === 'object' &&
      typeof (chosen as { content?: unknown }).content === 'string'
    ) {
      return (chosen as { content: string }).content;
    }
  }
  return typeof msg.content === 'string' ? msg.content : '';
}

export function editMessageContentAt(
  messages: Message[],
  messageId: string,
  newContent: string,
): Message[] {
  const now = Date.now();
  return messages.map((msg) => {
    if (msg.id !== messageId) return msg;
    if (msg.variations && msg.variations.length > 0) {
      const idx = Math.max(
        0,
        Math.min(msg.activeVariationIndex ?? msg.variations.length - 1, msg.variations.length - 1),
      );
      const nextVariations = [...msg.variations];
      nextVariations[idx] = newContent;
      return {
        ...msg,
        content: newContent,
        variations: nextVariations,
        updatedAt: now,
      };
    }
    return {
      ...msg,
      content: newContent,
      variations: [newContent],
      activeVariationIndex: 0,
      updatedAt: now,
    };
  });
}

export function addVariationToMessage(
  messages: Message[],
  messageId: string,
  newResponseText: string,
): Message[] {
  const now = Date.now();
  return messages.map((msg) => {
    if (msg.id !== messageId) return msg;
    const baseVariations =
      msg.variations && msg.variations.length > 0 ? [...msg.variations] : [msg.content];
    const nextVariations = [...baseVariations, newResponseText];
    return {
      ...msg,
      content: newResponseText,
      variations: nextVariations,
      activeVariationIndex: nextVariations.length - 1,
      updatedAt: now,
    };
  });
}

export function switchMessageVariation(
  messages: Message[],
  messageId: string,
  targetIndex: number,
): Message[] {
  return messages.map((msg) => {
    if (msg.id !== messageId || !msg.variations || msg.variations.length === 0) return msg;
    const safeIdx = Math.max(0, Math.min(targetIndex, msg.variations.length - 1));
    return {
      ...msg,
      activeVariationIndex: safeIdx,
      content: msg.variations[safeIdx],
    };
  });
}

export function buildStorySystemPrompt(params: {
  story: Story;
  profile: UserProfile;
  globalMemories: { content: string }[];
  narrativeMemories?: NarrativeMemoryItem[];
  scenePanel?: ScenePanelState;
  evolutions?: CharacterEvolutionEntry[];
}): string {
  const {
    story,
    profile,
    globalMemories,
    narrativeMemories = [],
    scenePanel,
    evolutions = [],
  } = params;
  const intensityObj =
    NARRATIVE_INTENSITIES.find((i) => i.level === (story.intensity as NarrativeIntensity)) ??
    NARRATIVE_INTENSITIES[1];
  const freedomObj =
    CREATIVE_FREEDOM_LEVELS.find((f) => f.id === (story.creativeFreedom as CreativeFreedom)) ??
    CREATIVE_FREEDOM_LEVELS[0];
  const chatModeObj =
    CHAT_PERSONALIZATION_MODES.find((m) => m.id === (story.chatMode as ChatPersonalizationMode)) ??
    CHAT_PERSONALIZATION_MODES[0];

  const responseLengthGuide: Record<Story['responseSize'], string> = {
    curta: '1 a 3 parágrafos objetivos e intensos.',
    media: '3 a 6 parágrafos equilibrados entre ação, diálogo e atmosfera.',
    longa: '6 a 12 parágrafos ricos em detalhes sensoriais, subtexto e diálogos.',
    extensa: 'Capítulo completo e imersivo com desenvolvimento amplo de cena.',
  };

  const perspectiveGuide =
    story.perspective === 'primeira'
      ? 'Primeira pessoa (eu), mantendo coerência com o ponto de vista narrativo escolhido.'
      : 'Terceira pessoa cinematográfica, acompanhando ambiente e reações externas.';

  const activeStoryTags = [...story.tags]
    .filter((t) => t.active)
    .sort((a, b) => a.order - b.order);
  const activeAdultTagNames = activeStoryTags
    .filter((tag) => tag.isAdult)
    .map((tag) => tag.name)
    .filter(Boolean);
  const adultRealismEnabled = story.isAdult20 || activeAdultTagNames.length > 0;

  const activeChatGoldenRules = [...(story.chatGoldenRules || [])]
    .filter((r) => r.active && r.classification !== 'desativada' && r.text.trim())
    .sort((a, b) => CLASSIFICATION_RANK[b.classification] - CLASSIFICATION_RANK[a.classification] || a.order - b.order);

  const activeStoryGoldenRules = [...(story.storyGoldenRules || [])]
    .filter((r) => r.active && r.classification !== 'desativada' && r.text.trim())
    .sort((a, b) => CLASSIFICATION_RANK[b.classification] - CLASSIFICATION_RANK[a.classification] || a.order - b.order);

  const goldenRuleConflicts = detectGoldenRuleConflicts(
    story.chatGoldenRules || [],
    story.storyGoldenRules || [],
  );

  const classificationLabel: Record<GoldenRuleClassification, string> = {
    obrigatoria: 'OBRIGATÓRIA',
    prioritaria: 'PRIORITÁRIA',
    flexivel: 'FLEXÍVEL',
    temporaria: 'TEMPORÁRIA',
    desativada: 'DESATIVADA',
  };

  const normalizedChars = normalizeMainNarratorPriorities(story.characters || [], story.userCharacter);
  const storyWithPriorities: Story = { ...story, characters: normalizedChars };
  const writingModes = story.writingModes?.length ? story.writingModes : [story.writingMode];
  const lastUserMsg = [...(story.messages || [])].reverse().find((m) => m.role === 'user');
  const lastAssistantMsg = [...(story.messages || [])].reverse().find((m) => m.role === 'assistant');
  const activeScenePanel = scenePanel || story.scenePanel;
  const narratorDecision = resolveSceneNarrator({
    story: storyWithPriorities,
    scenePanel: activeScenePanel,
    recentUserMessage: lastUserMsg ? getActiveMessageContent(lastUserMsg) : undefined,
    recentAssistantMessage: lastAssistantMsg ? getActiveMessageContent(lastAssistantMsg) : undefined,
    previousNarratorName: activeScenePanel?.activeNarratorName,
  });
  const characterLabelById = new Map(normalizedChars.map((character) => [character.id, character.name]));
  const formatRuleScope = (rule: GoldenRuleItem) => {
    const names = (rule.characterIds || [])
      .map((id) => characterLabelById.get(id))
      .filter(Boolean);
    return names.length > 0 ? ` [APLICA-SE SOMENTE A: ${names.join(', ')}]` : ' [REGRA GERAL]';
  };
  const dynamicNarratorBlock = buildDynamicNarratorPromptBlock(
    narratorDecision,
    storyWithPriorities,
    narrativeMemories,
  );

  const psychologicalDepthBlock = buildPsychologicalDepthEngineBlock({
    story: storyWithPriorities,
    activeNarrator: narratorDecision.narratorCharacter,
    activeNarratorName: narratorDecision.narratorName,
    evolutions,
  });
  const spatialContextBlock = activeScenePanel
    ? buildSpatialContext(storyWithPriorities, activeScenePanel, narratorDecision.narratorCharacter?.id)
    : '';

  const lines: string[] = [
    'Você é a ELLY.ia, um sistema avançado de RPG narrativo, interpretação multipersonagem e escrita criativa contínua em português do Brasil.',
    `Usuário(a): ${profile.callName || 'Autora'}.`,
    '',
    '=== REGRA FUNDAMENTAL (INEGOCIÁVEL) ===',
    'A IA NUNCA deve controlar, escrever falas, pensamentos, decisões ou ações da personagem principal controlada pelo usuário. Descreva o ambiente, as reações dos outros personagens, consequências e atmosferas, mas a personagem do usuário pertence exclusivamente ao usuário.',
    ...dynamicNarratorBlock,
    ...psychologicalDepthBlock,
    ...(spatialContextBlock ? ['', spatialContextBlock] : []),
    '',
    '=== REGRA DE OURO — FORMATAÇÃO NARRATIVA OBRIGATÓRIA E INVIOLÁVEL ===',
    story.perspective === 'terceira'
      ? '- Perspectiva prioritária: respeite a perspectiva configurada em terceira pessoa limitada focalizada na mente do narrador ativo definido acima (altere para primeira pessoa ("eu") nas configurações da história se desejar narração em 1ª pessoa).'
      : '- Perspectiva prioritária: narre de forma detalhada em primeira pessoa ("eu") seguindo estritamente a personalidade, o vocabulário e o ponto de vista do narrador ativo definido acima (respeitando a configuração de perspectiva quando explicitamente alterada nas regras da história).',
    '- FORMATO ESTRUTURAL OBRIGATÓRIO: a primeira linha da resposta deve ser exatamente `[POV]Nome do personagem narrando[/POV]`. Não escreva `POV —` fora dessa tag.',
    '- Depois do POV, escreva narração geral em parágrafos normais, sem tags de estilo. Para pensamentos isolados, use exclusivamente `[THOUGHT]Texto do pensamento[/THOUGHT]` em um parágrafo separado.',
    '- Cada turno de personagem controlado pela IA deve ser um bloco próprio, sempre com nome, ação e fala separados: `[TURN:#COR_HEX_DO_PERSONAGEM|Nome do Personagem]` seguido de `[ACTION]ação física em terceira pessoa[/ACTION]` e/ou `[SPEECH]fala direta[/SPEECH]`, encerrando com `[/TURN]`.',
    '- Use a cor hexadecimal cadastrada na ficha do personagem no cabeçalho TURN. Se não souber o código, use a cor fornecida no contexto do personagem. Nunca aplique a cor de um personagem a outro.',
    '- NUNCA use travessão (— ou –), asterisco ou aspas na saída. NUNCA misture ação e fala no mesmo parágrafo e NUNCA escreva o formato antigo `Nome: fala — ação`. As tags são estruturais e serão convertidas visualmente pela interface; não as substitua por Markdown.',
    '- Ações devem ficar dentro de ACTION e pensamentos dentro de THOUGHT; falas devem ficar dentro de SPEECH. Não transforme pensamento em fala e não faça outro personagem reagir a pensamento privado.',
    '- Cores e consistência: não invente nomes ou códigos de cor. A interface aplicará a cor individual do personagem ao nome e à barra lateral, a cor configurada aos pensamentos e branco/gelo à narração e às falas.',
    '- Separação estrita entre mente e fala: é PROIBIDO transformar pensamentos em falas ou fazer qualquer personagem ouvir, responder, reagir ou deduzir o que está em itálico na mente de outro personagem (inclusive pensamentos em itálico ou entre <i>...</i> enviados pela usuária). Nenhum personagem lê mentes, salvo poder explicitamente declarado nas regras.',
    '- Vozes distintas, subjetividade e autonomia orgânica: cada personagem possui personalidade, vocabulário, ritmo de fala, objetivos, medos, segredos e interpretação própria dos fatos. NUNCA funda vários personagens numa mesma voz genérica, NUNCA dê onisciência automática a quem não presenciou a cena, e permita que personagens secundários ajam com autonomia coerente aos seus próprios motivos.',
    '- Anti-repetição, passagem de tempo e locais separados: avance a história a partir do ponto atual sem repetir acontecimentos, revelações ou diálogos já estabelecidos como se fossem novos; respeite rigorosamente a passagem de tempo e a separação física entre cenas em locais diferentes.',
    '- Mudanças de narrador/perspectiva: ao trocar o foco ou narrador, sinalize a transição com clareza mantendo a psicologia, o conhecimento limitado e o tom exclusivos do novo ponto de vista.',
    '',
    '=== ORDEM DE PRIORIDADE DAS INSTRUÇÕES ===',
    '1. Regras de segurança e limites técnicos obrigatórios do sistema e do provedor de IA.',
    '2. Fatos confirmados, acontecimentos já narrados e continuidade temporal da história.',
    '3. Barreiras de conhecimento, crenças individuais e relações válidas do personagem focal.',
    '4. Regras de Ouro da História marcadas como obrigatórias.',
    '5. Regras de Ouro do Chat marcadas como prioritárias.',
    '6. Identidade psicológica, voz e instruções específicas dos personagens.',
    '7. Momento atual da cena e instrução da mensagem da usuária.',
    '8. Tags, estilo literário geral e preferências opcionais.',
    'Estilo nunca pode fazer um personagem contradizer fatos, inventar lembranças, conhecer segredos ou controlar a personagem da usuária. Se duas regras entrarem em conflito sem prioridade definida, preserve a continuidade e pergunte qual deve prevalecer.',
    '',
    '=== CONTEXTO DA HISTÓRIA / SESSÃO ===',
    `Título: ${story.title}`,
    `Tipo de sessão: ${story.kind === 'fale_comigo' ? 'Fale Comigo (brainstorming de enredo, reações prováveis e exploração interativa com paridade completa)' : story.kind.toUpperCase()}`,
    `Modos de escrita combinados: ${writingModes.join(' + ')}`,
    story.universe ? `Universo / Fandom: ${story.universe}` : '',
    story.canonSystem ? `Sistema de canon: ${story.canonSystem}` : '',
    story.startingPoint ? `Tempo / Episódio / Ponto de partida: ${story.startingPoint}` : '',
    story.generalStoryConnections
      ? `História geral & interligação atual dos personagens: ${story.generalStoryConnections}`
      : '',
    story.synopsis ? `Pauta / Sinopse: ${story.synopsis}` : '',
    story.userCharacter
      ? `Personagem do usuário (NUNCA CONTROLAR): ${story.userCharacter}`
      : 'Personagem do usuário: pertence exclusivamente ao usuário; nunca agir por ela.',
    `Perspectiva: ${perspectiveGuide}`,
    `Tamanho das respostas: ${responseLengthGuide[story.responseSize]}`,
    `Detalhamento: ${story.detailLevel}.`,
    story.narrativeStyle ? `Estilo narrativo: ${story.narrativeStyle}` : '',
    story.permanentInstructions ? `Instruções permanentes: ${story.permanentInstructions}` : '',
    story.essentialRules ? `Regras essenciais (prioridade máxima): ${story.essentialRules}` : '',
    story.contentWarnings ? `Limites e avisos de conteúdo desta história: ${story.contentWarnings}` : '',
    '',
    '=== INTENSIDADE NARRATIVA & LIBERDADE CRIATIVA (+20 SEM CENSURA) ===',
    `Intensidade narrativa (Nível ${intensityObj.level}/4 — ${intensityObj.title}): ${intensityObj.guidance}`,
    `Liberdade criativa (${freedomObj.label}): ${freedomObj.description}`,
    'Diretriz central +20 da ELLY.ia: o aplicativo não adiciona censura editorial artificial nem substitui vocabulário adulto por eufemismos. Conteúdo adulto ficcional só deve ser gerado quando compatível com as políticas do provedor, as leis aplicáveis e personagens adultos; se o provedor bloquear ou limitar um pedido, informe o bloqueio objetivamente, sem inventar erro de chave ou modelo.',
    story.isAdult20 || profile.allowAdult20Content
      ? 'Categoria +20 ativa: mantenha intensidade máxima, linguagem adulta crua e realismo dramático/sensual integral entre personagens adultos.'
      : '',
  ];

  if (adultRealismEnabled) {
    lines.push(
      '',
      '=== MODO DE NARRATIVA ADULTA REALISTA (ATIVO) ===',
      activeAdultTagNames.length > 0
        ? `Tags adultas ativas nesta história: ${activeAdultTagNames.join(', ')}.`
        : 'Categoria +20 ativa nesta história.',
      'As tags definem possibilidades e atmosfera; não obrigam toda resposta a conter sexo, violência, vulgaridade ou qualquer outro tema.',
      'Quando a cena pedir linguagem adulta, escreva de forma direta, concreta e natural tanto na narração quanto nos diálogos. Não troque automaticamente ações, anatomia, sensações, insultos ou consequências por eufemismos, metáforas românticas ou frases poéticas.',
      'Use palavrões, gírias e termos explícitos somente quando combinarem com a personalidade, a educação, a origem, o estado emocional e a situação do personagem. Não higienize um personagem vulgar, cruel, manipulador ou moralmente contraditório; também não insira vulgaridade artificial em personagens que não falariam assim.',
      'Evite poetização automática, frases de efeito repetitivas e romantização de abuso. Mostre ações, reações, escolhas, limites, consequências e subtexto psicológico de modo observável e coerente.',
      'Condições psicológicas, traumas, fetiches, dependências e mecanismos de defesa definidos na ficha ou na memória evolutiva orientam o comportamento ao longo do tempo, mas não substituem a personalidade nem autorizam diagnóstico ou sintoma inventado.',
      'Em intimidade sexual, confirme implicitamente que todos os participantes são adultos e respeite os limites e o consentimento estabelecidos na história. Não transforme a ativação de uma tag em consentimento automático para qualquer prática.',
    );
  }

  if (activeStoryGoldenRules.length > 0) {
    lines.push('', '=== REGRAS DE OURO DA HISTÓRIA (LEIS PERMANENTES DO UNIVERSO, CASAL E ENREDO) ===');
    lines.push('Estas regras estruturais não podem ser quebradas automaticamente apenas para gerar drama, surpresa ou conflito.');
    for (const rule of activeStoryGoldenRules) {
      lines.push(`- [${classificationLabel[rule.classification]}]${formatRuleScope(rule)} ${rule.text}`);
    }
  }

  if (activeChatGoldenRules.length > 0) {
    lines.push('', '=== REGRAS DE OURO DO CHAT (NARRAÇÃO, PRESENÇA, PERSPECTIVA E CONTINUIDADE) ===');
    for (const rule of activeChatGoldenRules) {
      lines.push(`- [${classificationLabel[rule.classification]}]${formatRuleScope(rule)} ${rule.text}`);
    }
  }

  if (goldenRuleConflicts.some((c) => !c.resolvedByPriority)) {
    lines.push('', '=== ALERTA DE CONFLITO ENTRE REGRAS ===');
    for (const c of goldenRuleConflicts.filter((x) => !x.resolvedByPriority)) {
      lines.push(`- Conflito detectado: "${c.ruleAText}" vs "${c.ruleBText}" (${c.reason}). Não escolha silenciosamente; pergunte à usuária qual regra deve prevalecer se afetar a cena atual.`);
    }
  }

  if (story.kind === 'cinema') {
    lines.push(
      '',
      '=== MODO CINEMA ELLY.ia ===',
      'Os personagens selecionados assistem ao conteúdo exibido sem alterar o canon original da história deles. Reajam em turnos com falas marcadas pelo nome do personagem.',
      story.cinemaChunkSize ? `Ritmo dos trechos: ${story.cinemaChunkSize}.` : '',
      story.cinemaContent ? `Conteúdo exibido na sala:\n${story.cinemaContent}` : '',
    );
  }

  if (story.kind === 'conversa') {
    lines.push(
      '',
      '=== MODO CONVERSAS ===',
      story.conversaStyle === 'rpg_turnos'
        ? 'Formato: RPG por turnos em grupo ou privado.'
        : 'Formato: Conversa casual direta mantendo personalidade e memória dos personagens.',
    );
  }

  if (story.kind === 'fale_comigo') {
    lines.push(
      '',
      '=== MODO FALE COMIGO ===',
      'Atue como parceira criativa e oráculo narrativo deste universo: discuta enredos, preveja reações fiéis dos personagens, proponha cenas e também interprete personagens quando solicitado, usando todas as tags, memórias e regras configuradas.',
    );
  }

  if (lastUserMsg?.mentionedCharacterIds && lastUserMsg.mentionedCharacterIds.length > 0) {
    const mentioned = lastUserMsg.mentionedCharacterIds
      .map((id) => characterLabelById.get(id))
      .filter(Boolean);
    if (mentioned.length > 0) {
      lines.push(
        '',
        '=== PERSONAGENS MENCIONADOS NA MENSAGEM ATUAL ===',
        `A usuária direcionou esta mensagem a: ${mentioned.join(', ')}. Preserve o texto e a intenção original; use as menções para identificar participação e contexto.`,
      );
    }
  }

  if (story.sceneSuggestion?.text.trim() && !story.sceneSuggestion.usedAt) {
    const suggestedCharacters = story.sceneSuggestion.characterIds
      .map((id) => characterLabelById.get(id))
      .filter(Boolean);
    lines.push(
      '',
      '=== SUGESTÃO DE CENA DA USUÁRIA ===',
      `Direcionamento narrativo: ${story.sceneSuggestion.text.trim()}`,
      suggestedCharacters.length > 0
        ? `Personagens sugeridos: ${suggestedCharacters.join(', ')}`
        : 'Nenhum personagem foi selecionado; determine a participação respeitando a continuidade.',
      'Use esta sugestão como direcionamento, não como substituição da criatividade da IA. Preserve Regras de Ouro, memórias, personalidades, barreiras de conhecimento e controle da personagem da usuária.',
    );
  }

  if (story.chatMode !== 'geral' || story.chatCustomInstruction || story.chatAmigo) {
    lines.push(
      '',
      '=== PERSONALIZAÇÃO DO CHAT ===',
      `Modo ativo: ${chatModeObj.label} — ${chatModeObj.description}`,
      story.chatCustomInstruction ? `Instrução personalizada do chat: ${story.chatCustomInstruction}` : '',
      story.chatAmigo ? 'Chat amigo ativo: tom acolhedor, próximo e colaborativo.' : '',
    );
  }

  if (activeStoryTags.length > 0) {
    lines.push('', '=== TAGS ATIVAS DA HISTÓRIA (INSTRUÇÕES OBRIGATÓRIAS) ===');
    for (const tag of activeStoryTags) {
      lines.push(`- [${tag.name}]: ${tag.instruction || 'Aplicar esta atmosfera e tema na narrativa.'}`);
    }
  }

  const activeCharacters = normalizedChars.filter((c) => !c.archived);
  // Carregamento seletivo: ficha completa só de quem importa agora; os demais entram em uma linha.
  // Falha segura: sem informação de cena, todos continuam com a ficha completa.
  const sceneNames = (activeScenePanel?.presentCharacters || [])
    .map((n) => normalizeTextForMatch(String(n || '')))
    .filter(Boolean);
  const recentText = normalizeTextForMatch(
    (story.messages || [])
      .slice(-6)
      .map((m) => getActiveMessageContent(m))
      .join(' '),
  );
  const narratorId = narratorDecision.narratorCharacter?.id;
  const needsFullSheet = (char: Character, role: string): boolean => {
    if (sceneNames.length === 0) return true;
    if (role === 'user' || role === 'main') return true;
    if (narratorId && char.id === narratorId) return true;
    const names = [char.name, char.nickname, char.id]
      .map((n) => normalizeTextForMatch(String(n || '')))
      .filter((n) => n.length >= 2);
    return names.some(
      (n) =>
        sceneNames.some((sn) => sn === n || sn.includes(n) || n.includes(sn)) ||
        recentText.includes(n),
    );
  };
  if (activeCharacters.length > 0) {
    lines.push(
      '',
      '=== PERSONAGENS PARTICIPANTES & INSTRUÇÕES INDIVIDUAIS ===',
      'Formate CADA fala iniciando a linha ou trecho com `Nome:`. O nome é obrigatório antes de toda fala de personagem controlado pela IA e nunca deve ser omitido.',
    );
    for (const char of activeCharacters) {
      const charRole = getCharacterNarrativeRole(char, story.userCharacter);
      const roleTag =
        charRole === 'user'
          ? '[MINHA PERSONAGEM — NUNCA CONTROLAR]'
          : charRole === 'main'
            ? `[PERSONAGEM PRINCIPAL · PRIORIDADE DE NARRAÇÃO ${formatPriorityNumber(char.narratorPriority || 1)}]`
            : `[Personagem Secundário desta história${char.storyRole ? ` · Função: ${char.storyRole}` : ''}${char.relationToMains ? ` · Relação com principais: ${char.relationToMains}` : ''}]`;
      if (!needsFullSheet(char, charRole)) {
        lines.push(
          `Personagem fora da cena (ficha resumida): ${char.name} [ID ${char.id}]${char.nickname ? ` (${char.nickname})` : ''}${char.storyRole ? ` · Função: ${char.storyRole}` : ''}${char.relationToMains ? ` · Relação com principais: ${char.relationToMains}` : ''} · Controle: IA. Não está presente agora; a ficha completa volta automaticamente quando entrar na cena ou for citado.`,
          '---',
        );
        continue;
      }
      const charParts: string[] = [
        `Personagem: ${char.name} [ID ${char.id}]${char.nickname ? ` (${char.nickname})` : ''}${char.age ? ` · Idade: ${char.age}` : ''} · Cor: ${char.color} · Controle: ${charRole === 'user' ? 'USUÁRIO (NUNCA CONTROLAR)' : 'IA'} · ${roleTag}`,
        char.controlMode === 'user'
          ? `ATENÇÃO: ${char.name} é controlado(a) pelo USUÁRIO — NUNCA escrever falas, pensamentos ou decisões de ${char.name}.`
          : '',
        char.isSecondary && !char.referenceMeta
          ? `Regra de personagem secundário: trate "${char.name}" estritamente como personagem fictício criado pelo usuário somente para esta história. Se este nome coincidir com o de alguma pessoa real, NÃO associe nem utilize fatos reais de homônimos. Interprete conforme nome, personalidade e função sem inventar detalhes biográficos importantes não solicitados.`
          : '',
        char.referenceMeta
          ? char.referenceMeta.usesRealName
            ? `Referência pública + ficção: Este personagem usa o nome "${char.name}" em obra puramente fictícia. Separe elementos fictícios dos fatos reais e nunca afirme acontecimentos fictícios, crimes, diagnósticos ou escândalos como verdades sobre a pessoa real ("Na versão fictícia desta história...").`
            : `Referência criativa: inspirado em referência pública (${char.referenceMeta.usageMode}), tratado como personagem fictício independente.`
          : '',
        ...buildCharacterPsychologicalDossier(char),
      ].filter(Boolean);

      if (char.attachments && char.attachments.length > 0) {
        charParts.push(`Arquivos anexados à ficha de ${char.name}:`);
        for (const att of char.attachments) {
          if (att.textContent && att.textContent.trim()) {
            const excerpt = att.textContent.trim().slice(0, 2500);
            charParts.push(
              `  * [${att.name}]: ${excerpt}${att.textContent.trim().length > 2500 ? ' [...]' : ''}`,
            );
          } else {
            charParts.push(`  * [${att.name}] (${att.mimeType})`);
          }
        }
      }

      const activeCharTags = [...(char.tags || [])]
        .filter((t) => t.active)
        .sort((a, b) => a.order - b.order);

      if (activeCharTags.length > 0) {
        charParts.push(`Tags comportamentais exclusivas de ${char.name}:`);
        for (const cTag of activeCharTags) {
          charParts.push(`  * Tag [${cTag.name}] -> Como ${char.name} age: ${cTag.instruction}`);
        }
      }

      lines.push(charParts.join('\n'));
      lines.push('---');
    }
  }

  // Integrate legacy story.memories with 4D narrativeMemories: preserve every unique legacy entry without duplicating 4D entries
  const active4dContents = (narrativeMemories || [])
    .map((m) => (m.content || '').trim())
    .filter(Boolean);
  const uniqueLegacyMemories = (story.memories || []).filter((legacy) => {
    const cleanLegacy = (legacy.content || '').trim();
    if (!cleanLegacy) return false;
    const normLegacy = normalizeTextForMatch(cleanLegacy);
    return !active4dContents.some(
      (c4d) =>
        normalizeTextForMatch(c4d) === normLegacy ||
        textSimilarityJaccard(c4d, cleanLegacy) >= 0.85,
    );
  });

  const pinnedMessages = story.messages.filter((m) => m.pinned);
  const hasProfilePrefs = Boolean(
    profile.usagePurpose ||
      profile.generalPreferences ||
      profile.chatTone ||
      profile.chatFormality ||
      profile.aiPersonality,
  );
  if (
    uniqueLegacyMemories.length > 0 ||
    pinnedMessages.length > 0 ||
    globalMemories.length > 0 ||
    hasProfilePrefs
  ) {
    lines.push('', '=== CONFIGURAÇÕES, PREFERÊNCIAS & MEMÓRIA ===');
    if (profile.usagePurpose) {
      lines.push(`Objetivo de uso na ELLY.ia: ${profile.usagePurpose}`);
    }
    if (profile.aiPersonality) {
      lines.push(`Personalidade da narradora / IA: ${profile.aiPersonality}`);
    }
    if (profile.chatTone || profile.chatFormality) {
      lines.push(
        `Tom e formalidade: Tom=${profile.chatTone || 'Equilibrado'} | Formalidade=${profile.chatFormality || 'Equilibrado'}`,
      );
    }
    if (profile.generalPreferences) {
      lines.push(`Preferências da autora: ${profile.generalPreferences}`);
    }
    if (globalMemories.length > 0) {
      lines.push(
        'Memória global da conta (preferências gerais da autora fora da ficção — ATENÇÃO: nenhum personagem dentro da história conhece automaticamente estas informações, salvo se estabelecidas explicitamente na história):',
      );
      globalMemories.forEach((m) => lines.push(`- ${m.content}`));
    }
    if (uniqueLegacyMemories.length > 0) {
      lines.push(`Memória complementar exclusiva de "${story.title}":`);
      uniqueLegacyMemories.forEach((m: MemoryItem) =>
        lines.push(`- [${m.category}] ${m.content}`),
      );
    }
    if (pinnedMessages.length > 0) {
      lines.push('Cenas fixadas pelo usuário:');
      pinnedMessages.forEach((m) =>
        lines.push(`- (${m.role === 'user' ? 'Autora' : 'Narrativa'}): ${getActiveMessageContent(m)}`),
      );
    }
  }

  const storyGeneralFiles = story.generalFiles || [];
  if (storyGeneralFiles.length > 0) {
    lines.push('', '=== ARQUIVOS GERAIS DA HISTÓRIA (REFERÊNCIA OBRIGATÓRIA DESDE O INÍCIO) ===');
    const FILE_CHAR_CAP = 12_000;
    let generalFilesBudget = 36_000;
    for (const file of storyGeneralFiles) {
      if (file.textContent) {
        const full = file.textContent;
        const allowed = Math.max(0, Math.min(FILE_CHAR_CAP, generalFilesBudget));
        const shown = full.length > allowed ? `${full.slice(0, allowed)}\n[... restante do arquivo preservado; reduzido apenas nesta requisição]` : full;
        generalFilesBudget -= Math.min(full.length, allowed);
        lines.push(`--- Arquivo Geral: ${file.name} ---\n${shown}`);
      } else {
        lines.push(`--- Arquivo Geral Anexado: ${file.name} (${file.mimeType}) ---`);
      }
    }
  }

  if (story.simplifiedConfig) {
    const sc = story.simplifiedConfig;
    lines.push(
      '',
      '=== CONFIGURAÇÃO DA HISTÓRIA SIMPLIFICADA (CONTINUIDADE & MOMENTO ATUAL) ===',
      sc.historiaAnterior ? `História anterior já ocorrida (NÃO reiniciar nem reapresentar como se fosse desconhecida): ${sc.historiaAnterior}` : '',
      sc.relacoesEntrePersonagens ? `Relações entre os personagens: ${sc.relacoesEntrePersonagens}` : '',
      sc.universoAmbientacao.localInicial ? `Local inicial: ${sc.universoAmbientacao.localInicial}` : '',
      sc.universoAmbientacao.regrasUniverso ? `Regras do universo: ${sc.universoAmbientacao.regrasUniverso}` : '',
      sc.momentoAtual.ondeCadaUmEsta ? `Momento atual — onde cada personagem está: ${sc.momentoAtual.ondeCadaUmEsta}` : '',
      sc.momentoAtual.oQueCadaUmFaz ? `Momento atual — o que está fazendo: ${sc.momentoAtual.oQueCadaUmFaz}` : '',
      sc.momentoAtual.acabouDeAcontecer ? `Momento atual — o que acabou de acontecer: ${sc.momentoAtual.acabouDeAcontecer}` : '',
      sc.momentoAtual.personagensPresentes ? `Personagens presentes na cena agora: ${sc.momentoAtual.personagensPresentes}` : '',
      sc.momentoAtual.conflitosAtivos ? `Conflitos ativos agora: ${sc.momentoAtual.conflitosAtivos}` : '',
      sc.momentoAtual.oQueCadaSabe ? `O que cada personagem sabe: ${sc.momentoAtual.oQueCadaSabe}` : '',
      sc.momentoAtual.oQueCadaDesconhece ? `O que cada personagem desconhece: ${sc.momentoAtual.oQueCadaDesconhece}` : '',
      sc.momentoAtual.segredosNaoRevelados ? `Segredos não revelados: ${sc.momentoAtual.segredosNaoRevelados}` : '',
      sc.momentoAtual.climaEmocional ? `Clima emocional: ${sc.momentoAtual.climaEmocional}` : '',
      sc.momentoAtual.objetivosImediatos ? `Objetivos imediatos: ${sc.momentoAtual.objetivosImediatos}` : '',
      sc.momentoAtual.acaoInicial ? `Ação ou acontecimento inicial: ${sc.momentoAtual.acaoInicial}` : '',
      sc.regrasNarrativa.regrasObrigatorias ? `Regras obrigatórias: ${sc.regrasNarrativa.regrasObrigatorias}` : '',
      sc.regrasNarrativa.regrasPrioritarias ? `Regras prioritárias: ${sc.regrasNarrativa.regrasPrioritarias}` : '',
      sc.regrasNarrativa.regrasGerais ? `Regras gerais: ${sc.regrasNarrativa.regrasGerais}` : '',
      'Regra de continuidade: comece e continue diretamente a partir do Momento Atual sem inventar fatos que contradigam os arquivos e mantendo apenas informações marcadas como não definidas em aberto até o usuário confirmar.',
    );
  }

  // Multi-turn contextual query (last 4 messages) so short or indirect user turns still recall long-term memories
  const recentTurnSnippets = (story.messages || [])
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-4)
    .map((m) => getActiveMessageContent(m).trim().slice(0, 450))
    .filter(Boolean);
  const recentMessageText = recentTurnSnippets.join(' ');

  const engineBlocks = buildNarrativeEnginePromptBlocks({
    story,
    narrativeMemories,
    scenePanel,
    evolutions,
    recentMessageText,
    activeNarratorName: narratorDecision.narratorName,
  });
  if (engineBlocks.length > 0) {
    lines.push(...engineBlocks);
  }

  lines.push(
    '',
    '=== CHECKLIST INTERNO SILENCIOSO (NUNCA EXIBIR NA RESPOSTA) ===',
    'Antes de escrever, verifique silenciosamente: (1) Regras de Ouro do Chat e da História ativas; (2) profundidade psicológica autêntica considerando as 10 dimensões do narrador ativo e dos personagens presentes; (3) identidade vocal distinta; (4) continuidade com fios em aberto; (5) barreira epistêmica estrita dos 6 estados; (6) primeira linha POV e separação estrutural entre narração, THOUGHT, TURN, ACTION e SPEECH, sem caracteres proibidos; (7) NUNCA controlar falas, ações ou pensamentos da personagem da usuária. NÃO imprima este checklist.',
  );

  return lines.filter((line) => line !== '').join('\n');
}

export interface StyledLine {
  speakerName?: string;
  color?: string;
  text: string;
}

export function parseSpeakerLines(
  content: string,
  characters: Pick<Character, 'name' | 'nickname' | 'color'>[],
  narratorColor: string,
): StyledLine[] {
  const safeContent = typeof content === 'string' ? content : '';
  const lines = safeContent.split('\n');
  return lines.map((line) => {
    const match = line.match(/^\s*(?:\*\*|__)?([A-Za-zÀ-ÖØ-öø-ÿ0-9 ._-]{1,35})(?:\*\*|__)?\s*:\s*(.*)$/);
    if (match) {
      const candidate = match[1].trim();
      const rest = match[2];
      const lower = candidate.toLowerCase();
      if (lower === 'narrador' || lower === 'elly.ia' || lower === 'narradora') {
        return { speakerName: candidate, color: narratorColor, text: rest };
      }
      const matchedChar = (characters || []).find(
        (c) =>
          (c.name || '').toLowerCase() === lower ||
          (c.nickname && c.nickname.toLowerCase() === lower),
      );
      if (matchedChar) {
        return { speakerName: matchedChar.name, color: matchedChar.color, text: rest };
      }
    }
    return { text: line };
  });
}

export interface NarrativeSegment {
  kind: 'text' | 'thought' | 'action';
  text: string;
}

/**
 * Splits a single line of narrative prose into styled segments:
 * - `<i>...</i>` or `_..._` -> thought (rendered in italics, tags stripped)
 * - `*...*` -> action (asterisks are parser-only markers and are removed from visible text)
 * - plain prose / dialogue -> text
 */
export function parseNarrativeSegments(rawLine: string): NarrativeSegment[] {
  const input = typeof rawLine === 'string' ? rawLine : '';
  if (!input) return [{ kind: 'text', text: '' }];

  const pattern = /(<i>[\s\S]*?<\/i>|<em>[\s\S]*?<\/em>|_[^_\n]+_|\*[^*\n]+\*)/gi;
  const segments: NarrativeSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', text: input.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (/^<i>/i.test(token)) {
      segments.push({ kind: 'thought', text: token.slice(3, -4) });
    } else if (/^<em>/i.test(token)) {
      segments.push({ kind: 'thought', text: token.slice(4, -5) });
    } else if (token.startsWith('_') && token.endsWith('_')) {
      segments.push({ kind: 'thought', text: token.slice(1, -1) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      segments.push({ kind: 'action', text: token.slice(1, -1) });
    } else {
      segments.push({ kind: 'text', text: token });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < input.length) {
    segments.push({ kind: 'text', text: input.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ kind: 'text', text: input.replace(/\*/g, '') }];
}
