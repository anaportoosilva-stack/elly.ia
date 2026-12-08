import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { HarmBlockThreshold } from '@google/genai';
import { initializeCoreTables, migrateSchema } from '../server/db';
import {
  addCharacterEvolution,
  cloneStoryNarrativeState,
  listCharacterEvolutions,
  listNarrativeMemories,
  upsertNarrativeMemory,
} from '../server/memoryExtractor';
import { exportUserWorkspaceJson, restoreUserWorkspaceJson } from '../server/backup';
import { buildGeminiConfig, resolveGeminiModelCandidates } from '../server/aiProviders';
import {
  inferEpistemicState,
  inferMemoryCategory,
  inferUnresolvedStatus,
  normalizeTextForMatch,
  selectContextualMemories,
  selectOptimalHistoryTurns,
} from '../src/utils/narrativeEngine';
import { buildStorySystemPrompt } from '../src/utils/promptBuilder';
import {
  Character,
  NarrativeMemoryItem,
  ScenePanelState,
  Story,
  UserProfile,
} from '../src/types/elly';

const BASE_PROFILE: UserProfile = {
  callName: 'Ana',
  defaultResponseSize: 'longa',
  defaultMode: 'Drama',
  preferredPerspective: 'primeira',
  narrativeStyle: 'Literária, profunda e fiel à psicologia dos personagens',
  generalPreferences: 'Prefiro subtexto rico, coerência emocional e zero superficialidade.',
  usagePurpose: 'Escrever narrativas densas e contínuas',
  chatTone: 'Intenso',
  chatFormality: 'Equilibrado',
  aiPersonality: 'Literária, profunda e fiel à psicologia dos personagens',
  theme: 'celestial-dark',
  userMsgSize: 'medio',
  aiMsgSize: 'medio',
  menuSize: 'medio',
  titleSize: 'medio',
  lineSpacing: 'normal',
  compactInterface: false,
  reduceMotion: false,
  defaultProvider: 'gemini',
  defaultModel: 'gemini-3.8-flash',
  useDefaultGeminiKey: true,
  ageVerified20: true,
  allowAdult20Content: true,
};

function makeCharacter(overrides: Partial<Character> & { id: string; name: string }): Character {
  const now = Date.now();
  return {
    id: overrides.id,
    name: overrides.name,
    age: overrides.age || '27',
    universe: overrides.universe || 'Seul Contemporânea',
    category: 'OC',
    favorite: false,
    nickname: overrides.nickname || '',
    characteristics: overrides.characteristics || '',
    personality: overrides.personality || '',
    physicalDescription: overrides.physicalDescription || '',
    behaviors: overrides.behaviors || '',
    history: overrides.history || '',
    abilities: overrides.abilities || '',
    limits: overrides.limits || '',
    relationships: overrides.relationships || '',
    secrets: overrides.secrets || '',
    speechStyle: overrides.speechStyle || '',
    likes: overrides.likes || '',
    dislikes: overrides.dislikes || '',
    additionalInfo: overrides.additionalInfo || '',
    relevantConditions: overrides.relevantConditions || '',
    vicesAndHabits: overrides.vicesAndHabits || '',
    objectivesAndMotivations: overrides.objectivesAndMotivations || '',
    workAndCareer: overrides.workAndCareer || '',
    wealthAndAssets: overrides.wealthAndAssets || '',
    customPrompt: overrides.customPrompt || '',
    exclusiveInstructions: overrides.exclusiveInstructions || '',
    referenceMeta: overrides.referenceMeta,
    controlMode: overrides.controlMode || 'ai',
    narrativeRole: overrides.narrativeRole || 'main',
    narratorPriority: overrides.narratorPriority,
    color: overrides.color || '#a855f7',
    tags: overrides.tags || [],
    attachments: overrides.attachments || [],
    archived: false,
    updatedAt: now,
  };
}

