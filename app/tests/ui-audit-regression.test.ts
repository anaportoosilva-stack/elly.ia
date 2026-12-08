import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_USER_PROFILE } from '../src/data/presets';
import { Character, Story } from '../src/types/elly';
import {
  buildCompleteDossier,
  compileDeveloperToCharacter,
  createEmptyFictionalInput,
} from '../src/utils/characterDeveloper';
import { DEFAULT_NARRATIVE_CUSTOMIZATION } from '../src/utils/narrativeEngine';
import {
  buildDynamicNarratorPromptBlock,
  normalizeMainNarratorPriorities,
  resolveSceneNarrator,
} from '../src/utils/narratorEngine';
import {
  buildStorySystemPrompt,
  reorderTags,
  upsertBehaviorTag,
} from '../src/utils/promptBuilder';

function makeFullCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 'char-audit-1',
    name: 'Dante Valen',
    age: '29',
    universe: 'Noir Contemporâneo',
    category: 'OC',
    favorite: true,
    nickname: 'Dan',
    characteristics: 'Estrategista silencioso com presença magnética.',
    personality: 'Controlado por fora, possessivo e leal até o limite por dentro.',
    physicalDescription: '1,85m, cabelos escuros, cicatriz discreta no queixo.',
    behaviors: 'Gira o anel prateado quando esconde irritação.',
    history: 'Perdeu o irmão mais novo em um acordo mal resolvido há cinco anos.',
    abilities: 'Leitura de microexpressões e negociação sob pressão.',
    limits: 'Nunca usa violência contra quem ama; entra em bloqueio se traído por confiança.',
    relationships: 'Protege Ana em segredo; rivaliza com Marcos.',
    secrets: 'Sabe quem vazou os documentos confidenciais da família.',
    speechStyle: 'Frases curtas, tom grave, pausas deliberadas.',
    likes: 'Café preto forte, chuva de madrugada, vinil antigo.',
    dislikes: 'Mentiras óbvias e ambientes barulhentos.',
    additionalInfo: 'Divide-se entre proteger a herança e abandonar tudo por paz.',
    relevantConditions: 'Insônia crônica em noites de crise.',
    vicesAndHabits: 'Fuma apenas quando perde o controle emocional.',
    objectivesAndMotivations: 'Encerrar a dívida da família sem perder Ana.',
    workAndCareer: 'Diretor-executivo da Valen Holdings.',
    wealthAndAssets: 'Cobertura em Seul, patrimônio avaliado em milhões e três galerias.',
    customPrompt: 'Mantenha tensão psicológica contida antes de ceder.',
    exclusiveInstructions: 'Nunca explique seus sentimentos facilmente; mostre primeiro pelo subtexto.',
    color: '#A855F7',
    tags: [
      {
        id: 't1',
        name: 'Ciúme contido',
        instruction: 'Fecha a postura, abaixa o tom de voz e observa cada gesto em silêncio.',
        active: true,
        order: 0,
      },
      {
        id: 't2',
        name: 'Tag pausada teste',
        instruction: 'NÃO DEVE APARECER NO PROMPT ENQUANTO PAUSADA.',
        active: false,
        order: 1,
      },
    ],
    attachments: [],
    controlMode: 'ai',
    narrativeRole: 'main',
    narratorPriority: 1,
    updatedAt: Date.now(),
    ...overrides,
  };
}

