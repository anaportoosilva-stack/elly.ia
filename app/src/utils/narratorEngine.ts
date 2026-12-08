import { Character, NarrativeMemoryItem, ScenePanelState, Story } from '../types/elly';

export type CharacterNarrativeRole = 'user' | 'main' | 'secondary';

export type NarratorSelectionReason =
  | 'manual_override'
  | 'scene_locked'
  | 'main_priority'
  | 'direct_interlocutor'
  | 'present_secondary_fallback'
  | 'no_eligible_character';

export interface NarratorDecision {
  narratorName: string | null;
  narratorCharacter: Character | null;
  narratorRole: CharacterNarrativeRole | null;
  narratorPriority: number | null;
  reason: NarratorSelectionReason;
  mode: 'auto' | 'manual';
  lockedForScene: boolean;
  sceneChanged: boolean;
  presentCharacters: string[];
  absentCharacters: string[];
  presentMainCharacters: Array<{ name: string; priority: number }>;
  interlocutorName: string | null;
  explanation: string;
}

function normalizeName(name?: string | null): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function formatPriorityNumber(priority: number): string {
  const safe = Math.max(1, Math.floor(priority));
  return safe < 10 ? `0${safe}` : String(safe);
}

/**
 * Classifies a character within a story into:
 * - 'user' (Minha personagem — NEVER controlled or selected as AI narrator)
 * - 'main' (Personagem principal — ordered numerically 01, 02, 03...)
 * - 'secondary' (Personagem secundário — narrates in 1st person only when no main is physically present)
 */
export function getCharacterNarrativeRole(
  char: Character,
  userCharacterName?: string,
): CharacterNarrativeRole {
  if (char.controlMode === 'user' || char.narrativeRole === 'user') {
    return 'user';
  }
  const userNorm = normalizeName(userCharacterName);
  if (
    userNorm &&
    (normalizeName(char.name) === userNorm ||
      (char.nickname && normalizeName(char.nickname) === userNorm))
  ) {
    return 'user';
  }
  if (char.narrativeRole === 'main') return 'main';
  if (char.narrativeRole === 'secondary' || char.isSecondary) return 'secondary';
  // Legacy non-secondary AI characters default to 'main'
  return 'main';
}

export function isUserControlledCharacter(
  nameOrChar: string | Character,
  story: Pick<Story, 'userCharacter' | 'characters'>,
): boolean {
  if (typeof nameOrChar !== 'string') {
    return getCharacterNarrativeRole(nameOrChar, story.userCharacter) === 'user';
  }
  const targetNorm = normalizeName(nameOrChar);
  if (!targetNorm) return false;
  if (normalizeName(story.userCharacter) === targetNorm) return true;
  const matched = (story.characters || []).find(
    (c) => normalizeName(c.name) === targetNorm || (c.nickname && normalizeName(c.nickname) === targetNorm),
  );
  return matched ? getCharacterNarrativeRole(matched, story.userCharacter) === 'user' : false;
}

/**
 * Ensures all active main characters have unique sequential 1-based priorities (1, 2, 3...).
 * Never removes characters, memories, tags, or relationships.
 */
export function normalizeMainNarratorPriorities(
  characters: Character[],
  userCharacterName?: string,
): Character[] {
  const activeMains = characters
    .filter((c) => !c.archived && getCharacterNarrativeRole(c, userCharacterName) === 'main')
    .sort((a, b) => {
      const pa = typeof a.narratorPriority === 'number' && a.narratorPriority > 0 ? a.narratorPriority : 9999;
      const pb = typeof b.narratorPriority === 'number' && b.narratorPriority > 0 ? b.narratorPriority : 9999;
      if (pa !== pb) return pa - pb;
      return (a.updatedAt || 0) - (b.updatedAt || 0);
    });

  const priorityMap = new Map<string, number>();
  activeMains.forEach((c, idx) => {
    priorityMap.set(c.id, idx + 1);
  });

  return characters.map((c) => {
    const role = getCharacterNarrativeRole(c, userCharacterName);
    if (role === 'user') {
      return {
        ...c,
        narrativeRole: 'user',
        controlMode: 'user',
        isSecondary: false,
        narratorPriority: undefined,
      };
    }
    if (role === 'main' && !c.archived) {
      return {
        ...c,
        narrativeRole: 'main',
        controlMode: 'ai',
        isSecondary: false,
        narratorPriority: priorityMap.get(c.id) || 1,
      };
    }
    return {
      ...c,
      narrativeRole: role === 'main' ? 'main' : 'secondary',
      controlMode: 'ai',
      isSecondary: role === 'secondary',
      narratorPriority: undefined,
    };
  });
}