function makeFixtureStory(): {
  story: Story;
  scenePanel: ScenePanelState;
  jungkook: Character;
  taehyung: Character;
  ana: Character;
} {
  const now = Date.now();
  const jungkook = makeCharacter({
    id: 'char-jk',
    name: 'Jeon Jungkook',
    nickname: 'Jungkook',
    narrativeRole: 'main',
    narratorPriority: 1,
    personality: 'Controlador, orgulhoso, hipervigilante, leal de forma silenciosa e feroz',
    history: 'Cresceu assumindo responsabilidades familiares cedo demais após a falência do pai.',
    limits: 'Não tolera mentiras por omissão; se fecha em silêncio gelado quando ferido.',
    objectivesAndMotivations: 'Proteger Ana sem perder o controle emocional que construiu por anos.',
    speechStyle: 'Frases curtas, diretas, voz baixa e contida; raramente explica o que sente em voz alta.',
    behaviors: 'Trava a mandíbula, gira o anel prateado no polegar quando está tenso.',
    secrets: 'Comprou em segredo a dívida da galeria da família de Ana para protegê-la.',
    workAndCareer: 'Diretor executivo de uma holding de arquitetura em Seul.',
    wealthAndAssets: 'Patrimônio consolidado em imóveis e participação majoritária na empresa.',
    referenceMeta: {
      usesRealName: true,
      usageMode: 'fictional_inspired',
      createdAt: now,
      fictionalDraft: {
        name: 'Jeon Jungkook',
        nickname: 'Jungkook',
        fictionalAge: '27',
        pronouns: 'ele/dele',
        appearance: 'Olhar escuro atento, postura rígida',
        personality: 'Controlador e reservado',
        lifeStory: 'Construiu tudo sob pressão constante.',
        past: 'Foi traído por um sócio próximo aos 22 anos.',
        fictionalFamily: 'Irmão mais velho distante em Busan.',
        relationships: 'Vínculo intenso e ambivalente com Ana.',
        goals: 'Manter a estabilidade e proteger quem ama.',
        fears: 'Medo silencioso de baixar a guarda e ser abandonado por quem escolheu confiar.',
        secrets: 'Guarda a chave reserva do ateliê antigo.',
        abilities: 'Leitura fria de ambientes corporativos.',
        weaknesses: 'Orgulho que o impede de pedir ajuda.',
        likes: 'Café amargo, noites chuvosas.',
        dislikes: 'Meias-verdades e chantagens emocionais.',
        quirks: 'Alinha objetos na mesa antes de conversas difíceis.',
        speechStyle: 'Preciso e cortante.',
        behaviors: 'Observa antes de falar.',
        fictionalProfession: 'Empresário',
        storyUniverse: 'Seul Contemporânea',
        narrativeRole: 'Principal 01',
        relationToUser: 'Parceiro em reconstrução de confiança',
        psychologicalConditions: 'Hipervigilância afetiva.',
        romanceDramaConflictLevel: 'Alto',
        narrativeIntensity: '4',
        storyTags: 'Drama psicológico',
        interpretationRules: 'Nunca perdoar de forma leviana; mostrar conflito interno antes de ceder.',
        exclusiveInstructions: 'Sempre contrastar o autocontrole externo com a tempestade interna.',
      },
    },
  });

  const taehyung = makeCharacter({
    id: 'char-th',
    name: 'Kim Taehyung',
    nickname: 'Taehyung',
    narrativeRole: 'main',
    narratorPriority: 2,
    personality: 'Irônico, observador, teatral, charmoso e emocionalmente provocador',
    history: 'Artista plástico que sempre usou humor afiado como escudo contra expectativas familiares.',
    speechStyle: 'Fala melódica, metáforas irônicas, provocações sutis e pausas dramáticas.',
    behaviors: 'Inclina a cabeça com um sorriso de canto e gira a taça de vinho devagar.',
    objectivesAndMotivations: 'Arrancar a verdade das pessoas quebrando o silêncio educado.',
    color: '#38bdf8',
  });

  const ana = makeCharacter({
    id: 'char-ana',
    name: 'Ana',
    controlMode: 'user',
    narrativeRole: 'user',
    color: '#f472b6',
  });

  const scenePanel: ScenePanelState = {
    location: 'Sala de estar da cobertura em Gangnam',
    inStoryDate: '14 de novembro',
    inStoryTime: '23:10',
    climate: 'Tensão contida após uma ligação inesperada',
    currentSceneSummary: 'O celular sobre a mesa vibrou com uma chamada vinda de Seul enquanto o silêncio pesava entre eles.',
    previousScenes: ['Jantar silencioso no restaurante', 'Retorno para a cobertura sob chuva'],
    presentCharacters: ['Jeon Jungkook', 'Ana'],
    absentCharacters: ['Kim Taehyung'],
    characterStatuses: [
      { name: 'Jeon Jungkook', present: true, emotionalState: 'Tenso e em alerta silencioso' },
      { name: 'Ana', present: true, emotionalState: 'Cautelosa' },
      { name: 'Kim Taehyung', present: false, emotionalState: 'Em seu ateliê em Itaewon' },
    ],
    activeRelationships: ['Jeon Jungkook <-> Ana: reconstrução frágil de confiança'],
    pendingEvents: ['Decidir se vão conversar sobre a ligação ou fingir que nada aconteceu'],
    confirmedFields: {},
    sceneMode: 'evolving',
    isPinned: false,
    updatedAt: now,
  };

  const story: Story = {
    id: 'story-depth-audit',
    kind: 'story',
    title: 'Sombras em Seul',
    universe: 'Seul Contemporânea',
    folder: '',
    writingMode: 'Drama',
    canonSystem: '',
    startingPoint: '',
    permanentInstructions: '',
    essentialRules: '',
    perspective: 'primeira',
    narrativeStyle: 'Literário e psicológico',
    responseSize: 'longa',
    detailLevel: 'profundo',
    intensity: 4,
    creativeFreedom: 'intensa',
    isAdult20: true,
    contentWarnings: '',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    useDefaultKey: true,
    creativity: 0.75,
    narratorColor: '#a855f7',
    synopsis: 'Drama psicológico sobre promessas, segredos e reconstrução de confiança.',
    userCharacter: 'Ana',
    tags: [],
    characters: [jungkook, taehyung, ana],
    memories: [],
    messages: [
      {
        id: 'm1',
        role: 'assistant',
        content: '*O celular vibra na mesa de centro, exibindo um número restrito com DDD de Seul. Eu travo a mandíbula antes de virar o aparelho para baixo.*',
        createdAt: now - 120_000,
      },
      {
        id: 'm2',
        role: 'user',
        content: 'Eu olho para ele em silêncio.',
        createdAt: now - 60_000,
      },
    ],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    narrativeCustomization: {
      dialogueRatio: 'equilibrado',
      environmentDetail: 'imersivo',
      psychologicalDepth: 'profunda',
      narrativePace: 'lento',
      narratorParticipation: 'equilibrada',
      activeCharacterLimit: 0,
      emotionalIntensity: 4,
    },
    scenePanel,
    createdAt: now - 86_400_000 * 30,
    updatedAt: now,
  };

  return { story, scenePanel, jungkook, taehyung, ana };
}

