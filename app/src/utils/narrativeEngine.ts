import {
  AttachmentItem,
  Character,
  CharacterEvolutionEntry,
  EpistemicKnowledgeState,
  Message,
  NarrativeCustomization,
  NarrativeMemoryCategory,
  NarrativeMemoryItem,
  ScenePanelState,
  Story,
} from '../types/elly';
import {
  buildEvolutionCanonicalKey,
  formatEvolutionValueTrail,
  getEvolutionAspectLabel,
  getEvolutionHistory,
} from './evolutionTimeline';
import { getActiveMessageContent } from './promptBuilder';

export const DEFAULT_NARRATIVE_CUSTOMIZATION: NarrativeCustomization = {
  dialogueRatio: 'equilibrado',
  environmentDetail: 'equilibrado',
  psychologicalDepth: 'profunda',
  narrativePace: 'equilibrado',
  narratorParticipation: 'equilibrada',
  activeCharacterLimit: 0,
  emotionalIntensity: 2,
  rpgMode: false,
  hierarchicalViewpoints: false,
  speakerFormatting: true,
};

export function createDefaultScenePanel(story: Story): ScenePanelState {
  const sc = story.simplifiedConfig;
  const activeChars = (story.characters || []).filter((c) => !c.archived);
  const presentHints = (sc?.momentoAtual?.personagensPresentes || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s && !/^a confirmar|não informado|não definido$/i.test(s));

  const presentCharacters = presentHints.length > 0 ? presentHints : [];
  const absentCharacters: string[] = [];

  const location =
    sc?.momentoAtual?.ondeCadaUmEsta &&
    !/^a confirmar|não informado|não definido$/i.test(sc.momentoAtual.ondeCadaUmEsta)
      ? sc.momentoAtual.ondeCadaUmEsta
      : sc?.universoAmbientacao?.localInicial &&
          !/^a confirmar|não informado|não definido$/i.test(sc.universoAmbientacao.localInicial)
        ? sc.universoAmbientacao.localInicial
        : '';

  const currentSceneSummary =
    sc?.momentoAtual?.acabouDeAcontecer &&
    !/^a confirmar|não informado|não definido$/i.test(sc.momentoAtual.acabouDeAcontecer)
      ? sc.momentoAtual.acabouDeAcontecer
      : '';

  return {
    location,
    inStoryDate: sc?.universoAmbientacao?.epoca && !/^não informado$/i.test(sc.universoAmbientacao.epoca)
      ? sc.universoAmbientacao.epoca
      : '',
    inStoryTime: '',
    climate:
      sc?.momentoAtual?.climaEmocional && !/^não definido$/i.test(sc.momentoAtual.climaEmocional)
        ? sc.momentoAtual.climaEmocional
        : '',
    currentSceneSummary,
    previousScenes: [],
    presentCharacters,
    absentCharacters,
    characterStatuses: activeChars.map((c) => ({
      name: c.name,
      role: c.controlMode === 'user' ? 'Usuária' : c.storyRole || 'Personagem',
      present: true,
      location,
      lastAction: '',
      emotionalState: '',
      statusTag: 'pendente',
    })),
    activeRelationships: story.generalStoryConnections
      ? [story.generalStoryConnections]
      : sc?.momentoAtual?.relacaoNesteMomento && !/^não informado$/i.test(sc.momentoAtual.relacaoNesteMomento)
        ? [sc.momentoAtual.relacaoNesteMomento]
        : [],
    pendingEvents: sc?.momentoAtual?.objetivosImediatos && !/^não informado$/i.test(sc.momentoAtual.objetivosImediatos)
      ? [sc.momentoAtual.objetivosImediatos]
      : [],
    confirmedFields: {},
    sceneMode: 'starting_point',
    appliedAtMessageCount: story.messages?.length || 0,
    isPinned: false,
    updatedAt: story.updatedAt || Date.now(),
  };
}