/**
 * Changes a character's role in the story without losing any data, messages, memories, or relationships.
 */
export function setCharacterNarrativeRole(
  characters: Character[],
  characterId: string,
  role: CharacterNarrativeRole,
  userCharacterName?: string,
): Character[] {
  const now = Date.now();
  const maxPriority = characters.reduce(
    (max, c) => (typeof c.narratorPriority === 'number' && c.narratorPriority > max ? c.narratorPriority : max),
    0,
  );

  const updated = characters.map((c) => {
    if (c.id !== characterId) return c;
    if (role === 'user') {
      return {
        ...c,
        narrativeRole: 'user' as const,
        controlMode: 'user' as const,
        isSecondary: false,
        narratorPriority: undefined,
        updatedAt: now,
      };
    }
    if (role === 'main') {
      return {
        ...c,
        narrativeRole: 'main' as const,
        controlMode: 'ai' as const,
        isSecondary: false,
        narratorPriority: c.narratorPriority || maxPriority + 1,
        updatedAt: now,
      };
    }
    return {
      ...c,
      narrativeRole: 'secondary' as const,
      controlMode: 'ai' as const,
      isSecondary: true,
      narratorPriority: undefined,
      updatedAt: now,
    };
  });

  return normalizeMainNarratorPriorities(updated, userCharacterName);
}

/**
 * Reorders Main Narrator priorities (01, 02, 03...) — promote to 01 or move up/down.
 */
export function reorderMainNarrators(
  characters: Character[],
  options: {
    promoteToFirstId?: string;
    moveId?: string;
    direction?: 'up' | 'down';
    userCharacterName?: string;
  },
): Character[] {
  const normalized = normalizeMainNarratorPriorities(characters, options.userCharacterName);
  const mains = normalized
    .filter((c) => !c.archived && c.narrativeRole === 'main')
    .sort((a, b) => (a.narratorPriority || 999) - (b.narratorPriority || 999));

  const ids = mains.map((m) => m.id);

  if (options.promoteToFirstId) {
    const idx = ids.indexOf(options.promoteToFirstId);
    if (idx > 0) {
      ids.splice(idx, 1);
      ids.unshift(options.promoteToFirstId);
    } else if (idx === -1) {
      // Promote even if previously secondary
      const promoted = setCharacterNarrativeRole(
        normalized,
        options.promoteToFirstId,
        'main',
        options.userCharacterName,
      );
      return reorderMainNarrators(promoted, {
        promoteToFirstId: options.promoteToFirstId,
        userCharacterName: options.userCharacterName,
      });
    }
  } else if (options.moveId && options.direction) {
    const idx = ids.indexOf(options.moveId);
    if (idx >= 0) {
      const targetIdx = options.direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx >= 0 && targetIdx < ids.length) {
        const [item] = ids.splice(idx, 1);
        ids.splice(targetIdx, 0, item);
      }
    }
  }

  const newPriorityById = new Map<string, number>();
  ids.forEach((id, index) => newPriorityById.set(id, index + 1));

  const now = Date.now();
  return normalized.map((c) => {
    const nextPriority = newPriorityById.get(c.id);
    if (nextPriority === undefined) return c;
    return {
      ...c,
      narratorPriority: nextPriority,
      updatedAt: now,
    };
  });
}

function findCharacterByName(characters: Character[], name?: string | null): Character | null {
  const target = normalizeName(name);
  if (!target) return null;
  return (
    characters.find(
      (c) =>
        !c.archived &&
        (normalizeName(c.name) === target || (c.nickname && normalizeName(c.nickname) === target)),
    ) || null
  );
}

function getCharacterSearchTokens(charOrName: Character | string): string[] {
  if (typeof charOrName === 'string') {
    const clean = normalizeName(charOrName);
    const first = clean.split(/\s+/)[0];
    return Array.from(new Set([clean, first].filter((t) => t.length >= 2)));
  }
  const tokens: string[] = [];
  const full = normalizeName(charOrName.name);
  if (full) {
    tokens.push(full);
    const first = full.split(/\s+/)[0];
    if (first && first.length >= 2) tokens.push(first);
  }
  if (charOrName.nickname) {
    const nick = normalizeName(charOrName.nickname);
    if (nick.length >= 2) tokens.push(nick);
  }
  return Array.from(new Set(tokens));
}