/**
 * Legacy pre-upgrade baseline scoring formula (from FASE 1 audit) used purely for
 * deterministic Before vs. After comparative verification.
 */
function legacyBaselineSelectMemories(
  memories: NarrativeMemoryItem[],
  recentSingleUserMsg: string,
  presentCharacters: string[],
  limit = 10,
): NarrativeMemoryItem[] {
  const queryTokens = new Set(
    normalizeTextForMatch(recentSingleUserMsg)
      .split(' ')
      .filter((t) => t.length >= 3),
  );
  const presentSet = new Set(presentCharacters.map((c) => c.trim().toLowerCase()));
  const importanceWeight = { critica: 65, alta: 42, media: 20, baixa: 8 } as const;
  const nowRef = Math.max(Date.now(), ...memories.map((m) => m.updatedAt || 0));

  const score = (mem: NarrativeMemoryItem) => {
    let s = importanceWeight[mem.importance] || 20;
    if (mem.pinned) s += 140;
    if (mem.importance === 'critica') s += 90;
    if (mem.characterName && presentSet.has(mem.characterName.toLowerCase())) s += 32;
    if (mem.targetCharacterName && presentSet.has(mem.targetCharacterName.toLowerCase())) s += 18;
    const memTokens = new Set(
      normalizeTextForMatch(`${mem.content} ${mem.characterName || ''}`)
        .split(' ')
        .filter((t) => t.length >= 3),
    );
    let overlap = 0;
    for (const t of queryTokens) if (memTokens.has(t)) overlap += 1;
    s += Math.min(115, overlap * 36);
    const ageHours = Math.max(0, (nowRef - (mem.updatedAt || nowRef)) / 3_600_000);
    s += Math.exp(-ageHours / (24 * 14)) * 18;
    return s;
  };

  return [...memories]
    .sort((a, b) => score(b) - score(a) || b.updatedAt - a.updatedAt)
    .slice(0, limit);
}

