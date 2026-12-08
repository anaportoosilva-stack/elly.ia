import test from 'node:test';
import assert from 'node:assert/strict';
import { Character, ScenePanelState, Story } from '../types/elly';
import { DEFAULT_USER_PROFILE } from '../data/presets';
import {
  buildDynamicNarratorPromptBlock,
  formatPriorityNumber,
  normalizeMainNarratorPriorities,
  reorderMainNarrators,
  resolveSceneNarrator,
  setCharacterNarrativeRole,
} from './narratorEngine';
import { buildStorySystemPrompt } from './promptBuilder';

function makeChar(overrides: Partial<Character> & { id: string; name: string }): Character {
  return {
    age: '26',
    universe: 'Original',
    category: 'OC',
    favorite: false,
    nickname: '',
    characteristics: '',
    personality: 'Intenso e observador',
    physicalDescription: '',
    behaviors: '',
    history: '',
    abilities: '',
    limits: '',
    relationships: '',
    secrets: '',
    speechStyle: '',
    likes: '',
    dislikes: '',
    additionalInfo: '',
    relevantConditions: '',
    vicesAndHabits: '',
    objectivesAndMotivations: '',
    customPrompt: '',
    exclusiveInstructions: '',
    color: '#A855F7',
    tags: [],
    attachments: [],
    controlMode: 'ai',
    updatedAt: 1000,
    ...overrides,
  };
}

function makeScene(overrides: Partial<ScenePanelState> = {}): ScenePanelState {
  return {
    location: 'Sala de reuniões',
    currentSceneSummary: 'Conversa tensa',
    previousScenes: [],
    presentCharacters: [],
    absentCharacters: [],
    characterStatuses: [],
    activeRelationships: [],
    pendingEvents: [],
    confirmedFields: { presentCharacters: 'confirmada', location: 'confirmada' },
    updatedAt: 2000,
    ...overrides,
  };
}

function makeStory(characters: Character[], scenePanel?: ScenePanelState): Story {
  return {
    id: 'story-test-narrator',
    kind: 'story',
    title: 'Teste de Narrador Dinâmico',
    universe: 'Contemporâneo',
    folder: 'Geral',
    synopsis: 'Teste',
    writingMode: 'Drama',
    canonSystem: 'Livre',
    startingPoint: 'Início',
    userCharacter: 'Helena',
    permanentInstructions: '',
    essentialRules: '',
    responseSize: 'media',
    perspective: 'primeira',
    narrativeStyle: 'Intimista',
    intensity: 2,
    creativeFreedom: 'madura',
    isAdult20: false,
    contentWarnings: '',
    provider: 'openrouter',
    model: 'test-model',
    useDefaultKey: false,
    creativity: 0.8,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: [],
    characters,
    memories: [
      { id: 'm1', category: 'relacao', content: 'Promessa antiga guardada.', createdAt: 100 },
    ],
    messages: [
      { id: 'msg-1', role: 'user', content: '*Olho pela janela em silêncio.*', createdAt: 100 },
    ],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    scenePanel,
    createdAt: 100,
    updatedAt: 200,
  };
}

const dummyProfile = {
  ...DEFAULT_USER_PROFILE,
  callName: 'Ana',
  preferredPerspective: 'primeira' as const,
};

test('1. Male main character present (01) narrates in 1st person', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const scene = makeScene({ presentCharacters: ['Helena', 'Rafael'], absentCharacters: [] });
  const story = makeStory([helena, rafael], scene);

  const decision = resolveSceneNarrator({ story, scenePanel: scene });
  assert.equal(decision.narratorName, 'Rafael');
  assert.equal(decision.narratorPriority, 1);
  assert.equal(decision.reason, 'main_priority');
});

test('2. Female main character present narrates in 1st person', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const clara = makeChar({ id: 'c1', name: 'Clara', narrativeRole: 'main', narratorPriority: 1 });
  const scene = makeScene({ presentCharacters: ['Helena', 'Clara'] });
  const story = makeStory([helena, clara], scene);

  const decision = resolveSceneNarrator({ story, scenePanel: scene });
  assert.equal(decision.narratorName, 'Clara');
  assert.equal(decision.narratorRole, 'main');
  assert.equal(decision.narratorPriority, 1);
});

test('3. Hierarchy Scenario A & B: 2+ main characters present -> 01 ALWAYS narrates without random switching', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const miguel = makeChar({ id: 'c2', name: 'Miguel', narrativeRole: 'main', narratorPriority: 2 });
  const henrique = makeChar({ id: 'c3', name: 'Henrique', narrativeRole: 'main', narratorPriority: 3 });

  // Scenario A: 01 + 02 + 03 all present -> 01 Rafael narrates even if user speaks to Miguel
  const sceneAll = makeScene({ presentCharacters: ['Helena', 'Rafael', 'Miguel', 'Henrique'] });
  const story = makeStory([helena, rafael, miguel, henrique], sceneAll);

  const dec1 = resolveSceneNarrator({
    story,
    scenePanel: sceneAll,
    recentUserMessage: '— Miguel, você trouxe os documentos?',
  });
  assert.equal(dec1.narratorName, 'Rafael');
  assert.equal(dec1.narratorPriority, 1);
  assert.equal(dec1.reason, 'main_priority');
});