function textMentionsName(text: string, tokens: string[]): number {
  const normalized = normalizeName(text);
  if (!normalized) return -1;
  let bestPos = -1;
  for (const tok of tokens) {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'g');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(normalized)) !== null) {
      if (match.index > bestPos) {
        bestPos = match.index;
      }
    }
  }
  return bestPos;
}

/**
 * Resolves the physically present non-user character directly interacting with the user's character.
 */
export function detectActiveInterlocutor(params: {
  story: Story;
  scenePanel?: ScenePanelState;
  presentNonUserNames: string[];
  recentUserMessage?: string;
  recentAssistantMessage?: string;
}): string | null {
  const { story, scenePanel, presentNonUserNames, recentUserMessage, recentAssistantMessage } = params;
  if (presentNonUserNames.length === 0) return null;

  const findPresentMatch = (candidateName?: string | null): string | null => {
    const norm = normalizeName(candidateName);
    if (!norm) return null;
    return presentNonUserNames.find((n) => normalizeName(n) === norm) || null;
  };

  // 1. Check latest user message for direct mention / addressing a present character
  if (recentUserMessage && recentUserMessage.trim()) {
    let bestName: string | null = null;
    let bestPos = -1;
    for (const name of presentNonUserNames) {
      const charObj = findCharacterByName(story.characters || [], name);
      const pos = textMentionsName(recentUserMessage, getCharacterSearchTokens(charObj || name));
      if (pos > bestPos) {
        bestPos = pos;
        bestName = name;
      }
    }
    if (bestName) return bestName;
  }

  // 2. Check explicit activeInterlocutorName in ScenePanel (must be physically present!)
  const explicit = findPresentMatch(scenePanel?.activeInterlocutorName);
  if (explicit) return explicit;

  // 3. Check latest assistant message for dialogue speaker or character focus among present chars
  if (recentAssistantMessage && recentAssistantMessage.trim()) {
    let bestName: string | null = null;
    let bestPos = -1;
    for (const name of presentNonUserNames) {
      const charObj = findCharacterByName(story.characters || [], name);
      const pos = textMentionsName(recentAssistantMessage, getCharacterSearchTokens(charObj || name));
      if (pos > bestPos) {
        bestPos = pos;
        bestName = name;
      }
    }
    if (bestName) return bestName;
  }

  // 4. Fallback to first physically present non-user character
  return presentNonUserNames[0] || null;
}

/**
 * Deterministic 1st-Person Narrator Engine.
 * MUST execute BEFORE prompt assembly so the narrator is decided deterministically,
 * never left to AI guesswork or random switching.
 *
 * Hierarchy:
 * 1. Manual Override (when `narratorMode === 'manual'` & valid non-user character chosen)
 * 2. Scene Lock (when `lockNarratorForScene` is active in the SAME location and narrator is still present)
 * 3. Priority 1 — Main Characters physically present in the scene, ordered by numeric priority (01, 02, 03...)
 * 4. Priority 2 — Direct Interlocutor physically present with user's character (when NO main character is present)
 * 5. Fallback — First physically present secondary character
 */