test('Cenário 1: Motor de Profundidade Psicológica injeta 10 dimensões, fictionalDraft, show-dont-tell e foco no narrador ativo', () => {
  const { story, scenePanel } = makeFixtureStory();

  const prompt = buildStorySystemPrompt({
    story,
    profile: BASE_PROFILE,
    globalMemories: [],
    narrativeMemories: [],
    scenePanel,
    evolutions: [],
  });

  assert.match(prompt, /MOTOR DE ESCRITA VIVA & PROFUNDIDADE PSICOLÓGICA/);
  assert.match(prompt, /SÍNTESE DAS 10 DIMENSÕES DO PERSONAGEM/);
  assert.match(prompt, /MOSTRAR EM VEZ DE ROTULAR/);
  assert.match(prompt, /ANTI-CACETE/);
  assert.match(prompt, /IDENTIDADE VOCAL RADICALMENTE DISTINTA/);
  assert.match(prompt, /FOCO PSICOLÓGICO DO NARRADOR ATIVO \(Jeon Jungkook\)/);
  // Proves referenceMeta.fictionalDraft fields (previously dropped!) now enter the prompt
  assert.match(prompt, /Medo silencioso de baixar a guarda e ser abandonado/);
  assert.match(prompt, /Foi traído por um sócio próximo aos 22 anos/);
  assert.match(prompt, /Alinha objetos na mesa antes de conversas difíceis/);
  assert.match(prompt, /Nunca perdoar de forma leviana/);
  // Upgraded silent quality checklist
  assert.match(prompt, /barreira epistêmica estrita dos 6 estados/);
});

test('Cenário 2: Troca de narrador preserva identidades vocais e lentes psicológicas radicalmente distintas', () => {
  const { story, scenePanel } = makeFixtureStory();

  const promptJungkook = buildStorySystemPrompt({
    story,
    profile: BASE_PROFILE,
    globalMemories: [],
    narrativeMemories: [],
    scenePanel,
    evolutions: [],
  });

  const sceneTaehyung: ScenePanelState = {
    ...scenePanel,
    presentCharacters: ['Kim Taehyung', 'Ana'],
    absentCharacters: ['Jeon Jungkook'],
  };

  const promptTaehyung = buildStorySystemPrompt({
    story,
    profile: BASE_PROFILE,
    globalMemories: [],
    narrativeMemories: [],
    scenePanel: sceneTaehyung,
    evolutions: [],
  });

  assert.match(promptJungkook, /FOCO PSICOLÓGICO DO NARRADOR ATIVO \(Jeon Jungkook\)/);
  assert.match(promptJungkook, /Frases curtas, diretas, voz baixa e contida/);
  assert.match(promptTaehyung, /FOCO PSICOLÓGICO DO NARRADOR ATIVO \(Kim Taehyung\)/);
  assert.match(promptTaehyung, /Fala melódica, metáforas irônicas, provocações sutis/);
  assert.doesNotMatch(promptTaehyung, /FOCO PSICOLÓGICO DO NARRADOR ATIVO \(Jeon Jungkook\)/);
});

test('Cenário 3 (ANTES vs DEPOIS): Promessa antiga sobrevive a 25 ruídos temporários recentes mesmo com mensagem curta/indireta', () => {
  const { story, scenePanel } = makeFixtureStory();
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 3_600_000;

  const oldPromise: NarrativeMemoryItem = {
    id: 'mem-old-promise',
    storyId: story.id,
    dimension: 'geral',
    characterName: 'Jeon Jungkook',
    targetCharacterName: 'Ana',
    importance: 'media', // Even if initially stored as media without explicit category!
    status: 'confirmada',
    pinned: false,
    inStoryDate: '15 de outubro',
    content: 'Jungkook prometeu a Ana que nunca mais omitiria ligações vindas de Seul nem esconderia problemas da empresa.',
    createdAt: thirtyDaysAgo,
    updatedAt: thirtyDaysAgo,
  };

  // 25 recent temporary scene details involving the same characters (noise from intermediate turns)
  const tempNoise: NarrativeMemoryItem[] = Array.from({ length: 25 }, (_, i) => ({
    id: `mem-temp-${i + 1}`,
    storyId: story.id,
    dimension: 'geral',
    memoryCategory: 'temporaria_cena',
    characterName: 'Jeon Jungkook',
    targetCharacterName: 'Ana',
    importance: 'baixa',
    status: 'confirmada',
    pinned: false,
    content: `Cena intermediária ${i + 1}: sentou na cadeira perto da janela tomando café enquanto chovia.`,
    createdAt: now - (i + 1) * 60_000,
    updatedAt: now - (i + 1) * 60_000,
  }));

  const allMemories = [oldPromise, ...tempNoise];

  // Semantic inference works even on legacy records lacking explicit metadata
  assert.equal(inferMemoryCategory(oldPromise), 'promessa');
  assert.equal(inferUnresolvedStatus(oldPromise), true);

  // BEFORE (legacy baseline): single short message "Eu olho para ele em silêncio." + recency +18
  const legacyTop10 = legacyBaselineSelectMemories(
    allMemories,
    'Eu olho para ele em silêncio.',
    ['Jeon Jungkook', 'Ana'],
    10,
  );
  const promiseInLegacy = legacyTop10.some((m) => m.id === 'mem-old-promise');
  assert.equal(
    promiseInLegacy,
    false,
    'Baseline antigo deveria deixar ruído temporário recente (8+18=26) derrubar a promessa antiga (20+2=22)',
  );

  // AFTER (new engine): semantic weight + unresolved + multi-turn query + stem/cluster linking
  const newTop10 = selectContextualMemories(allMemories, {
    recentQueryText: 'O celular vibra com número restrito com DDD de Seul. Eu olho para ele em silêncio.',
    presentCharacters: ['Jeon Jungkook', 'Ana'],
    activeNarratorName: 'Jeon Jungkook',
    limit: 10,
    nowRef: now,
  });
  assert.equal(newTop10[0].id, 'mem-old-promise', 'Novo motor deve colocar a promessa antiga em 1º lugar');

  // Verify the final system prompt includes the promise BOTH in Open Loops AND in 4D Memory
  const prompt = buildStorySystemPrompt({
    story,
    profile: BASE_PROFILE,
    globalMemories: [],
    narrativeMemories: allMemories,
    scenePanel,
    evolutions: [],
  });
  assert.match(prompt, /=== FIOS NARRATIVOS EM ABERTO/);
  assert.match(prompt, /PROMESSA \/ COMPROMISSO/);
  assert.match(prompt, /nunca mais omitiria ligações vindas de Seul/);
});