test('4. Hierarchy Scenario B & C: 01 absent -> 02 narrates; 01 & 02 absent -> 03 narrates', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const miguel = makeChar({ id: 'c2', name: 'Miguel', narrativeRole: 'main', narratorPriority: 2 });
  const henrique = makeChar({ id: 'c3', name: 'Henrique', narrativeRole: 'main', narratorPriority: 3 });
  const story = makeStory([helena, rafael, miguel, henrique]);

  // 01 absent, 02 and 03 present -> 02 Miguel
  const sceneB = makeScene({
    presentCharacters: ['Helena', 'Miguel', 'Henrique'],
    absentCharacters: ['Rafael'],
  });
  const decB = resolveSceneNarrator({ story, scenePanel: sceneB });
  assert.equal(decB.narratorName, 'Miguel');
  assert.equal(decB.narratorPriority, 2);

  // 01 and 02 absent, 03 present -> 03 Henrique
  const sceneC = makeScene({
    presentCharacters: ['Helena', 'Henrique'],
    absentCharacters: ['Rafael', 'Miguel'],
  });
  const decC = resolveSceneNarrator({ story, scenePanel: sceneC });
  assert.equal(decC.narratorName, 'Henrique');
  assert.equal(decC.narratorPriority, 3);
});

test('5. Hierarchy Scenario D: All main characters absent + secondary character present -> direct interlocutor narrates in 1st person', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const miguel = makeChar({ id: 'c2', name: 'Miguel', narrativeRole: 'main', narratorPriority: 2 });
  const garcom = makeChar({ id: 's1', name: 'Mateus', narrativeRole: 'secondary', isSecondary: true });
  const sceneD = makeScene({
    location: 'Cafeteria do saguão',
    presentCharacters: ['Helena', 'Mateus'],
    absentCharacters: ['Rafael', 'Miguel'],
  });
  const story = makeStory([helena, rafael, miguel, garcom], sceneD);

  const dec = resolveSceneNarrator({
    story,
    scenePanel: sceneD,
    recentUserMessage: '— Mateus, pode me trazer um café forte?',
  });
  assert.equal(dec.narratorName, 'Mateus');
  assert.equal(dec.narratorRole, 'secondary');
  assert.equal(dec.reason, 'direct_interlocutor');
});

test('6. Change of interlocutor switches narrator cleanly when no main is present', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const sofia = makeChar({ id: 's1', name: 'Sofia', narrativeRole: 'secondary', isSecondary: true });
  const bruno = makeChar({ id: 's2', name: 'Bruno', narrativeRole: 'secondary', isSecondary: true });
  const scene = makeScene({
    location: 'Corredor do estúdio',
    presentCharacters: ['Helena', 'Sofia', 'Bruno'],
    absentCharacters: ['Rafael'],
  });
  const story = makeStory([helena, rafael, sofia, bruno], scene);

  const turn1 = resolveSceneNarrator({
    story,
    scenePanel: scene,
    recentUserMessage: '— Sofia, você viu para onde eles foram?',
  });
  assert.equal(turn1.narratorName, 'Sofia');

  const turn2 = resolveSceneNarrator({
    story,
    scenePanel: scene,
    recentUserMessage: '*Me viro para Bruno* — Bruno, preciso da chave da sala.',
    previousNarratorName: turn1.narratorName || undefined,
  });
  assert.equal(turn2.narratorName, 'Bruno');
});

test('7 & 8. Change of environment/location & scene change re-evaluates presence without mixing knowledge/thoughts', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const clara = makeChar({ id: 'c2', name: 'Clara', narrativeRole: 'main', narratorPriority: 2 });
  const story = makeStory([helena, rafael, clara]);

  const newScene = makeScene({
    location: 'Apartamento de Clara',
    presentCharacters: ['Helena', 'Clara'],
    absentCharacters: ['Rafael'],
    lockNarratorForScene: true,
    activeNarratorName: 'Rafael',
  });

  // Even though Rafael was locked in the PREVIOUS location, moving to a new location unlocks and re-evaluates!
  const dec = resolveSceneNarrator({
    story,
    scenePanel: newScene,
    previousNarratorName: 'Rafael',
    previousLocation: 'Escritório central',
  });

  assert.equal(dec.sceneChanged, true);
  assert.equal(dec.narratorName, 'Clara');
  assert.equal(dec.reason, 'main_priority');

  const block = buildDynamicNarratorPromptBlock(dec, story).join('\n');
  assert.match(block, /TRANSIÇÃO DE CENA DETECTADA/);
  assert.match(block, /sem misturar pensamentos, sentimentos ou informações/);
});