export function resolveSceneNarrator(params: {
  story: Story;
  scenePanel?: ScenePanelState;
  recentUserMessage?: string;
  recentAssistantMessage?: string;
  previousNarratorName?: string;
  previousLocation?: string;
}): NarratorDecision {
  const {
    story,
    scenePanel: explicitScene,
    recentUserMessage,
    recentAssistantMessage,
    previousNarratorName,
    previousLocation,
  } = params;

  const scene = explicitScene || story.scenePanel;
  const normalizedChars = normalizeMainNarratorPriorities(story.characters || [], story.userCharacter);
  const activeChars = normalizedChars.filter((c) => !c.archived);

  const prevLocNorm = normalizeName(previousLocation);
  const currLocNorm = normalizeName(scene?.location);
  const sceneChanged = Boolean(prevLocNorm && currLocNorm && prevLocNorm !== currLocNorm);

  // Determine physically present vs absent characters.
  // CRITICAL: Never confuse story registration with physical presence!
  const hasExplicitPresence = Boolean(
    scene && (scene.presentCharacters.length > 0 || scene.absentCharacters.length > 0),
  );

  const rawPresentNames = hasExplicitPresence
    ? [...(scene?.presentCharacters || [])]
    : activeChars.map((c) => c.name);
  const absentNormSet = new Set((scene?.absentCharacters || []).map((n) => normalizeName(n)));

  const presentNames = Array.from(new Set(rawPresentNames.map((n) => n.trim()).filter(Boolean))).filter(
    (name) => !absentNormSet.has(normalizeName(name)),
  );
  const absentNames = Array.from(
    new Set([
      ...(scene?.absentCharacters || []).map((n) => n.trim()).filter(Boolean),
      ...activeChars
        .map((c) => c.name)
        .filter((name) => !presentNames.some((p) => normalizeName(p) === normalizeName(name))),
    ]),
  );

  const presentNormSet = new Set(presentNames.map((n) => normalizeName(n)));

  // Filter out user-controlled character from narrator eligibility
  const presentNonUserNames = presentNames.filter(
    (name) => !isUserControlledCharacter(name, { ...story, characters: activeChars }),
  );

  // Physically present main characters sorted strictly by narratorPriority (01, 02, 03...)
  const presentMainChars = activeChars
    .filter(
      (c) =>
        c.narrativeRole === 'main' &&
        (presentNormSet.has(normalizeName(c.name)) ||
          (c.nickname && presentNormSet.has(normalizeName(c.nickname)))),
    )
    .sort((a, b) => (a.narratorPriority || 999) - (b.narratorPriority || 999));

  const presentMainSummary = presentMainChars.map((c) => ({
    name: c.name,
    priority: c.narratorPriority || 999,
  }));

  // 1. MANUAL OVERRIDE (highest priority while active; never allows user's own character)
  if (scene?.narratorMode === 'manual' && scene.manualNarratorName?.trim()) {
    const manualName = scene.manualNarratorName.trim();
    if (!isUserControlledCharacter(manualName, { ...story, characters: activeChars })) {
      const matchedChar = findCharacterByName(activeChars, manualName);
      return {
        narratorName: matchedChar?.name || manualName,
        narratorCharacter: matchedChar,
        narratorRole: matchedChar ? getCharacterNarrativeRole(matchedChar, story.userCharacter) : 'secondary',
        narratorPriority: matchedChar?.narratorPriority ?? null,
        reason: 'manual_override',
        mode: 'manual',
        lockedForScene: Boolean(scene.lockNarratorForScene),
        sceneChanged,
        presentCharacters: presentNames,
        absentCharacters: absentNames,
        presentMainCharacters: presentMainSummary,
        interlocutorName: scene.activeInterlocutorName || null,
        explanation: `Narrador definido manualmente pela usuária: ${matchedChar?.name || manualName}.`,
      };
    }
  }

  // 2. SCENE LOCK (only while staying in the SAME scene/location and narrator remains physically present)
  const lockedCandidate = scene?.activeNarratorName || previousNarratorName;
  if (
    scene?.lockNarratorForScene &&
    !sceneChanged &&
    lockedCandidate &&
    presentNormSet.has(normalizeName(lockedCandidate)) &&
    !isUserControlledCharacter(lockedCandidate, { ...story, characters: activeChars })
  ) {
    const matchedChar = findCharacterByName(activeChars, lockedCandidate);
    return {
      narratorName: matchedChar?.name || lockedCandidate,
      narratorCharacter: matchedChar,
      narratorRole: matchedChar ? getCharacterNarrativeRole(matchedChar, story.userCharacter) : 'secondary',
      narratorPriority: matchedChar?.narratorPriority ?? null,
      reason: 'scene_locked',
      mode: 'auto',
      lockedForScene: true,
      sceneChanged: false,
      presentCharacters: presentNames,
      absentCharacters: absentNames,
      presentMainCharacters: presentMainSummary,
      interlocutorName: scene.activeInterlocutorName || null,
      explanation: `Narrador fixado para esta cena: ${matchedChar?.name || lockedCandidate}.`,
    };
  }

  // 3. PRIORITY 1 — MAIN CHARACTERS PHYSICALLY PRESENT BY NUMERIC ORDER (01, 02, 03...)
  if (presentMainChars.length > 0) {
    const winner = presentMainChars[0];
    const prio = winner.narratorPriority || 1;
    return {
      narratorName: winner.name,
      narratorCharacter: winner,
      narratorRole: 'main',
      narratorPriority: prio,
      reason: 'main_priority',
      mode: 'auto',
      lockedForScene: Boolean(scene?.lockNarratorForScene),
      sceneChanged,
      presentCharacters: presentNames,
      absentCharacters: absentNames,
      presentMainCharacters: presentMainSummary,
      interlocutorName: null,
      explanation: `Personagem principal ${formatPriorityNumber(prio)} (${winner.name}) está fisicamente presente na cena e tem prioridade sobre os demais.`,
    };
  }

  // 4. PRIORITY 2 — DIRECT INTERLOCUTOR (when NO main character is physically present)
  const interlocutor = detectActiveInterlocutor({
    story: { ...story, characters: activeChars },
    scenePanel: scene,
    presentNonUserNames,
    recentUserMessage,
    recentAssistantMessage,
  });

  if (interlocutor) {
    const matchedChar = findCharacterByName(activeChars, interlocutor);
    const isDirectFromContext = Boolean(
      recentUserMessage || scene?.activeInterlocutorName || recentAssistantMessage,
    );
    return {
      narratorName: matchedChar?.name || interlocutor,
      narratorCharacter: matchedChar,
      narratorRole: matchedChar ? getCharacterNarrativeRole(matchedChar, story.userCharacter) : 'secondary',
      narratorPriority: null,
      reason: isDirectFromContext ? 'direct_interlocutor' : 'present_secondary_fallback',
      mode: 'auto',
      lockedForScene: Boolean(scene?.lockNarratorForScene),
      sceneChanged,
      presentCharacters: presentNames,
      absentCharacters: absentNames,
      presentMainCharacters: [],
      interlocutorName: matchedChar?.name || interlocutor,
      explanation: `Nenhum personagem principal está fisicamente presente; ${matchedChar?.name || interlocutor} assume a narração em 1ª pessoa como interlocutor direto da cena.`,
    };
  }

  return {
    narratorName: null,
    narratorCharacter: null,
    narratorRole: null,
    narratorPriority: null,
    reason: 'no_eligible_character',
    mode: scene?.narratorMode === 'manual' ? 'manual' : 'auto',
    lockedForScene: Boolean(scene?.lockNarratorForScene),
    sceneChanged,
    presentCharacters: presentNames,
    absentCharacters: absentNames,
    presentMainCharacters: [],
    interlocutorName: null,
    explanation: 'Nenhum personagem não-usuário fisicamente presente nesta cena.',
  };
}