function makeFullStory(overrides: Partial<Story> = {}): Story {
  const dante = makeFullCharacter();
  const ana = makeFullCharacter({
    id: 'char-user-ana',
    name: 'Ana',
    controlMode: 'user',
    narrativeRole: 'user',
    narratorPriority: undefined,
    tags: [],
  });

  return {
    id: 'story-audit-1',
    kind: 'rpg',
    title: 'Sombras sobre a Cobertura',
    universe: 'Noir Contemporâneo',
    folder: 'Sagas Principais',
    synopsis: 'Dois rivais presos sob o mesmo teto durante uma investigação.',
    writingMode: 'Romance',
    canonSystem: 'Universo original do zero',
    startingPoint: 'Capítulo 1 — noite do leilão beneficente.',
    generalStoryConnections: 'Dante e Ana compartilham um contrato secreto.',
    userCharacter: 'Ana',
    permanentInstructions: 'Ritmo lento com alta carga emocional.',
    essentialRules: 'Nunca controlar ou escrever pensamentos de Ana.',
    responseSize: 'longa',
    perspective: 'terceira',
    narrativeStyle: 'Cinematográfico e sensorial',
    intensity: 3,
    creativeFreedom: 'madura',
    isAdult20: true,
    contentWarnings: 'Foco em tensão psicológica adulta; sem quebra de realismo.',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    useDefaultKey: false,
    creativity: 0.85,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: [
      {
        id: 'st1',
        name: 'Slow Burn',
        instruction: 'Construir aproximação em camadas com olhares e subtexto.',
        active: true,
        order: 0,
      },
    ],
    characters: normalizeMainNarratorPriorities([dante, ana], 'Ana'),
    memories: [],
    chatGoldenRules: [
      {
        id: 'cgr1',
        scope: 'chat',
        text: 'Respeitar estritamente a passagem de tempo entre cenas.',
        classification: 'prioritaria',
        active: true,
        order: 0,
        createdAt: 1000,
        updatedAt: 1000,
      },
    ],
    storyGoldenRules: [
      {
        id: 'sgr1',
        scope: 'story',
        text: 'O pacto da família só pode ser quebrado com prova documental.',
        classification: 'obrigatoria',
        active: true,
        order: 0,
        createdAt: 1000,
        updatedAt: 1000,
      },
    ],
    messages: [],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    narrativeCustomization: { ...DEFAULT_NARRATIVE_CUSTOMIZATION },
    scenePanel: {
      location: 'Cobertura em Seul',
      inStoryDate: 'Sexta-feira de outono',
      climate: 'Chuva fina',
      currentSceneSummary: 'Dante confronta Ana sobre a pasta desaparecida.',
      previousScenes: [],
      presentCharacters: ['Ana', 'Dante Valen'],
      absentCharacters: [],
      characterStatuses: [],
      activeRelationships: ['Tensão não resolvida entre Dante e Ana'],
      pendingEvents: ['Ligação inesperada do advogado'],
      confirmedFields: { location: 'confirmada' },
      sceneMode: 'starting_point',
      appliedAtMessageCount: 0,
      isPinned: false,
      updatedAt: Date.now(),
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

test('Audit C1 & C2: TagManager has no nested <form> and main.tsx wraps App in ErrorBoundary', () => {
  const tagManagerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TagManager.tsx'),
    'utf-8',
  );
  assert.doesNotMatch(tagManagerSrc, /<form\b/i, 'TagManager must never render a nested <form>');
  assert.match(tagManagerSrc, /stopPropagation\(\)/, 'TagManager actions must stop event propagation');

  const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.tsx'), 'utf-8');
  assert.match(mainSrc, /<ErrorBoundary>/, 'main.tsx must wrap App inside ErrorBoundary');
});

test('Audit C3: Third-person perspective removes first-person contradiction while first-person keeps 1st-person rules', () => {
  const storyThird = makeFullStory({ perspective: 'terceira' });
  const decThird = resolveSceneNarrator({
    story: storyThird,
    scenePanel: storyThird.scenePanel,
  });
  const blockThird = buildDynamicNarratorPromptBlock(decThird, storyThird).join('\n');
  assert.match(blockThird, /PERSPECTIVA EM 3ª PESSOA LIMITADA/i);
  assert.doesNotMatch(blockThird, /OBRIGATÓRIO: Narre TODO este turno em PRIMEIRA PESSOA/i);

  const promptThird = buildStorySystemPrompt({
    story: storyThird,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });
  assert.match(promptThird, /Terceira pessoa cinematográfica/i);
  assert.match(promptThird, /PERSPECTIVA EM 3ª PESSOA LIMITADA/i);

  const storyFirst = makeFullStory({ perspective: 'primeira' });
  const decFirst = resolveSceneNarrator({
    story: storyFirst,
    scenePanel: storyFirst.scenePanel,
  });
  const blockFirst = buildDynamicNarratorPromptBlock(decFirst, storyFirst).join('\n');
  assert.match(blockFirst, /OBRIGATÓRIO: Narre TODO este turno em PRIMEIRA PESSOA/i);
});

test('Audit C4: compileDeveloperToCharacter preserves existing tags, attachments, narrator role/priority, and imports storyTags', () => {
  const fictional = {
    ...createEmptyFictionalInput(undefined, false),
    name: 'Kael Mercer',
    personality: 'Calculista e protetor',
    storyTags: 'Ciúme contido, Dark Romance, A definir, Tensão lenta',
  };
  const dossier = buildCompleteDossier({
    usesRealName: false,
    usageMode: 'original_reference',
    fictional,
  });

  const compiled = compileDeveloperToCharacter({
    existingId: 'char-existing-99',
    usesRealName: false,
    usageMode: 'original_reference',
    fictional,
    dossier,
    existingTags: [
      {
        id: 't-keep',
        name: 'Ciúme contido',
        instruction: 'Instrução personalizada existente que não pode ser apagada.',
        active: true,
        order: 0,
      },
    ],
    existingAttachments: [
      {
        id: 'att-1',
        name: 'referencia.txt',
        mimeType: 'text/plain',
        size: 120,
        textContent: 'Notas secretas',
      },
    ],
    existingNarrativeRole: 'main',
    existingNarratorPriority: 2,
  });

  assert.equal(compiled.id, 'char-existing-99');
  assert.equal(compiled.attachments.length, 1);
  assert.equal(compiled.attachments[0].name, 'referencia.txt');
  assert.equal(compiled.narrativeRole, 'main');
  assert.equal(compiled.narratorPriority, 2);

  // Existing tag preserved without duplicate + new storyTags imported (excluding "A definir")
  const tagNames = compiled.tags.map((t) => t.name);
  assert.deepEqual(tagNames, ['Ciúme contido', 'Dark Romance', 'Tensão lenta']);
  assert.equal(
    compiled.tags[0].instruction,
    'Instrução personalizada existente que não pode ser apagada.',
  );
});

test('Audit I1, I2 & I3: Full story & character fields (limits, additionalInfo, workAndCareer, wealthAndAssets, contentWarnings, tags) reach final prompt', () => {
  const story = makeFullStory();
  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });

  // Character fields including newly exposed limits & additionalInfo
  assert.match(prompt, /Dante Valen/);
  assert.match(prompt, /Diretor-executivo da Valen Holdings/);
  assert.match(prompt, /Cobertura em Seul, patrimônio avaliado em milhões/);
  assert.match(prompt, /Nunca usa violência contra quem ama/);
  assert.match(prompt, /Divide-se entre proteger a herança e abandonar tudo por paz/);
  assert.match(prompt, /Ciúme contido/);
  assert.doesNotMatch(prompt, /NÃO DEVE APARECER NO PROMPT ENQUANTO PAUSADA/);

  // Story fields including newly wired contentWarnings, canon, synopsis, startingPoint, golden rules, scenePanel
  assert.match(prompt, /Sombras sobre a Cobertura/);
  assert.match(prompt, /Universo original do zero/);
  assert.match(prompt, /Capítulo 1 — noite do leilão beneficente/);
  assert.match(prompt, /Foco em tensão psicológica adulta; sem quebra de realismo/);
  assert.match(prompt, /O pacto da família só pode ser quebrado com prova documental/);
  assert.match(prompt, /Respeitar estritamente a passagem de tempo entre cenas/);
  assert.match(prompt, /Slow Burn/);
  assert.match(prompt, /Dante confronta Ana sobre a pasta desaparecida/);
});

test('TagManager pure helpers: upsertBehaviorTag & reorderTags preserve order and integrity with multiple tags', () => {
  const initial = [
    { id: '1', name: 'Tag A', instruction: 'A', active: true, order: 0 },
    { id: '2', name: 'Tag B', instruction: 'B', active: true, order: 1 },
  ];
  const withThird = upsertBehaviorTag(initial, {
    id: '3',
    name: 'Tag C',
    instruction: 'C',
    active: true,
    order: 2,
  });
  assert.equal(withThird.length, 3);
  const reordered = reorderTags(withThird, 2, 'up');
  assert.deepEqual(
    reordered.map((t) => [t.name, t.order]),
    [
      ['Tag A', 0],
      ['Tag C', 1],
      ['Tag B', 2],
    ],
  );
});