export function normalizeTextForMatch(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PT_STOPWORDS = new Set([
  'que', 'com', 'para', 'por', 'uma', 'uns', 'umas', 'dos', 'das', 'nos', 'nas',
  'ele', 'ela', 'eles', 'elas', 'isso', 'isto', 'esse', 'essa', 'este', 'esta',
  'como', 'mais', 'mas', 'foi', 'era', 'esta', 'estao', 'tem', 'tinha', 'muito',
  'sem', 'sobre', 'entre', 'depois', 'antes', 'agora', 'aqui', 'ali', 'quando',
  'onde', 'porque', 'ainda', 'apenas', 'mesmo', 'tudo', 'nada', 'seus', 'suas',
  'meu', 'minha', 'meus', 'minhas', 'dele', 'dela', 'voce', 'voces', 'pelo', 'pela',
]);

/**
 * Lightweight Portuguese morphological stemmer for cross-turn semantic matching
 * (e.g., "prometeu"/"promessa"/"prometer" -> "promet"/"promess", "traiu"/"traicao" -> "trai").
 */
export function stemPortugueseToken(token: string): string {
  if (token.length <= 4) return token;
  let w = token;
  // Common Portuguese verb/noun suffixes ordered longest-first
  const suffixes = [
    'amentos', 'imentos', 'amento', 'imento', 'acoes', 'icoes', 'acoes',
    'aram', 'eram', 'iram', 'avam', 'iam', 'ando', 'endo', 'indo',
    'acao', 'icao', 'coes', 'dade', 'mente', 'encia', 'ancia',
    'avel', 'ivel', 'osos', 'osas', 'ados', 'adas', 'idos', 'idas',
    'aria', 'eria', 'iria', 'esse', 'asse', 'isse',
    'ou', 'eu', 'iu', 'ei', 'ar', 'er', 'ir', 'es', 'as', 'os',
  ];
  for (const suf of suffixes) {
    if (w.length - suf.length >= 4 && w.endsWith(suf)) {
      w = w.slice(0, -suf.length);
      break;
    }
  }
  return w;
}

export function extractSemanticStems(text: string): Set<string> {
  const norm = normalizeTextForMatch(text);
  const stems = new Set<string>();
  if (!norm) return stems;
  for (const raw of norm.split(' ')) {
    if (raw.length < 3 || PT_STOPWORDS.has(raw)) continue;
    stems.add(raw);
    const stem = stemPortugueseToken(raw);
    if (stem.length >= 3) stems.add(stem);
  }
  return stems;
}

const THEMATIC_CLUSTERS: Record<string, RegExp> = {
  promessa_compromisso:
    /\b(promet\w*|promess\w*|jur\w*|compromiss\w*|pact\w*|acord\w*|palavr\w*|cumpr\w*|quebr\w*\s+palavr|nunca\s+mais|juro|combin\w*)\b/,
  traicao_confianca:
    /\b(trai\w*|mentir\w*|menti\w*|engan\w*|confi\w*|desconfi\w*|perdo\w*|perda[oo]|reconcili\w*|mago\w*|ferid\w*|desleal\w*|omiti\w*|escondeu)\b/,
  segredo_revelacao:
    /\b(segred\w*|ocult\w*|escond\w*|descobr\w*|revel\w*|confess\w*|suspeit\w*|duvid\w*|verdade|falso|falsa|enganad\w*|nao\s+sabe|desconhec\w*)\b/,
  afeto_desejo_vinculo:
    /\b(ama\w*|amor|paixa\w*|apaixon\w*|declar\w*|beij\w*|desej\w*|cium\w*|possessiv\w*|saudad\w*|carinh\w*|afeto|vincul\w*|casal|termino|separ\w*)\b/,
  trauma_perda_medo:
    /\b(traum\w*|medo|pavor|pesadel\w*|perd\w*|luto|mort\w*|morre\w*|abandon\w*|rejeic\w*|cicatriz\w*|culp\w*|dor|sofr\w*|crise|panico)\b/,
  conflito_poder:
    /\b(brig\w*|discut\w*|discussa\w*|ameac\w*|vinganc\w*|odio|raiva|furia|rival\w*|inimig\w*|chantag\w*|confront\w*|ultimat\w*|expuls\w*)\b/,
  familia_identidade:
    /\b(pai|mae|irmao|irma|filh\w*|famili\w*|gravidez|gravida|heranc\w*|casament\w*|divorci\w*|identidad\w*|passad\w*)\b/,
};

export function getThematicClusters(text: string): Set<string> {
  const norm = normalizeTextForMatch(text);
  const found = new Set<string>();
  if (!norm) return found;
  for (const [cluster, regex] of Object.entries(THEMATIC_CLUSTERS)) {
    if (regex.test(norm)) found.add(cluster);
  }
  return found;
}

export const MEMORY_CATEGORY_LABELS: Record<NarrativeMemoryCategory, string> = {
  permanente: 'PERMANENTE',
  acontecimento_importante: 'ACONTECIMENTO MARCANTE',
  emocional: 'MEMÓRIA EMOCIONAL',
  segredo_conhecimento: 'SEGREDO / CONHECIMENTO',
  promessa: 'PROMESSA / COMPROMISSO',
  conflito_trauma: 'CONFLITO / TRAUMA',
  mudanca_relacao: 'MUDANÇA DE RELAÇÃO',
  recente: 'EVENTO RECENTE',
  temporaria_cena: 'CENA TEMPORÁRIA',
};

export const EPISTEMIC_STATE_LABELS: Record<EpistemicKnowledgeState, string> = {
  presenciou: 'PRESENCIOU DIRETAMENTE',
  ouviu: 'OUVIU DE TERCEIROS',
  descobriu: 'DESCOBRIU / INVESTIGOU',
  suspeita: 'SUSPEITA (SEM CERTEZA)',
  acredita_incorretamente: 'ACREDITA INCORRETAMENTE',
  desconhece: 'DESCONHECE COMPLETAMENTE',
};

/**
 * Classifies any memory (new or legacy without explicit memoryCategory) into one of the 9 semantic categories.
 */
export function inferMemoryCategory(mem: NarrativeMemoryItem): NarrativeMemoryCategory {
  if (mem.memoryCategory) return mem.memoryCategory;
  const norm = normalizeTextForMatch(`${mem.content} ${(mem.tags || []).join(' ')}`);

  if (/\b(promet\w*|promess\w*|jur\w*|pacto|compromiss\w*|deu\s+a\s+palavra|combinou)\b/.test(norm)) {
    return 'promessa';
  }
  if (
    mem.dimension === 'conhecimento' ||
    mem.knowledgePolarity === 'segredo' ||
    mem.knowledgePolarity === 'nao_sabe' ||
    mem.knowledgeState === 'suspeita' ||
    mem.knowledgeState === 'acredita_incorretamente' ||
    mem.knowledgeState === 'desconhece' ||
    /\b(segred\w*|ocult\w*|escondeu|descobriu|nao\s+sabe|desconhece|suspeit\w*)\b/.test(norm)
  ) {
    return 'segredo_conhecimento';
  }
  if (
    /\b(trai\w*|traum\w*|brig\w*|ameac\w*|vinganc\w*|abus\w*|agred\w*|mago\w*|perda|luto|morte|morreu|abandono|crise|ferida)\b/.test(
      norm,
    )
  ) {
    return 'conflito_trauma';
  }
  if (
    /\b(reconcili\w*|perdo\w*|terminou|rompeu|namor\w*|casou|divorci\w*|declar\w*\s+amor|confianca|desconfianca|aproxim\w*|afast\w*|beijou|vinculo)\b/.test(
      norm,
    )
  ) {
    return 'mudanca_relacao';
  }
  if (mem.dimension === 'emocional') {
    return 'emocional';
  }
  if (
    mem.pinned ||
    mem.importance === 'critica' ||
    /\b(sempre\s+foi|regra\s+do\s+universo|identidade|origem|nasceu|familia|cicatriz|doenca|alergia|profissao|patrimonio)\b/.test(
      norm,
    )
  ) {
    return 'permanente';
  }
  if (
    mem.importance === 'baixa' &&
    /\b(sentou|tomou\s+cafe|vestindo|roupa|clima|chuva|mesa|copo|celular|olhou\s+pela\s+janela|corredor|elevador)\b/.test(
      norm,
    )
  ) {
    return 'temporaria_cena';
  }
  if (mem.importance === 'alta') {
    return 'acontecimento_importante';
  }
  return 'recente';
}

/**
 * Resolves the 6-state epistemic status of a memory (backward-compatible with legacy knowledgePolarity).
 */
export function inferEpistemicState(mem: NarrativeMemoryItem): EpistemicKnowledgeState | undefined {
  if (mem.knowledgeState) return mem.knowledgeState;
  const norm = normalizeTextForMatch(mem.content);
  if (/\b(acredita\s+erron|acredita\s+incorret|pensa\s+errad|acha\s+errad|enganado\s+achando|falsa\s+crenca|acredita\s+que.*mas\s+na\s+verdade)\b/.test(norm)) {
    return 'acredita_incorretamente';
  }
  if (/\b(suspeit\w*|desconfi\w*\s+que|tem\s+duvida\s+se|nao\s+tem\s+certeza)\b/.test(norm)) {
    return 'suspeita';
  }
  if (mem.knowledgePolarity === 'nao_sabe') return 'desconhece';
  if (/\b(descobri\w*|encontrou\s+prova|leu\s+escondido|flagrou)\b/.test(norm)) return 'descobriu';
  if (/\b(ouviu\s+dizer|contaram|ficou\s+sabendo\s+por|soube\s+por|boato|rumor)\b/.test(norm)) return 'ouviu';
  if (mem.knowledgePolarity === 'sabe' || (mem.witnesses && mem.witnesses.length > 0)) {
    return 'presenciou';
  }
  if (mem.knowledgePolarity === 'segredo') {
    return mem.witnesses && mem.witnesses.length > 0 ? 'presenciou' : 'desconhece';
  }
  return undefined;
}

/**
 * Determines whether a memory represents an active unresolved narrative thread
 * (broken/pending promise, unhealed betrayal/trauma, hidden secret, active suspicion, false belief).
 */
export function inferUnresolvedStatus(mem: NarrativeMemoryItem): boolean {
  if (typeof mem.unresolved === 'boolean') return mem.unresolved;
  const category = inferMemoryCategory(mem);
  const norm = normalizeTextForMatch(mem.content);
  if (/\b(ja\s+resolvido|encerrado\s+definitivamente|cumprida\s+totalmente|superado\s+por\s+completo)\b/.test(norm)) {
    return false;
  }
  if (category === 'promessa') return true;
  if (category === 'conflito_trauma' && (mem.importance === 'critica' || mem.importance === 'alta' || mem.pinned)) {
    return true;
  }
  if (
    category === 'segredo_conhecimento' &&
    (mem.knowledgePolarity === 'segredo' ||
      mem.knowledgeState === 'suspeita' ||
      mem.knowledgeState === 'acredita_incorretamente' ||
      (mem.excludedCharacters && mem.excludedCharacters.length > 0))
  ) {
    return true;
  }
  return false;
}

export function textSimilarityJaccard(a: string, b: string): number {
  const tokensA = new Set(normalizeTextForMatch(a).split(' ').filter((w) => w.length >= 3));
  const tokensB = new Set(normalizeTextForMatch(b).split(' ').filter((w) => w.length >= 3));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function detectMemoryContradictions(
  existing: NarrativeMemoryItem[],
  candidateContent: string,
  characterName?: string,
): string[] {
  const normCand = normalizeTextForMatch(candidateContent);
  if (!normCand) return [];

  const candNeg =
    /\b(nao|nunca|jamais|desconhece|recusa|odeia|morto|morta|rompeu|oculto|escondeu|desconfia|traiu|ausente|saiu|partiu)\b/.test(
      normCand,
    );
  const candPos =
    /\b(sempre|sabe|aceita|ama|vivo|viva|confia|prometeu|revelou|descobriu|perdoou|presente|ficou|permanece)\b/.test(
      normCand,
    );
  const conflicts: string[] = [];

  for (const mem of existing) {
    if (
      characterName &&
      mem.characterName &&
      mem.characterName.toLowerCase() !== characterName.toLowerCase()
    ) {
      continue;
    }
    const normMem = normalizeTextForMatch(mem.content);
    const sim = textSimilarityJaccard(normCand, normMem);
    if (sim < 0.22) continue;

    const memNeg =
      /\b(nao|nunca|jamais|desconhece|recusa|odeia|morto|morta|rompeu|oculto|escondeu|desconfia|traiu|ausente|saiu|partiu)\b/.test(
        normMem,
      );
    const memPos =
      /\b(sempre|sabe|aceita|ama|vivo|viva|confia|prometeu|revelou|descobriu|perdoou|presente|ficou|permanece)\b/.test(
        normMem,
      );
    if ((candNeg && memPos) || (candPos && memNeg)) {
      conflicts.push(`Possível contradição com memória "${mem.content.slice(0, 90)}"`);
    }
  }
  return conflicts.slice(0, 3);
}

const CATEGORY_PRIORITY_WEIGHT: Record<NarrativeMemoryCategory, number> = {
  permanente: 38,
  promessa: 34,
  conflito_trauma: 34,
  segredo_conhecimento: 30,
  mudanca_relacao: 28,
  acontecimento_importante: 26,
  emocional: 22,
  recente: 6,
  temporaria_cena: -12,
};

export interface MemorySelectionContext {
  recentQueryText?: string;
  presentCharacters?: string[];
  activeNarratorName?: string;
  limit?: number;
  maxChars?: number;
  maxMemoryChars?: number;
  nowRef?: number;
}

export function scoreNarrativeMemory(
  mem: NarrativeMemoryItem,
  context: {
    queryStems: Set<string>;
    queryClusters: Set<string>;
    presentSet: Set<string>;
    narratorNorm?: string;
    nowRef: number;
  },
): { score: number; category: NarrativeMemoryCategory; unresolved: boolean } {
  const importanceWeight: Record<NarrativeMemoryItem['importance'], number> = {
    critica: 78,
    alta: 52,
    media: 26,
    baixa: 8,
  };

  const category = inferMemoryCategory(mem);
  const unresolved = inferUnresolvedStatus(mem);

  let score = (importanceWeight[mem.importance] || 26) + (CATEGORY_PRIORITY_WEIGHT[category] ?? 0);

  if (mem.pinned) score += 160;
  if (mem.importance === 'critica') score += 100;
  if (unresolved) score += 30;
  if (typeof mem.emotionalImpact === 'number' && Number.isFinite(mem.emotionalImpact)) {
    const clampedImpact = Math.max(1, Math.min(5, Math.round(mem.emotionalImpact)));
    score += clampedImpact * 6;
  }
  if (mem.dimension === 'conhecimento') score += 22;

  const charNorm = mem.characterName?.trim().toLowerCase();
  const targetNorm = mem.targetCharacterName?.trim().toLowerCase();

  if (charNorm && context.presentSet.has(charNorm)) score += 32;
  if (targetNorm && context.presentSet.has(targetNorm)) score += 22;
  if (context.narratorNorm && (charNorm === context.narratorNorm || targetNorm === context.narratorNorm)) {
    score += 24;
  }
  if (
    Array.isArray(mem.witnesses) &&
    mem.witnesses.some((w) => context.presentSet.has(w.trim().toLowerCase()))
  ) {
    score += 22;
  }
  if (
    Array.isArray(mem.excludedCharacters) &&
    mem.excludedCharacters.some((ex) => context.presentSet.has(ex.trim().toLowerCase()))
  ) {
    // Critical for knowledge isolation when an excluded character enters the current scene
    score += 44;
  }

  // Portuguese stem overlap + thematic cluster resonance
  const memText = `${mem.content} ${mem.characterName || ''} ${mem.targetCharacterName || ''} ${(mem.witnesses || []).join(' ')} ${(mem.tags || []).join(' ')}`;
  if (context.queryStems.size > 0) {
    const memStems = extractSemanticStems(memText);
    let overlap = 0;
    for (const s of context.queryStems) {
      if (memStems.has(s)) overlap += 1;
    }
    score += Math.min(120, overlap * 32);
  }
  if (context.queryClusters.size > 0) {
    const memClusters = getThematicClusters(memText);
    let clusterHits = 0;
    for (const cl of context.queryClusters) {
      if (memClusters.has(cl)) clusterHits += 1;
    }
    score += Math.min(54, clusterHits * 27);
  }

  // Mild tie-breaker recency ONLY — recency must NEVER overpower long-term narrative weight.
  const ageHours = Math.max(0, (context.nowRef - (mem.updatedAt || context.nowRef)) / 3_600_000);
  if (category === 'temporaria_cena') {
    // Temporary scene details decay quickly (half-life ~6h) and incur penalty once stale
    const tempBonus = Math.exp(-ageHours / 6) * 8;
    const stalePenalty = ageHours > 12 ? 14 : 0;
    score += tempBonus - stalePenalty;
  } else {
    // Durable memories get at most +6 recency tie-breaker so old promises/traumas always beat recent trivia
    const mildRecency = Math.exp(-ageHours / (24 * 21)) * 6;
    score += mildRecency;
  }

  return { score, category, unresolved };
}

/**
 * Contextually selects the most relevant 4D memories for the current scene & message
 * prioritizing narrative weight, semantic category, unresolved consequences, emotional impact,
 * and thematic relevance ABOVE recency — and NEVER silently dropping pinned or critical memories.
 */
export function selectContextualMemories(
  memories: NarrativeMemoryItem[],
  context: MemorySelectionContext = {},
): NarrativeMemoryItem[] {
  const active = (memories || []).filter((m) => m.content && m.content.trim().length > 0);
  if (active.length === 0) return [];

  const limit = context.limit ?? 26;
  const maxChars = Math.max(800, context.maxChars ?? 18_000);
  const maxMemoryChars = Math.max(240, context.maxMemoryChars ?? 1_800);
  const queryStems = extractSemanticStems(context.recentQueryText || '');
  const queryClusters = getThematicClusters(context.recentQueryText || '');
  const presentSet = new Set(
    (context.presentCharacters || []).map((n) => n.trim().toLowerCase()).filter(Boolean),
  );
  const narratorNorm = context.activeNarratorName?.trim().toLowerCase() || undefined;
  const nowRef =
    context.nowRef ??
    Math.max(
      Date.now(),
      active.reduce((mx, m) => Math.max(mx, m.updatedAt || 0), 0),
    );

  const scoreItem = (mem: NarrativeMemoryItem) => {
    const res = scoreNarrativeMemory(mem, {
      queryStems,
      queryClusters,
      presentSet,
      narratorNorm,
      nowRef,
    });
    return { mem, score: res.score };
  };

  // Protected tier is prioritized, but bounded: context growth must never be unlimited.
  // Persistence remains lossless; only the representation sent to the model may be compacted.
  const compactForContext = (mem: NarrativeMemoryItem): NarrativeMemoryItem => {
    const content = mem.content.trim();
    if (content.length <= maxMemoryChars) return mem;
    const headSize = Math.max(120, Math.floor(maxMemoryChars * 0.68));
    const tailSize = Math.max(80, maxMemoryChars - headSize - 32);
    return {
      ...mem,
      content: `${content.slice(0, headSize)} … [memória compactada para o contexto] … ${content.slice(-tailSize)}`,
    };
  };

  const protectedScored = active
    .filter((m) => m.pinned || m.importance === 'critica')
    .map(scoreItem)
    .sort((a, b) => b.score - a.score || (b.mem.updatedAt || 0) - (a.mem.updatedAt || 0));

  const regularScored = active
    .filter((m) => !m.pinned && m.importance !== 'critica')
    .map(scoreItem)
    .sort((a, b) => b.score - a.score || (b.mem.updatedAt || 0) - (a.mem.updatedAt || 0));

  const selected: NarrativeMemoryItem[] = [];
  let usedChars = 0;
  const appendWithinBudget = (entry: { mem: NarrativeMemoryItem }): boolean => {
    const compacted = compactForContext(entry.mem);
    const cost = compacted.content.length;
    if (usedChars + cost > maxChars && selected.length > 0) return false;
    selected.push(compacted);
    usedChars += cost;
    return true;
  };

  // Protected memories go first. If the bounded budget is reached, lower-scored entries are
  // omitted from this prompt only; the full records remain in SQLite and in their versions.
  for (const entry of protectedScored) appendWithinBudget(entry);

  const regularSlots = Math.max(
    Math.min(8, regularScored.length),
    Math.max(0, limit - protectedScored.length),
  );
  for (const entry of regularScored.slice(0, regularSlots)) {
    if (!appendWithinBudget(entry)) break;
  }

  return selected;
}

const TURNING_POINT_REGEX =
  /\b(prometo|prometi|promessa|juro|jurei|traiu|traicao|menti|mentiu|confesso|confessei|segredo|te amo|amo voce|nunca mais|perdao|perdoar|terminamos|acabou|gravida|morreu|descobri)\b/i;

export function estimateAttachmentContextChars(attachment: AttachmentItem): number {
  const textCost = attachment.textContent?.trim().length || 0;
  const dataCost = attachment.dataUrl ? Math.ceil(attachment.dataUrl.length / 4) : 0;
  const binaryCost = attachment.size > 0 ? Math.ceil(attachment.size / 3) : 0;
  // Keep a provider-neutral safety estimate: extracted text, image/PDF payload and a small envelope.
  return Math.max(1600, textCost, dataCost, binaryCost) + 120;
}

export function estimateMessageContextChars(message: Pick<Message, 'content' | 'attachments'>): number {
  return (message.content || '').length + (message.attachments || []).reduce(
    (total, attachment) => total + estimateAttachmentContextChars(attachment),
    80,
  );
}

function compactTurnForContext(
  message: Message,
  maxChars: number,
): { role: 'user' | 'assistant'; content: string; attachments?: Message['attachments'] } {
  const originalContent = getActiveMessageContent(message);
  const keptAttachments: NonNullable<Message['attachments']> = [];
  let attachmentCost = 80;
  for (const attachment of message.attachments || []) {
    const cost = estimateAttachmentContextChars(attachment);
    if (attachmentCost + cost <= maxChars) {
      keptAttachments.push(attachment);
      attachmentCost += cost;
    }
  }
  const contentBudget = Math.max(80, maxChars - attachmentCost);
  const content = originalContent.length <= contentBudget
    ? originalContent
    : `${originalContent.slice(0, Math.max(40, contentBudget - 38))} … [turno compactado para o contexto]`;
  return {
    role: message.role as 'user' | 'assistant',
    content,
    attachments: keptAttachments.length > 0 ? keptAttachments : undefined,
  };
}

export function selectOptimalHistoryTurns(
  messages: Message[],
  options: { maxChars?: number; minRecentTurns?: number; hasConsolidatedMemories?: boolean } = {},
): Array<{ role: 'user' | 'assistant'; content: string; attachments?: Message['attachments'] }> {
  const maxChars = options.maxChars ?? 64_000;
  const minRecentTurns = options.minRecentTurns ?? 16;

  const valid = (messages || []).filter((m) => m.role === 'user' || m.role === 'assistant');
  if (valid.length === 0) return [];

  const toTurn = (m: Message) =>
    estimateMessageContextChars(m) > maxChars
      ? compactTurnForContext(m, maxChars)
      : {
          role: m.role as 'user' | 'assistant',
          content: getActiveMessageContent(m),
          attachments: m.attachments,
        };

  const totalContextCost = valid.reduce((acc, m) => acc + estimateMessageContextChars(m), 0);
  if (totalContextCost <= maxChars) {
    return valid.map(toTurn);
  }

  // Keep the latest consecutive turns that fit, then pinned anchors/turning points under the same
  // budget. Attachment payloads count here, so a large image/PDF can no longer bypass the limit.
  const olderBoundary = Math.max(0, valid.length - minRecentTurns);
  const pinnedReserve = valid
    .slice(0, olderBoundary)
    .filter((m) => m.pinned)
    .reduce((sum, m) => sum + estimateMessageContextChars(m), 0);
  const recentBudget = Math.max(200, maxChars - Math.min(pinnedReserve, Math.max(0, maxChars - 200)));
  const recentSlice: Message[] = [];
  let recentCost = 0;
  for (let i = valid.length - 1; i >= 0 && recentSlice.length < minRecentTurns; i -= 1) {
    const cost = estimateMessageContextChars(valid[i]);
    if (recentSlice.length > 0 && recentCost + cost > recentBudget) break;
    recentSlice.unshift(valid[i]);
    recentCost += cost;
  }
  const olderSlice = valid.slice(0, Math.max(0, valid.length - recentSlice.length));
  let remainingBudget = Math.max(0, maxChars - recentCost);

  const keptOlderIds = new Set<string>();
  const keptOlder: Message[] = [];

  // 1. Always preserve pinned messages from older history
  for (const m of olderSlice) {
    if (m.pinned) {
      const len = estimateMessageContextChars(m);
      if (len <= remainingBudget) {
        keptOlder.push(m);
        keptOlderIds.add(m.id);
        remainingBudget = Math.max(0, remainingBudget - len);
      }
    }
  }

  // 2. Preserve up to 3 high-impact turning-point turns (promises, betrayals, confessions) if budget permits
  let turningPointsKept = 0;
  for (const m of olderSlice) {
    if (turningPointsKept >= 3 || remainingBudget < 200) break;
    if (keptOlderIds.has(m.id)) continue;
    const text = getActiveMessageContent(m);
    const norm = normalizeTextForMatch(text);
    if (TURNING_POINT_REGEX.test(norm) && estimateMessageContextChars(m) <= Math.min(remainingBudget, 2400)) {
      keptOlder.push(m);
      keptOlderIds.add(m.id);
      remainingBudget = Math.max(0, remainingBudget - estimateMessageContextChars(m));
      turningPointsKept += 1;
    }
  }

  // Maintain chronological order of kept older turns
  const indexMap = new Map(olderSlice.map((m, idx) => [m.id, idx]));
  keptOlder.sort((a, b) => (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0));

  // 3. Fill additional consecutive turns right before the recent window if budget permits
  const backwardsFill: Message[] = [];
  for (let i = olderSlice.length - 1; i >= 0; i--) {
    const m = olderSlice[i];
    if (keptOlderIds.has(m.id)) continue;
    const len = estimateMessageContextChars(m);
    if (len <= remainingBudget) {
      backwardsFill.unshift(m);
      remainingBudget -= len;
    } else {
      break;
    }
  }

  const omittedCount = olderSlice.length - keptOlder.length - backwardsFill.length;
  const turns: Array<{ role: 'user' | 'assistant'; content: string; attachments?: Message['attachments'] }> = [];
  for (const m of keptOlder) turns.push(toTurn(m));
  if (omittedCount > 0) {
    turns.push({
      role: 'user',
      content: options.hasConsolidatedMemories
        ? `[Continuidade de histórico: ${omittedCount} turnos intermediários consolidados nas memórias 4D, fios em aberto e arcos de evolução acima. Mantenha continuidade total com promessas, conflitos, segredos e mudanças emocionais desses turnos.]`
        : `[Continuidade de histórico: ${omittedCount} turnos antigos ficaram fora da janela imediata; mantenha coerência com o painel de cena, fichas e fatos confirmados acima sem inventar eventos não confirmados.]`,
    });
  }
  for (const m of backwardsFill) turns.push(toTurn(m));
  for (const m of recentSlice) turns.push(toTurn(m));

  return turns;
}

/**
 * Extracts enriched psychological & biographical facets for a character,
 * synthesizing top-level fields AND referenceMeta.fictionalDraft / dossier so nothing is lost.
 */
export function buildCharacterPsychologicalDossier(char: Character): string[] {
  const draft = char.referenceMeta?.fictionalDraft;
  const pick = (primary?: string, fallback?: string): string => {
    const a = (primary || '').trim();
    const b = (fallback || '').trim();
    if (a && b && normalizeTextForMatch(a) !== normalizeTextForMatch(b) && !normalizeTextForMatch(a).includes(normalizeTextForMatch(b))) {
      return `${a} | Complemento: ${b}`;
    }
    return a || b;
  };

  const personality = pick(char.personality, draft?.personality);
  const history = pick(char.history, [draft?.lifeStory, draft?.past].filter(Boolean).join(' · '));
  const fears = (draft?.fears || '').trim();
  const weaknesses = pick(char.limits, draft?.weaknesses);
  const motivations = pick(char.objectivesAndMotivations, draft?.goals);
  const behaviors = pick(char.behaviors, [draft?.behaviors, draft?.quirks].filter(Boolean).join(' · '));
  const relationships = pick(char.relationships, [draft?.relationships, draft?.fictionalFamily].filter(Boolean).join(' · '));
  const secrets = pick(char.secrets, draft?.secrets);
  const speechStyle = pick(char.speechStyle, draft?.speechStyle);
  const conditions = pick(char.relevantConditions, draft?.psychologicalConditions);
  const workAndCareer = pick(char.workAndCareer, draft?.workAndCareer || draft?.fictionalProfession);
  const wealthAndAssets = pick(char.wealthAndAssets, draft?.wealthAndAssets);
  const exclusiveRules = pick(char.exclusiveInstructions, [draft?.interpretationRules, draft?.exclusiveInstructions].filter(Boolean).join(' · '));
  const narrationModeLabels: Record<NonNullable<Character['narrationMode']>, string> = {
    first_person: 'Primeira pessoa',
    third_person: 'Terceira pessoa',
    participant: 'Participante',
    automatic: 'Automático',
  };
  const narrationMode = char.narrationMode ? narrationModeLabels[char.narrationMode] : '';

  return [
    char.characteristics ? `Características & temperamento: ${char.characteristics}` : '',
    personality ? `Personalidade & camada psicológica: ${personality}` : '',
    char.physicalDescription ? `Aparência física: ${char.physicalDescription}` : '',
    char.modeOfActing ? `Modo de agir de ${char.name}: ${char.modeOfActing}` : '',
    char.modeOfDressing ? `Modo de se vestir de ${char.name}: ${char.modeOfDressing}. Manter continuidade entre cenas e adaptar apenas à ocasião ou a uma mudança narrada.` : '',
    char.routineAndHabits ? `Rotina e hábitos de ${char.name}: ${char.routineAndHabits}. Respeitar horários, compromissos, passagem do tempo e lugares frequentados; não repetir mecanicamente nem contradizer a ficha sem uma mudança narrativa explicada.` : '',
    history ? `História pessoal, passado & traumas marcantes: ${history}` : '',
    fears ? `Medos, inseguranças & vulnerabilidades profundas: ${fears}` : '',
    motivations ? `Desejos, objetivos & motivações centrais: ${motivations}` : '',
    weaknesses ? `Valores, limites, barreiras & fraquezas: ${weaknesses}` : '',
    conditions ? `Condições psicológicas / emocionais relevantes: ${conditions}` : '',
    workAndCareer ? `Trabalho e carreira: ${workAndCareer}` : '',
    wealthAndAssets ? `Riqueza e patrimônio: ${wealthAndAssets}` : '',
    char.abilities ? `Habilidades: ${char.abilities}` : '',
    char.likes ? `Gostos & gatilhos positivos: ${char.likes}` : '',
    char.dislikes ? `Aversões, gatilhos negativos & o que rejeita: ${char.dislikes}` : '',
    char.vicesAndHabits ? `Vícios, hábitos & mecanismos de defesa: ${char.vicesAndHabits}` : '',
    behaviors ? `Comportamentos, maneirismos & linguagem corporal: ${behaviors}` : '',
    relationships ? `Relações, vínculos, família & conflitos: ${relationships}` : '',
    secrets ? `Segredos internos & verdades ocultas: ${secrets}` : '',
    speechStyle ? `Estilo de comunicação, vocabulário & ritmo de fala: ${speechStyle}` : '',
    char.additionalInfo ? `Informações adicionais & contradições internas: ${char.additionalInfo}` : '',
    char.customPrompt ? `Prompt personalizado: ${char.customPrompt}` : '',
    exclusiveRules ? `Instruções exclusivas de interpretação de ${char.name}: ${exclusiveRules}` : '',
    narrationMode ? `Modo de narração individual de ${char.name}: ${narrationMode}. Não aplicar este modo automaticamente aos demais personagens.` : '',
    char.narrationGuidelines ? `Estilo e diretrizes de narração de ${char.name}: ${char.narrationGuidelines}` : '',
    char.knownInformation ? `O que ${char.name} SABE: ${char.knownInformation}` : '',
    char.unknownInformation ? `O que ${char.name} NÃO SABE (barreira absoluta): ${char.unknownInformation}` : '',
    char.undiscoveredInformation ? `O que ${char.name} AINDA NÃO DESCOBRIU: ${char.undiscoveredInformation}` : '',
    char.unknownSecrets ? `Segredos que ${char.name} DESCONHECE: ${char.unknownSecrets}` : '',
    char.communicationRestrictions ? `Restrições de comunicação e sigilo de ${char.name}: ${char.communicationRestrictions}` : '',
  ].filter(Boolean);
}

/**
 * Builds the Psychological Depth & Quality-Over-Speed narrative directive block (FASE 2).
 */
export function buildPsychologicalDepthEngineBlock(params: {
  story: Story;
  activeNarrator: Character | null;
  activeNarratorName: string | null;
  evolutions?: CharacterEvolutionEntry[];
}): string[] {
  const { story, activeNarrator, activeNarratorName, evolutions = [] } = params;
  const depthSetting = story.narrativeCustomization?.psychologicalDepth || 'profunda';
  const paceSetting = story.narrativeCustomization?.narrativePace || 'equilibrado';

  const lines: string[] = [
    '',
    '=== MOTOR DE ESCRITA VIVA & PROFUNDIDADE PSICOLÓGICA ===',
    'PRINCÍPIO CENTRAL: não entregue um resumo do que aconteceu. Faça a leitora acompanhar a experiência em tempo real, filtrada pela consciência, pelos limites de conhecimento e pela personalidade do narrador ativo. Profundidade não significa escrever mais: cada detalhe precisa mudar percepção, emoção, relação ou decisão.',
    '- SÍNTESE DAS 10 DIMENSÕES DO PERSONAGEM: Toda reação, pensamento, gesto e fala deve nascer da síntese ativa de: (1) personalidade e temperamento; (2) história pessoal e vivências; (3) traumas e acontecimentos marcantes; (4) medos, desejos, inseguranças e motivações; (5) valores, orgulho e limites pessoais; (6) relações, vínculos e conflitos; (7) estado emocional imediato; (8) evolução acumulada na história; (9) contradições internas (o que sente vs. o que tenta esconder ou sustentar); (10) estilo individual de comunicação.',
    '- MOSTRAR EM VEZ DE ROTULAR: não substitua experiência por rótulos como "ficou nervoso", "sentiu ciúmes" ou "a tensão aumentou". Deixe o estado aparecer em atenção seletiva, corpo, escolha de palavras, impulso contido, erro, pausa e interpretação do ambiente. Use sentidos somente quando tiverem função narrativa.',
    '- CENA COMO CADEIA DE CONSEQUÊNCIAS: cada fala ou ação deve provocar uma reação, alterar a percepção ou criar uma pequena decisão. Desenvolva a cena em batidas irregulares; permita hesitação, interrupção, silêncio, mudança de assunto, mal-entendido e respostas incompletas quando forem compatíveis com os personagens.',
    '- SUBJETIVIDADE SEM ONISCIÊNCIA: em primeira pessoa ou terceira pessoa limitada, mostre apenas o que o foco percebe, recorda, suspeita ou interpreta. Não transforme expressão alheia em certeza nem revele pensamentos de outro personagem ao narrador sem acesso narrativo explícito.',
    '- DIÁLOGO COM INTENÇÃO: cada fala deve fazer algo além de informar — proteger, provocar, testar, esconder, seduzir, recusar, negociar ou buscar controle. Não faça personagens explicarem sentimentos que suas ações e subtextos já comunicam.',
    '- IDENTIDADE VOCAL RADICALMENTE DISTINTA: cada personagem pensa, observa e fala de acordo com sua origem, idade, profissão, feridas, valores e temperamento. Preserve gírias, informalidade, palavrões, ironia, silêncio e vocabulário próprios quando estiverem na ficha; não aplique o estilo de um personagem aos demais.',
    '- ANTI-CACETE: varie construções, ritmo, imagens e respostas físicas. Não use como reflexo automático "o maxilar travou", "o coração disparou", "o ar ficou preso", "o peito apertou", "o mundo pareceu parar" ou equivalentes; escolha manifestações específicas da situação e da pessoa.',
    '- DESENVOLVIMENTO PROPORCIONAL & RITMO ORGÂNICO: confrontos, revelações, traições e reconciliações exigem progressão e consequências; momentos cotidianos podem ser leves e naturais. Não transforme toda interação em melodrama nem encerre artificialmente uma cena aberta à participação da usuária.',
    `- Calibração ativa desta história: profundidade psicológica = ${depthSetting} | ritmo = ${paceSetting} | nível de detalhamento = ${story.detailLevel}.`,
    '- REVISÃO INTERNA ANTES DE ENTREGAR: confirme continuidade, voz individual, ponto de vista, conhecimento permitido, reação causal, naturalidade do diálogo e ausência de repetição. Se o trecho parecer um resumo genérico, reescreva-o com percepção e consequência — sem aumentar o texto artificialmente. Nunca mostre esta revisão.',
  ];

  // Spotlight the active narrator's psychological core & accumulated evolution right inside the depth engine
  if (activeNarrator) {
    const narratorNorm = normalizeTextForMatch(activeNarrator.name);
    const narratorEvos = evolutions.filter(
      (ev) => normalizeTextForMatch(ev.characterName) === narratorNorm,
    );
    const spotlightParts: string[] = [];
    if (activeNarrator.personality) spotlightParts.push(`Temperamento/Psicologia: ${activeNarrator.personality}`);
    const draft = activeNarrator.referenceMeta?.fictionalDraft;
    if (draft?.fears) spotlightParts.push(`Medos/Inseguranças: ${draft.fears}`);
    if (activeNarrator.objectivesAndMotivations || draft?.goals) {
      spotlightParts.push(`Motivações/Desejos: ${activeNarrator.objectivesAndMotivations || draft?.goals}`);
    }
    if (activeNarrator.limits || draft?.weaknesses) {
      spotlightParts.push(`Limites/Vulnerabilidades: ${activeNarrator.limits || draft?.weaknesses}`);
    }
    if (activeNarrator.speechStyle || draft?.speechStyle) {
      spotlightParts.push(`Voz & cadência de fala: ${activeNarrator.speechStyle || draft?.speechStyle}`);
    }
    if (activeNarrator.secrets || draft?.secrets) {
      spotlightParts.push(`Segredos que carrega: ${activeNarrator.secrets || draft?.secrets}`);
    }
    if (narratorEvos.length > 0) {
      const evoSummary = narratorEvos.slice(0, 5).map((ev) => {
        const aspect = getEvolutionAspectLabel(ev.dimension, ev.aspectLabel);
        const target = ev.targetCharacterName ? ` sobre ${ev.targetCharacterName}` : '';
        const trail = formatEvolutionValueTrail(ev);
        return `${aspect}${target}: ${ev.newState} (${trail})`;
      });
      spotlightParts.push(`Peso emocional acumulado agora: ${evoSummary.join(' ; ')}`);
    }

    if (spotlightParts.length > 0) {
      lines.push(
        `FOCO PSICOLÓGICO DO NARRADOR ATIVO (${activeNarratorName || activeNarrator.name}): filtre TODA a percepção da cena por esta lente interna:`,
        ...spotlightParts.map((p) => `  • ${p}`),
      );
    }
  }

  return lines;
}

export function buildNarrativeEnginePromptBlocks(params: {
  story: Story;
  narrativeMemories?: NarrativeMemoryItem[];
  scenePanel?: ScenePanelState;
  evolutions?: CharacterEvolutionEntry[];
  recentMessageText?: string;
  activeNarratorName?: string | null;
}): string[] {
  const {
    story,
    narrativeMemories = [],
    scenePanel: explicitScene,
    evolutions = [],
    recentMessageText = '',
    activeNarratorName = null,
  } = params;
  const lines: string[] = [];

  const scene = explicitScene || story.scenePanel;
  if (scene) {
    const isNonPinnedStart = scene.sceneMode === 'starting_point' && !scene.isPinned;
    const turnsSinceApplied = Math.max(
      0,
      (story.messages?.length || 0) - (scene.appliedAtMessageCount ?? 0),
    );
    const hasSeedDetails = Boolean(
      scene.location?.trim() ||
        scene.inStoryDate?.trim() ||
        scene.inStoryTime?.trim() ||
        scene.climate?.trim() ||
        scene.currentSceneSummary?.trim() ||
        (scene.activeRelationships && scene.activeRelationships.length > 0) ||
        (scene.pendingEvents && scene.pendingEvents.length > 0) ||
        (scene.previousScenes && scene.previousScenes.length > 0) ||
        scene.presentCharacters.length > 0 ||
        scene.absentCharacters.length > 0,
    );

    if (hasSeedDetails) {
      if (isNonPinnedStart && turnsSinceApplied > 4) {
        const hasOngoingHooks = Boolean(
          (scene.previousScenes && scene.previousScenes.length > 0) ||
            (scene.pendingEvents && scene.pendingEvents.length > 0),
        );
        if (hasOngoingHooks) {
          lines.push('', '=== CONTINUIDADE & ACONTECIMENTOS EM ABERTO (NÃO FIXO) ===');
          if (scene.previousScenes && scene.previousScenes.length > 0) {
            lines.push(
              `Cenas anteriores recentes: ${scene.previousScenes.slice(-5).join(' -> ')}`,
            );
          }
          if (scene.pendingEvents.length > 0) {
            lines.push(`Acontecimentos / ganchos que ainda podem se desenrolar: ${scene.pendingEvents.join('; ')}`);
          }
        }
      } else {
        lines.push(
          '',
          isNonPinnedStart
            ? '=== PONTO DE PARTIDA DA CENA (INICIE A PARTIR DAQUI — NÃO FIXO) ==='
            : '=== PAINEL DE CENA ATUAL ===',
        );
        if (isNonPinnedStart) {
          lines.push(
            'Use estas informações apenas como ponto de partida para iniciar ou conduzir a cena atual. Elas NÃO são fixas: conforme a história avançar, permita que o local, o tempo, o clima e os acontecimentos evoluam naturalmente sem voltar ao início.',
          );
        }
        if (scene.location) lines.push(`Local da cena: ${scene.location}`);
        if (scene.inStoryDate || scene.inStoryTime) {
          lines.push(
            `Tempo na história: ${[scene.inStoryDate, scene.inStoryTime].filter(Boolean).join(' · ')}`,
          );
        }
        if (scene.climate) lines.push(`Clima emocional: ${scene.climate}`);
        if (scene.currentSceneSummary) {
          lines.push(
            isNonPinnedStart
              ? `O que está acontecendo no ponto de partida: ${scene.currentSceneSummary}`
              : `Estado imediato da cena: ${scene.currentSceneSummary}`,
          );
        }
        if (scene.presentCharacters.length > 0) {
          lines.push(`Personagens PRESENTES na cena: ${scene.presentCharacters.join(', ')}`);
        }
        if (scene.absentCharacters.length > 0) {
          lines.push(
            `Personagens AUSENTES desta cena (${scene.absentCharacters.join(', ')}): PROIBIDO fazê-los ouvir, reagir, interromper ou saber o que acontece aqui, a menos que cheguem fisicamente de forma justificada ou haja contato explícito.`,
          );
        }
        if (scene.characterStatuses.length > 0) {
          for (const st of scene.characterStatuses.filter((c) => c.present && (c.lastAction || c.emotionalState))) {
            lines.push(
              `- ${st.name}: ${[st.lastAction ? `Última ação: ${st.lastAction}` : '', st.emotionalState ? `Estado emocional: ${st.emotionalState}` : ''].filter(Boolean).join(' | ')}`,
            );
          }
        }
        if (scene.activeRelationships && scene.activeRelationships.length > 0) {
          lines.push(`Relações ativas nesta cena: ${scene.activeRelationships.join(' | ')}`);
        }
        if (scene.previousScenes && scene.previousScenes.length > 0) {
          lines.push(
            `Cenas anteriores recentes (continuidade imediata): ${scene.previousScenes.slice(-5).join(' -> ')}`,
          );
        }
        if (scene.pendingEvents.length > 0) {
          lines.push(`Acontecimentos / ganchos iniciais: ${scene.pendingEvents.join('; ')}`);
        }
      }
    }
  }

  // 4D Memory contextually selected & prioritized by long-term narrative weight
  const activeMems = narrativeMemories.filter((m) => m.content.trim().length > 0);
  if (activeMems.length > 0) {
    const queryContext = [
      recentMessageText,
      scene?.location || '',
      scene?.currentSceneSummary || '',
      scene?.climate || '',
      (scene?.activeRelationships || []).join(' '),
      (scene?.pendingEvents || []).join(' '),
    ]
      .filter(Boolean)
      .join(' ');
    const presentChars = scene?.presentCharacters || [];

    // Open Narrative Loops (FASE 3 & FASE 6): unresolved promises, traumas, and open consequences across turns
    // Exclude 'conhecimento' (handled by BARREIRA DE CONHECIMENTO) and deduplicate against 4D sections below so no memory repeats twice.
    const openLoops = selectContextualMemories(
      activeMems.filter((m) => m.dimension !== 'conhecimento' && inferUnresolvedStatus(m)),
      {
        recentQueryText: queryContext,
        presentCharacters: presentChars,
        activeNarratorName: activeNarratorName || undefined,
        limit: 14,
      },
    );
    const openLoopIds = new Set(openLoops.map((m) => m.id));

    const knowledgeMems = selectContextualMemories(
      activeMems.filter((m) => m.dimension === 'conhecimento'),
      {
        recentQueryText: queryContext,
        presentCharacters: presentChars,
        activeNarratorName: activeNarratorName || undefined,
        limit: 26,
      },
    );
    const generalMems = selectContextualMemories(
      activeMems.filter((m) => m.dimension === 'geral' && !openLoopIds.has(m.id)),
      {
        recentQueryText: queryContext,
        presentCharacters: presentChars,
        activeNarratorName: activeNarratorName || undefined,
        limit: 24,
      },
    );
    const charMems = selectContextualMemories(
      activeMems.filter((m) => m.dimension === 'personagem' && !openLoopIds.has(m.id)),
      {
        recentQueryText: queryContext,
        presentCharacters: presentChars,
        activeNarratorName: activeNarratorName || undefined,
        limit: 24,
      },
    );
    const emotionalMems = selectContextualMemories(
      activeMems.filter((m) => m.dimension === 'emocional' && !openLoopIds.has(m.id)),
      {
        recentQueryText: queryContext,
        presentCharacters: presentChars,
        activeNarratorName: activeNarratorName || undefined,
        limit: 22,
      },
    );

    if (openLoops.length > 0) {
      lines.push(
        '',
        '=== FIOS NARRATIVOS EM ABERTO (PROMESSAS, CONFLITOS, SEGREDOS & CONSEQUÊNCIAS NÃO RESOLVIDAS) ===',
        'Estes acontecimentos de longo prazo continuam ativos na memória da história mesmo após vários turnos intermediários. Conecte-os naturalmente ao subtexto, às reações e às decisões dos personagens (sempre respeitando quem sabe o quê) sem exigir que a usuária repita o passado:',
      );
      for (const m of openLoops) {
        const catLabel = MEMORY_CATEGORY_LABELS[inferMemoryCategory(m)];
        const who = [m.characterName, m.targetCharacterName ? `-> ${m.targetCharacterName}` : '']
          .filter(Boolean)
          .join(' ');
        const meta = [
          catLabel,
          m.pinned ? 'FIXADA' : '',
          m.importance === 'critica' ? 'CRÍTICA' : m.importance === 'alta' ? 'ALTA' : '',
          who,
          m.inStoryDate || '',
        ]
          .filter(Boolean)
          .join(' · ');
        lines.push(`- [${meta}] ${m.content}`);
      }
    }

    if (knowledgeMems.length > 0) {
      lines.push('', '=== BARREIRA DE CONHECIMENTO ("QUEM SABE O QUÊ") ===');
      lines.push(
        'Respeite rigorosamente os 6 estados epistêmicos e a assimetria de informação: um personagem NUNCA age com base em segredos que DESCONHECE, fatos ocorridos fora da presença dele ou pensamentos em <i>itálico</i>. Se SUSPEITA, age com cautela/dúvida sem tratar como fato confirmado; se ACREDITA INCORRETAMENTE, age com base na crença falsa até ser desmentida na cena; se OUVIU DE TERCEIROS, trata como relato e não como memória presencial.',
      );
      for (const m of knowledgeMems) {
        const who = [m.characterName, m.targetCharacterName ? `-> ${m.targetCharacterName}` : '']
          .filter(Boolean)
          .join(' ');
        const epistemic = inferEpistemicState(m);
        const epistemicTag = epistemic ? EPISTEMIC_STATE_LABELS[epistemic] : '';
        const polarityTag =
          m.knowledgePolarity === 'nao_sabe'
            ? 'NÃO SABE'
            : m.knowledgePolarity === 'segredo'
              ? 'SEGREDO'
              : m.knowledgePolarity === 'sabe'
                ? 'SABE'
                : '';
        const isolationParts: string[] = [];
        if (m.witnesses && m.witnesses.length > 0) {
          isolationParts.push(`Sabem/Presenciaram: ${m.witnesses.join(', ')}`);
        }
        if (m.excludedCharacters && m.excludedCharacters.length > 0) {
          isolationParts.push(`NÃO sabem (PROIBIDO saber/reagir): ${m.excludedCharacters.join(', ')}`);
        }
        const meta = [
          m.status.toUpperCase(),
          epistemicTag,
          polarityTag,
          m.pinned ? 'FIXADA' : '',
          m.importance === 'critica' ? 'CRÍTICA' : '',
          who,
          m.inStoryDate || '',
        ]
          .filter(Boolean)
          .join(' · ');
        lines.push(
          `- [${meta}] ${m.content}${isolationParts.length > 0 ? ` (${isolationParts.join(' | ')})` : ''}`,
        );
      }
    }

    if (generalMems.length > 0 || charMems.length > 0 || emotionalMems.length > 0) {
      lines.push('', '=== MEMÓRIA ESTRUTURADA 4D DA NARRATIVA ===');
      const formatMemLine = (m: NarrativeMemoryItem, prefixParts: string[]) => {
        const catLabel = MEMORY_CATEGORY_LABELS[inferMemoryCategory(m)];
        const impactTag =
          typeof m.emotionalImpact === 'number' && m.emotionalImpact >= 4
            ? `IMPACTO ${m.emotionalImpact}/5`
            : '';
        const meta = [
          ...prefixParts,
          catLabel,
          m.status,
          m.pinned ? 'FIXADA' : '',
          m.importance === 'critica' ? 'CRÍTICA' : m.importance === 'alta' ? 'ALTA' : '',
          impactTag,
          m.inStoryDate || '',
        ]
          .filter(Boolean)
          .join(' · ');
        return `- [${meta}] ${m.content}`;
      };

      if (generalMems.length > 0) {
        lines.push('Memória Geral (fatos permanentes, promessas, acontecimentos, cronologia):');
        for (const m of generalMems) {
          lines.push(formatMemLine(m, []));
        }
      }
      if (charMems.length > 0) {
        lines.push('Memória dos Personagens (traços, hábitos, mudanças, segredos pessoais):');
        for (const m of charMems) {
          lines.push(formatMemLine(m, [m.characterName || 'Personagem']));
        }
      }
      if (emotionalMems.length > 0) {
        lines.push('Memória Emocional & Vínculos (confiança, mágoas, traumas, apego, medo, promessas afetivas):');
        for (const m of emotionalMems) {
          const who = [m.characterName, m.targetCharacterName ? `sobre ${m.targetCharacterName}` : '']
            .filter(Boolean)
            .join(' ');
          lines.push(formatMemLine(m, [who || 'Emocional']));
        }
      }
    }
  }

  if (evolutions.length > 0) {
    // Consolidate by canonical key (character + aspect + target) for current state AND FULL causal chronological arc
    const sortedDesc = [...evolutions].sort(
      (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0),
    );
    const currentStateByKey = new Map<string, CharacterEvolutionEntry>();
    for (const ev of sortedDesc) {
      const key = buildEvolutionCanonicalKey(
        ev.characterName,
        ev.dimension,
        ev.targetCharacterName,
        ev.aspectLabel,
      );
      if (!currentStateByKey.has(key)) {
        currentStateByKey.set(key, ev);
      }
    }

    lines.push(
      '',
      '=== ESTADO ATUAL CONSOLIDADO DOS PERSONAGENS (EVOLUÇÃO CONTÍNUA) ===',
      'REGRA DE CONTINUIDADE PSICOLÓGICA DA EVOLUÇÃO: O estado atual carrega a memória integral de TODA a trajetória anterior. Perdão ou reconciliação parcial NUNCA apaga a lembrança de traições, mágoas, rupturas ou medos passados — a confiança só se reconstrói gradualmente e mantém cicatrizes reais.',
    );
    const arcLines: string[] = [];

    for (const ev of currentStateByKey.values()) {
      const target = ev.targetCharacterName ? ` -> ${ev.targetCharacterName}` : '';
      const aspectLabel = getEvolutionAspectLabel(ev.dimension, ev.aspectLabel);
      const scoreMeta =
        typeof ev.trustScore === 'number' ? ` · ${aspectLabel}: ${ev.trustScore}/100` : '';
      const reasonParts = [
        ev.triggerReason ? `Motivo: ${ev.triggerReason}` : '',
        ev.triggerEvent ? `Evento: ${ev.triggerEvent}` : '',
        ev.inStoryDate ? `Momento: ${ev.inStoryDate}` : '',
      ].filter(Boolean);
      lines.push(
        `- ${ev.characterName}${target} [${ev.dimension}${scoreMeta}]: Estado atual = ${ev.newState}${reasonParts.length > 0 ? ` (${reasonParts.join(' | ')})` : ''}`,
      );

      const hist = getEvolutionHistory(ev);
      if (hist.length >= 2) {
        const trail = formatEvolutionValueTrail(ev);
        const latestStep = hist[hist.length - 1];
        const prevLabel = latestStep.previousState || hist[hist.length - 2]?.newState;
        // Preserve the ENTIRE causal arc (first anchor + intermediate turning points + latest step)
        const stepsToShow = hist.length <= 6 ? hist : [hist[0], ...hist.slice(-5)];
        const stepChain = stepsToShow
          .map((step, idx) => {
            const valPart =
              typeof step.newValue === 'number'
                ? typeof step.previousValue === 'number' && idx === 0
                  ? `${step.previousValue}->${step.newValue}/100`
                  : `${step.newValue}/100`
                : '';
            const causePart = [
              step.triggerEvent ? `Evento: ${step.triggerEvent}` : '',
              step.triggerReason ? `Motivo: ${step.triggerReason}` : '',
              step.inStoryDate ? step.inStoryDate : '',
            ]
              .filter(Boolean)
              .join('; ');
            return `${valPart ? `[${valPart}] ` : ''}${step.newState}${causePart ? ` (${causePart})` : ''}`;
          })
          .join(' -> ');
        arcLines.push(
          `- ${ev.characterName}${target} [${aspectLabel} · Trajetória: ${trail}]: ${prevLabel ? `${prevLabel} -> ` : ''}${latestStep.newState}${latestStep.triggerReason ? ` (Motivo: ${latestStep.triggerReason})` : ''}`,
          `  • Arco causal completo: ${stepChain}`,
        );
      } else if (ev.previousState) {
        arcLines.push(
          `- ${ev.characterName}${target} [${aspectLabel}]: ${ev.previousState} -> ${ev.newState}${ev.triggerEvent ? ` (Evento: ${ev.triggerEvent})` : ''}${ev.triggerReason ? ` (Motivo: ${ev.triggerReason})` : ''}`,
        );
      }
    }

    if (arcLines.length > 0) {
      lines.push('', '=== HISTÓRICO RECENTE DE MUDANÇAS DOS PERSONAGENS (ARCO CAUSAL COMPLETO) ===');
      for (const aLine of arcLines.slice(0, 24)) {
        lines.push(aLine);
      }
    }
  }

  const nc = story.narrativeCustomization
    ? { ...DEFAULT_NARRATIVE_CUSTOMIZATION, ...story.narrativeCustomization }
    : undefined;
  if (nc) {
    lines.push(
      '',
      '=== PERSONALIZAÇÃO NARRATIVA AVANÇADA (SUBORDINADA ÀS REGRAS OBRIGATÓRIAS E REGRAS DE OURO) ===',
      `- Proporção de diálogos: ${nc.dialogueRatio}`,
      `- Detalhamento de ambiente: ${nc.environmentDetail}`,
      `- Profundidade psicológica: ${nc.psychologicalDepth}`,
      `- Ritmo da narrativa: ${nc.narrativePace}`,
      `- Participação do narrador: ${nc.narratorParticipation}`,
      nc.activeCharacterLimit > 0
        ? `- Limite recomendado de personagens ativos por cena: até ${nc.activeCharacterLimit}`
        : '',
      `- Intensidade emocional calibrada: ${nc.emotionalIntensity}/4`,
      nc.rpgMode
        ? '- MODO RPG ATIVO: escreva reações e falas de múltiplos personagens, respeitando quem é controlado pela usuária e sem controlar sua personagem.'
        : '',
      nc.hierarchicalViewpoints
        ? '- HIERARQUIA DE PONTOS DE VISTA ATIVA: priorize personagens principais e seus objetivos antes de secundários; alterne o foco somente quando houver motivo narrativo claro.'
        : '',
      nc.speakerFormatting
        ? '- FORMATO DE FALAS: quando houver fala identificável, use "Nome do personagem: fala" em linhas separadas; a interface exibirá o nome em negrito e na cor individual da ficha.'
        : '',
    );
  }

  return lines.filter((line) => line !== '');
}