test('Cenário 4 (ANTES vs DEPOIS): Evolução única 80 -> 10 -> 35 preserva arco causal completo (traição + reconciliação parcial) no prompt', () => {
  const db = new DatabaseSync(':memory:');
  initializeCoreTables(db);
  migrateSchema(db);

  const userId = 'user-1';
  const now = Date.now();
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, profile_json, created_at)
     VALUES (?, ?, 'Ana', 'hash', '{}', ?)`,
  ).run(userId, 'ana@test.com', now);

  const { story, scenePanel } = makeFixtureStory();

  // Record 3 sequential transitions on the SAME (characterName + dimension + targetCharacterName)
  addCharacterEvolution(db, userId, {
    storyId: story.id,
    characterName: 'Jeon Jungkook',
    targetCharacterName: 'Ana',
    dimension: 'confianca',
    newState: 'Confiança sólida e abertura emocional',
    triggerEvent: 'Ana apoiou Jungkook durante a crise na holding',
    triggerReason: 'Sentiu parceria genuína pela primeira vez',
    trustScore: 80,
    status: 'confirmada',
    inStoryDate: '01 de outubro',
    source: 'ai',
  });

  addCharacterEvolution(db, userId, {
    storyId: story.id,
    characterName: 'Jeon Jungkook',
    targetCharacterName: 'Ana',
    dimension: 'confianca',
    newState: 'Ruptura profunda e desconfiança defensiva',
    triggerEvent: 'Descobriu que Ana ocultou a carta do rival durante duas semanas',
    triggerReason: 'Reativou trauma antigo de traição por omissão',
    trustScore: 10,
    status: 'confirmada',
    inStoryDate: '20 de outubro',
    source: 'ai',
  });

  addCharacterEvolution(db, userId, {
    storyId: story.id,
    characterName: 'Jeon Jungkook',
    targetCharacterName: 'Ana',
    dimension: 'confianca',
    newState: 'Reconciliação parcial cautelosa',
    triggerEvent: 'Ana confessou o motivo do medo e pediu perdão cara a cara',
    triggerReason: 'Continua apaixonado, mas mantém barreiras ativas enquanto testa a sinceridade dela',
    trustScore: 35,
    status: 'confirmada',
    inStoryDate: '10 de novembro',
    source: 'ai',
  });

  const evolutions = listCharacterEvolutions(db, userId, story.id);
  // Single-record invariant: ZERO duplicates!
  assert.equal(evolutions.length, 1);
  assert.equal(evolutions[0].trustScore, 35);
  assert.equal(evolutions[0].history?.length, 3);

  const prompt = buildStorySystemPrompt({
    story,
    profile: BASE_PROFILE,
    globalMemories: [],
    narrativeMemories: [],
    scenePanel,
    evolutions,
  });

  // Must include current state, trajectory 80/100 → 10/100 → 35/100, AND the earlier betrayal event (previously dropped!)
  assert.match(prompt, /Confiança: 35\/100/);
  assert.match(prompt, /Trajetória: 80\/100 → 10\/100 → 35\/100/);
  assert.match(prompt, /ocultou a carta do rival durante duas semanas/);
  assert.match(prompt, /pediu perdão cara a cara/);
  assert.match(prompt, /Perdão ou reconciliação parcial NUNCA apaga a lembrança de traições/);

  db.close();
});

test('Cenário 5: Barreira Epistêmica dos 6 Estados + Não-Vazamento da Memória Global da Conta', () => {
  const { story, scenePanel } = makeFixtureStory();
  const now = Date.now();

  const epistemicMemories: NarrativeMemoryItem[] = [
    {
      id: 'ep-presenciou',
      storyId: story.id,
      dimension: 'conhecimento',
      characterName: 'Jeon Jungkook',
      witnesses: ['Jeon Jungkook', 'Ana'],
      knowledgePolarity: 'sabe',
      knowledgeState: 'presenciou',
      importance: 'alta',
      status: 'confirmada',
      pinned: false,
      content: 'Jungkook viu Ana rasgar o contrato na sala de reuniões.',
      createdAt: now - 5000,
      updatedAt: now - 5000,
    },
    {
      id: 'ep-ouviu',
      storyId: story.id,
      dimension: 'conhecimento',
      characterName: 'Jeon Jungkook',
      witnesses: ['Jeon Jungkook'],
      knowledgePolarity: 'sabe',
      knowledgeState: 'ouviu',
      importance: 'media',
      status: 'confirmada',
      pinned: false,
      content: 'Jungkook ouviu de sua secretária que o tio de Ana retornou a Seul.',
      createdAt: now - 4000,
      updatedAt: now - 4000,
    },
    {
      id: 'ep-descobriu',
      storyId: story.id,
      dimension: 'conhecimento',
      characterName: 'Jeon Jungkook',
      witnesses: ['Jeon Jungkook'],
      knowledgePolarity: 'sabe',
      knowledgeState: 'descobriu',
      importance: 'alta',
      status: 'confirmada',
      pinned: false,
      content: 'Jungkook descobriu nos extratos bancários quem financiou o concorrente.',
      createdAt: now - 3000,
      updatedAt: now - 3000,
    },
    {
      id: 'ep-suspeita',
      storyId: story.id,
      dimension: 'conhecimento',
      characterName: 'Jeon Jungkook',
      witnesses: ['Jeon Jungkook'],
      knowledgePolarity: 'sabe',
      knowledgeState: 'suspeita',
      unresolved: true,
      importance: 'alta',
      status: 'inferida',
      pinned: false,
      content: 'Jungkook suspeita que Taehyung tenha avisado Ana antes do jantar, mas não tem provas.',
      createdAt: now - 2000,
      updatedAt: now - 2000,
    },
    {
      id: 'ep-falsa',
      storyId: story.id,
      dimension: 'conhecimento',
      characterName: 'Jeon Jungkook',
      witnesses: ['Jeon Jungkook'],
      knowledgePolarity: 'sabe',
      knowledgeState: 'acredita_incorretamente',
      unresolved: true,
      importance: 'alta',
      status: 'confirmada',
      pinned: false,
      content: 'Jungkook acredita incorretamente que Ana aceitou o convite para viajar a Paris na sexta-feira.',
      createdAt: now - 1500,
      updatedAt: now - 1500,
    },
    {
      id: 'ep-desconhece',
      storyId: story.id,
      dimension: 'conhecimento',
      characterName: 'Ana',
      witnesses: ['Ana', 'Kim Taehyung'],
      excludedCharacters: ['Jeon Jungkook'],
      knowledgePolarity: 'segredo',
      knowledgeState: 'desconhece',
      unresolved: true,
      importance: 'critica',
      status: 'confirmada',
      pinned: true,
      content: 'Ana entregou o envelope secreto com as provas ao Taehyung hoje à tarde no ateliê.',
      createdAt: now - 1000,
      updatedAt: now - 1000,
    },
  ];

  // Verify epistemic inference helper on explicit values
  assert.equal(inferEpistemicState(epistemicMemories[3]), 'suspeita');
  assert.equal(inferEpistemicState(epistemicMemories[4]), 'acredita_incorretamente');

  const prompt = buildStorySystemPrompt({
    story,
    profile: BASE_PROFILE,
    globalMemories: [
      { content: 'A autora costuma escrever à noite no iPhone e gosta de café gelado.' },
    ],
    narrativeMemories: epistemicMemories,
    scenePanel,
    evolutions: [],
  });

  // Active narrator (Jungkook) receives separated epistemic blocks
  assert.match(prompt, /PRESENCIOU.*viu Ana rasgar o contrato/);
  assert.match(prompt, /OUVIU DE TERCEIROS.*secretária que o tio de Ana/);
  assert.match(prompt, /DESCOBRIU.*extratos bancários/);
  assert.match(prompt, /SUSPEITAS EM ABERTO DE JEON JUNGKOOK/);
  assert.match(prompt, /\[SUSPEITA DE JEON JUNGKOOK\].*Taehyung tenha avisado Ana/);
  assert.match(prompt, /CRENÇAS EQUIVOCADAS DE JEON JUNGKOOK/);
  assert.match(prompt, /\[ACREDITA INCORRETAMENTE\].*viajar a Paris/);
  assert.match(prompt, /BARREIRA ESTRITA — O QUE Jeon Jungkook NÃO SABE/);
  assert.match(prompt, /\[DESCONHECIDO POR JEON JUNGKOOK\].*envelope secreto com as provas/);

  // Ensure the forbidden secret NEVER leaked into Jungkook's confirmed knowledge block
  const confirmedSectionMatch = prompt.match(
    /Memórias, vivências e conhecimentos confirmados de Jeon Jungkook:([\s\S]*?)SUSPEITAS EM ABERTO/,
  );
  assert.ok(confirmedSectionMatch, 'Deve existir bloco de conhecimentos confirmados de Jeon Jungkook');
  assert.doesNotMatch(confirmedSectionMatch[1], /envelope secreto com as provas/);
  assert.doesNotMatch(confirmedSectionMatch[1], /viajar a Paris/);
  assert.doesNotMatch(confirmedSectionMatch[1], /Taehyung tenha avisado Ana/);

  // Global account memory isolation guard
  assert.match(prompt, /nenhum personagem dentro da história conhece automaticamente estas informações/);
});

test('Cenário 6: Proteção absoluta de memórias pinned/critica (80+ itens) + preservação de turning point no histórico', () => {
  const now = Date.now();
  const protectedItems: NarrativeMemoryItem[] = Array.from({ length: 12 }, (_, i) => ({
    id: `prot-${i}`,
    storyId: 's1',
    dimension: 'geral',
    importance: i % 2 === 0 ? 'critica' : 'media',
    pinned: i % 2 === 1,
    status: 'confirmada',
    content: `Marco protegido ${i}: evento permanente essencial da trama.`,
    createdAt: now - 90 * 24 * 3_600_000,
    updatedAt: now - 90 * 24 * 3_600_000,
  }));

  const regularItems: NarrativeMemoryItem[] = Array.from({ length: 70 }, (_, i) => ({
    id: `reg-${i}`,
    storyId: 's1',
    dimension: 'geral',
    importance: 'baixa',
    pinned: false,
    status: 'confirmada',
    content: `Detalhe rotineiro ${i}: caminhou pelo corredor.`,
    createdAt: now - i * 1000,
    updatedAt: now - i * 1000,
  }));

  const selected = selectContextualMemories([...protectedItems, ...regularItems], {
    limit: 10,
    nowRef: now,
  });

  for (const p of protectedItems) {
    assert.ok(
      selected.some((s) => s.id === p.id),
      `Memória protegida ${p.id} nunca pode ser descartada silenciosamente`,
    );
  }

  // Test turning-point preservation in selectOptimalHistoryTurns when compressing long history
  const longMessages = Array.from({ length: 28 }, (_, idx) => ({
    id: `msg-${idx}`,
    role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content:
      idx === 1
        ? '— Eu juro que nunca mais vou mentir para você sobre Seul, Ana. Essa é a minha promessa.'
        : `Turno intermediário ${idx}: ${'conversa cotidiana na sala de estar '.repeat(12)}`,
    createdAt: now - (28 - idx) * 60_000,
  }));

  const turns = selectOptimalHistoryTurns(longMessages, {
    maxChars: 9_000,
    minRecentTurns: 12,
    hasConsolidatedMemories: true,
  });

  assert.ok(
    turns.some((t) => t.content.includes('nunca mais vou mentir para você sobre Seul')),
    'Turno antigo com promessa marcante deve ser preservado como turning point na janela de histórico',
  );
});

test('Cenário 7: Qualidade acima da velocidade — thinking ativo em modo narrativo e flash-lite por último no fallback', () => {
  const candidates = resolveGeminiModelCandidates('gemini-3.8-flash');
  assert.equal(candidates[0], 'gemini-3.8-flash');
  assert.equal(
    candidates[candidates.length - 1],
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite deve ser o último fallback para não degradar qualidade narrativa',
  );

  const narrativeCfg = buildGeminiConfig({
    model: 'gemini-3.8-flash',
    systemInstruction: 'Narrativa profunda',
    threshold: HarmBlockThreshold.OFF,
    disableThinking: false,
  });
  assert.equal(
    narrativeCfg.thinkingConfig,
    undefined,
    'Modo narrativo NÃO deve forçar thinkingBudget: 0',
  );

  const fastCfg = buildGeminiConfig({
    model: 'gemini-3.8-flash',
    systemInstruction: 'Extração rápida',
    threshold: HarmBlockThreshold.OFF,
    disableThinking: true,
  });
  assert.deepEqual(fastCfg.thinkingConfig, { thinkingBudget: 0 });

  const gemini4Cfg = buildGeminiConfig({
    model: 'gemini-4-hydrogen',
    systemInstruction: 'Narrativa',
    threshold: HarmBlockThreshold.OFF,
    disableThinking: true,
  });
  assert.equal(gemini4Cfg.thinkingConfig, undefined, 'gemini-4-* nunca recebe thinkingBudget');
  assert.equal(gemini4Cfg.temperature, undefined, 'gemini-4-* nunca recebe temperature');
});

test('Cenário 8: Persistência real em SQLite, clonagem de branch e Backup/Restore dos novos campos sem perda', () => {
  const db = new DatabaseSync(':memory:');
  initializeCoreTables(db);
  migrateSchema(db);

  const now = Date.now();
  const userId = 'user-sqlite-roundtrip';
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, profile_json, created_at)
     VALUES (?, ?, 'Ana', 'hash', '{}', ?)`,
  ).run(userId, 'roundtrip@test.com', now);

  const { story } = makeFixtureStory();
  db.prepare(
    `INSERT INTO stories (id, user_id, kind, data_json, archived, version, updated_at)
     VALUES (?, ?, 'story', ?, 0, 1, ?)`,
  ).run(story.id, userId, JSON.stringify(story), now);

  const { item } = upsertNarrativeMemory(db, userId, {
    storyId: story.id,
    dimension: 'conhecimento',
    memoryCategory: 'segredo_conhecimento',
    characterName: 'Jeon Jungkook',
    targetCharacterName: 'Ana',
    witnesses: ['Jeon Jungkook'],
    excludedCharacters: ['Ana'],
    knowledgePolarity: 'segredo',
    knowledgeState: 'suspeita',
    unresolved: true,
    emotionalImpact: 5,
    importance: 'critica',
    pinned: true,
    content: 'Jungkook suspeita que o contrato foi vazado por alguém do conselho.',
  });

  // Reload from SQLite
  const loaded = listNarrativeMemories(db, userId, story.id);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].memoryCategory, 'segredo_conhecimento');
  assert.equal(loaded[0].knowledgeState, 'suspeita');
  assert.equal(loaded[0].unresolved, true);
  assert.equal(loaded[0].emotionalImpact, 5);

  // Clone branch preserves all 4 fields
  cloneStoryNarrativeState(db, userId, story.id, 'story-branch-2');
  const cloned = listNarrativeMemories(db, userId, 'story-branch-2');
  assert.equal(cloned.length, 1);
  assert.equal(cloned[0].memoryCategory, 'segredo_conhecimento');
  assert.equal(cloned[0].knowledgeState, 'suspeita');
  assert.equal(cloned[0].unresolved, true);
  assert.equal(cloned[0].emotionalImpact, 5);

  // Backup export + restore into clean DB preserves all 4 fields
  const bundle = exportUserWorkspaceJson(db, userId);
  const exportedMem = (bundle.narrativeMemories || []).find((m) => m.id === item.id);
  assert.ok(exportedMem);
  assert.equal(exportedMem.memoryCategory, 'segredo_conhecimento');
  assert.equal(exportedMem.knowledgeState, 'suspeita');
  assert.equal(exportedMem.unresolved, true);
  assert.equal(exportedMem.emotionalImpact, 5);

  const db2 = new DatabaseSync(':memory:');
  initializeCoreTables(db2);
  migrateSchema(db2);
  db2
    .prepare(
      `INSERT INTO users (id, email, name, password_hash, profile_json, created_at)
       VALUES (?, ?, 'Ana', 'hash', '{}', ?)`,
    )
    .run(userId, 'roundtrip@test.com', now);

  restoreUserWorkspaceJson(db2, userId, bundle, { conflictStrategy: 'merge_with_snapshot' });
  const restored = listNarrativeMemories(db2, userId, story.id);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].memoryCategory, 'segredo_conhecimento');
  assert.equal(restored[0].knowledgeState, 'suspeita');
  assert.equal(restored[0].unresolved, true);
  assert.equal(restored[0].emotionalImpact, 5);

  db.close();
  db2.close();
});