test('9 & 10. Manual narrator override + scene lock overrides automatic hierarchy, and returning to auto resumes 01/02/03', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const miguel = makeChar({ id: 'c2', name: 'Miguel', narrativeRole: 'main', narratorPriority: 2 });
  const story = makeStory([helena, rafael, miguel]);

  // Manual override selecting Miguel (02) even while Rafael (01) is present
  const manualScene = makeScene({
    presentCharacters: ['Helena', 'Rafael', 'Miguel'],
    narratorMode: 'manual',
    manualNarratorName: 'Miguel',
    lockNarratorForScene: true,
  });
  const decManual = resolveSceneNarrator({ story, scenePanel: manualScene });
  assert.equal(decManual.narratorName, 'Miguel');
  assert.equal(decManual.reason, 'manual_override');
  assert.equal(decManual.mode, 'manual');

  // Return to automatic -> immediately resumes 01 Rafael
  const autoScene: ScenePanelState = {
    ...manualScene,
    narratorMode: 'auto',
    manualNarratorName: undefined,
    lockNarratorForScene: false,
  };
  const decAuto = resolveSceneNarrator({ story, scenePanel: autoScene });
  assert.equal(decAuto.narratorName, 'Rafael');
  assert.equal(decAuto.reason, 'main_priority');
  assert.equal(decAuto.mode, 'auto');
});

test('User character is NEVER selected as AI narrator even if mistakenly requested manually', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const scene = makeScene({
    presentCharacters: ['Helena', 'Rafael'],
    narratorMode: 'manual',
    manualNarratorName: 'Helena',
  });
  const story = makeStory([helena, rafael], scene);

  const dec = resolveSceneNarrator({ story, scenePanel: scene });
  assert.equal(dec.narratorName, 'Rafael');
  assert.notEqual(dec.narratorName, 'Helena');
});

test('Reordering & promoting Main Narrators preserves all characters, tags, and instructions cleanly', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1, exclusiveInstructions: 'Sempre reservado' });
  const miguel = makeChar({ id: 'c2', name: 'Miguel', narrativeRole: 'main', narratorPriority: 2, exclusiveInstructions: 'Sempre irônico' });
  const henrique = makeChar({ id: 'c3', name: 'Henrique', narrativeRole: 'main', narratorPriority: 3 });

  const normalized = normalizeMainNarratorPriorities([helena, rafael, miguel, henrique], 'Helena');
  assert.equal(formatPriorityNumber(normalized.find((c) => c.id === 'c1')!.narratorPriority!), '01');

  // Promote Henrique (03) to 01
  const promoted = reorderMainNarrators(normalized, { promoteToFirstId: 'c3', userCharacterName: 'Helena' });
  assert.equal(promoted.find((c) => c.id === 'c3')!.narratorPriority, 1);
  assert.equal(promoted.find((c) => c.id === 'c1')!.narratorPriority, 2);
  assert.equal(promoted.find((c) => c.id === 'c2')!.narratorPriority, 3);
  assert.equal(promoted.find((c) => c.id === 'c1')!.exclusiveInstructions, 'Sempre reservado');

  // Move Rafael back to secondary and verify sequential priorities (01 Henrique, 02 Miguel)
  const demoted = setCharacterNarrativeRole(promoted, 'c1', 'secondary', 'Helena');
  assert.equal(demoted.find((c) => c.id === 'c1')!.narrativeRole, 'secondary');
  assert.equal(demoted.find((c) => c.id === 'c1')!.narratorPriority, undefined);
  assert.equal(demoted.find((c) => c.id === 'c3')!.narratorPriority, 1);
  assert.equal(demoted.find((c) => c.id === 'c2')!.narratorPriority, 2);
});

test('Prompt builder resolves narrator BEFORE prompt assembly and enforces 1st-person rules & formatting', () => {
  const helena = makeChar({ id: 'u1', name: 'Helena', narrativeRole: 'user', controlMode: 'user' });
  const rafael = makeChar({ id: 'c1', name: 'Rafael', narrativeRole: 'main', narratorPriority: 1 });
  const miguel = makeChar({ id: 'c2', name: 'Miguel', narrativeRole: 'main', narratorPriority: 2 });
  const scene = makeScene({
    presentCharacters: ['Helena', 'Miguel'],
    absentCharacters: ['Rafael'],
  });
  const story = makeStory([helena, rafael, miguel], scene);

  const prompt = buildStorySystemPrompt({
    story,
    profile: dummyProfile,
    globalMemories: [],
    scenePanel: scene,
  });

  assert.match(prompt, /NARRADOR ATIVO DEFINIDO ANTES DA GERAÇÃO: Miguel \(Principal 02\)/);
  assert.match(prompt, /\[THOUGHT\]Texto do pensamento\[\/THOUGHT\]/);
  assert.match(prompt, /\[ACTION\]ação física em terceira pessoa\[\/ACTION\]/);
  assert.match(prompt, /NUNCA use travessão/i);
  assert.match(prompt, /PROIBIDO controlar, escrever falas, ações, decisões ou pensamentos da personagem da usuária \(Helena\)/);
  assert.match(prompt, /\[PERSONAGEM PRINCIPAL · PRIORIDADE DE NARRAÇÃO 01\]/);
  assert.match(prompt, /\[PERSONAGEM PRINCIPAL · PRIORIDADE DE NARRAÇÃO 02\]/);
});