/**
 * Generates the mandatory deterministic narrator instruction block injected BEFORE prompt details.
 */
export function buildDynamicNarratorPromptBlock(
  decision: NarratorDecision,
  story: Story,
  narrativeMemories: NarrativeMemoryItem[] = [],
): string[] {
  const isThirdPerson = story.perspective === 'terceira';
  const lines: string[] = [
    '',
    isThirdPerson
      ? '=== NARRAÇÃO DINÂMICA FOCALIZADA EM 3ª PESSOA & HIERARQUIA DE NARRADORES (DECISÃO OBRIGATÓRIA DESTE TURNO) ==='
      : '=== NARRAÇÃO DINÂMICA EM 1ª PESSOA & HIERARQUIA DE NARRADORES (DECISÃO OBRIGATÓRIA DESTE TURNO) ===',
  ];

  if (!decision.narratorName) {
    lines.push(
      'Nenhum personagem secundário ou principal controlado pela IA está marcado como fisicamente presente na cena.',
      'Descreva apenas o ambiente, sensações físicas do cenário e eventos externos SEM assumir o controle da personagem da usuária.',
    );
    return lines;
  }

  const prioBadge =
    decision.narratorPriority !== null
      ? ` (Principal ${formatPriorityNumber(decision.narratorPriority)})`
      : decision.narratorRole === 'secondary'
        ? ' (Personagem Secundário / Interlocutor Direto)'
        : '';

  lines.push(
    `NARRADOR ATIVO DEFINIDO ANTES DA GERAÇÃO: ${decision.narratorName}${prioBadge}.`,
    `Critério aplicado: ${decision.explanation}`,
    isThirdPerson
      ? `OBRIGATÓRIO (PERSPECTIVA EM 3ª PESSOA LIMITADA): Narre TODO este turno em TERCEIRA PESSOA ("ele"/"ela", pelo nome) focalizada exclusivamente na mente, percepção sensorial, emoções, memórias e limites de conhecimento de ${decision.narratorName}.`
      : `OBRIGATÓRIO: Narre TODO este turno em PRIMEIRA PESSOA ("eu", "meu", "minha", "me") exclusivamente a partir da mente, percepção sensorial, emoções, memórias e limites de conhecimento de ${decision.narratorName}.`,
    `PROIBIDO alternar aleatoriamente de narrador no meio da resposta, narrar de dentro da mente de outros personagens presentes ou usar voz genérica/onisciente.`,
    `PROIBIDO controlar, escrever falas, ações, decisões ou pensamentos da personagem da usuária (${story.userCharacter || 'personagem da usuária'}).`,
    `FORMATO ESTRUTURAL PRESERVADO: mantenha pensamentos privados de ${decision.narratorName} em [THOUGHT]pensamento[/THOUGHT] e cada fala/ação de personagem em um bloco [TURN:#COR_HEX|Nome][ACTION]ação[/ACTION][SPEECH]fala[/SPEECH][/TURN], sem asteriscos, aspas ou travessões.`,
    `SEPARAÇÃO DE MENTE: ${decision.narratorName} NUNCA lê pensamentos em itálico da personagem da usuária nem de qualquer outro personagem.`,
  );

  if (decision.presentMainCharacters.length > 1) {
    const others = decision.presentMainCharacters
      .filter((m) => normalizeName(m.name) !== normalizeName(decision.narratorName))
      .map((m) => `${formatPriorityNumber(m.priority)} ${m.name}`);
    if (others.length > 0) {
      lines.push(
        `Outros personagens principais também presentes (${others.join(', ')}): interagem na cena apenas através do que ${decision.narratorName} consegue ver e ouvir externamente — NUNCA narre pensamentos privados deles nem transfira o foco interno para eles.`,
      );
    }
  }

  if (decision.absentCharacters.length > 0) {
    lines.push(
      `Personagens AUSENTES desta cena (${decision.absentCharacters.join(', ')}): NÃO podem narrar, ouvir, responder ou saber o que ocorre aqui.`,
    );
  }

  if (decision.sceneChanged) {
    lines.push(
      `TRANSIÇÃO DE CENA DETECTADA: houve troca de ambiente/cena. Recomece o ponto de vista estritamente dentro da mente de ${decision.narratorName}, sem misturar pensamentos, sentimentos ou informações que pertenciam apenas ao narrador da cena anterior.`,
    );
  }

  // Filter personal & knowledge memories relevant specifically to the active narrator across all 6 epistemic states
  const narratorNorm = normalizeName(decision.narratorName);
  const narratorId = decision.narratorCharacter?.id;
  const matchesList = (names?: string[]) =>
    Array.isArray(names) && names.some((n) => normalizeName(n) === narratorNorm);
  const matchesIdList = (ids?: string[]) =>
    Boolean(narratorId && Array.isArray(ids) && ids.includes(narratorId));

  const isOwnedByNarrator = (m: NarrativeMemoryItem) =>
    Boolean(
      (narratorId && (m.characterId === narratorId || m.characterIds?.includes(narratorId))) ||
        (m.characterName && normalizeName(m.characterName) === narratorNorm),
    );

  const forbiddenForNarrator = narrativeMemories.filter((m) => {
    if (matchesList(m.excludedCharacters) || matchesIdList(m.excludedCharacterIds)) return true;
    if (isOwnedByNarrator(m) && (m.knowledgePolarity === 'nao_sabe' || m.knowledgeState === 'desconhece')) {
      return true;
    }
    if (
      m.dimension === 'conhecimento' &&
      m.knowledgePolarity === 'segredo' &&
      Array.isArray(m.witnesses) &&
      m.witnesses.length > 0 &&
      !matchesList(m.witnesses) &&
      !matchesIdList(m.witnessCharacterIds)
    ) {
      return true;
    }
    return false;
  });

  const forbiddenIds = new Set(forbiddenForNarrator.map((m) => m.id));

  const narratorFalseBeliefs = narrativeMemories.filter(
    (m) =>
      !forbiddenIds.has(m.id) &&
      m.knowledgeState === 'acredita_incorretamente' &&
      (isOwnedByNarrator(m) || matchesList(m.witnesses) || matchesIdList(m.witnessCharacterIds)),
  );
  const narratorSuspicions = narrativeMemories.filter(
    (m) =>
      !forbiddenIds.has(m.id) &&
      m.knowledgeState === 'suspeita' &&
      (isOwnedByNarrator(m) || matchesList(m.witnesses) || matchesIdList(m.witnessCharacterIds)),
  );
  const specialEpistemicIds = new Set([
    ...forbiddenIds,
    ...narratorFalseBeliefs.map((m) => m.id),
    ...narratorSuspicions.map((m) => m.id),
  ]);

  const narratorCandidateMemories = narrativeMemories.filter((m) => {
    if (specialEpistemicIds.has(m.id)) return false;
    if (
      m.dimension !== 'conhecimento' &&
      m.dimension !== 'personagem' &&
      m.dimension !== 'emocional'
    ) {
      return false;
    }
    const isChar = isOwnedByNarrator(m);
    const isTarget =
      (m.targetCharacterId && m.targetCharacterId === narratorId) ||
      (m.targetCharacterName && normalizeName(m.targetCharacterName) === narratorNorm);
    const isWitness = matchesList(m.witnesses) || matchesIdList(m.witnessCharacterIds);
    return Boolean(isChar || isTarget || isWitness);
  });

  const importanceRank: Record<string, number> = {
    critica: 4,
    alta: 3,
    media: 2,
    baixa: 1,
  };
  const protectedNarratorMems = narratorCandidateMemories
    .filter((m) => m.pinned || m.importance === 'critica')
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const regularNarratorMems = narratorCandidateMemories
    .filter((m) => !m.pinned && m.importance !== 'critica')
    .sort(
      (a, b) =>
        (importanceRank[b.importance] || 0) - (importanceRank[a.importance] || 0) ||
        (b.updatedAt || 0) - (a.updatedAt || 0),
    )
    .slice(0, 16);
  const narratorKnowledge = [...protectedNarratorMems, ...regularNarratorMems];

  const epistemicShortTag = (state?: NarrativeMemoryItem['knowledgeState']) => {
    if (state === 'presenciou') return 'PRESENCIOU';
    if (state === 'ouviu') return 'OUVIU DE TERCEIROS';
    if (state === 'descobriu') return 'DESCOBRIU';
    return '';
  };

  if (narratorKnowledge.length > 0) {
    lines.push(`Memórias, vivências e conhecimentos confirmados de ${decision.narratorName}:`);
    for (const mem of narratorKnowledge) {
      const epTag = epistemicShortTag(mem.knowledgeState);
      lines.push(
        `- [${mem.dimension}${epTag ? ` · ${epTag}` : ''}${mem.pinned ? ' · FIXADA' : ''}${mem.importance === 'critica' ? ' · CRÍTICA' : ''}] ${mem.content}`,
      );
    }
  }

  if (narratorSuspicions.length > 0) {
    lines.push(
      `SUSPEITAS EM ABERTO DE ${decision.narratorName.toUpperCase()} (tratar como dúvida/desconfiança, NUNCA como fato confirmado):`,
    );
    for (const mem of narratorSuspicions) {
      lines.push(`- [SUSPEITA DE ${decision.narratorName.toUpperCase()}] ${mem.content}`);
    }
  }

  if (narratorFalseBeliefs.length > 0) {
    lines.push(
      `CRENÇAS EQUIVOCADAS DE ${decision.narratorName.toUpperCase()} (age como se acreditasse nisso até ser desmentido na cena):`,
    );
    for (const mem of narratorFalseBeliefs) {
      lines.push(`- [ACREDITA INCORRETAMENTE] ${mem.content}`);
    }
  }

  if (forbiddenForNarrator.length > 0) {
    lines.push(
      `BARREIRA ESTRITA — O QUE ${decision.narratorName} NÃO SABE (PROIBIDO mencionar, deduzir, reagir ou pensar como se soubesse):`,
    );
    for (const mem of forbiddenForNarrator) {
      lines.push(`- [DESCONHECIDO POR ${decision.narratorName.toUpperCase()}] ${mem.content}`);
    }
  }

  return lines;
}
