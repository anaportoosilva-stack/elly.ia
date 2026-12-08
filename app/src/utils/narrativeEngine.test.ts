import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNarrativeEnginePromptBlocks,
  createDefaultScenePanel,
  detectMemoryContradictions,
  estimateMessageContextChars,
  selectContextualMemories,
  selectOptimalHistoryTurns,
} from './narrativeEngine';
import { Message, NarrativeMemoryItem, Story } from '../types/elly';

function makeBaseStory(): Story {
  return {
    id: 'st-eng-1',
    kind: 'story',
    title: 'Bastidores em Seul',
    universe: 'Original',
    folder: '',
    synopsis: 'Reunião tensa no hotel.',
    writingMode: 'Drama',
    canonSystem: 'Original',
    startingPoint: 'Auditório do hotel',
    userCharacter: 'IU',
    permanentInstructions: '',
    essentialRules: '',
    responseSize: 'media',
    perspective: 'primeira',
    narrativeStyle: 'Cinematográfico',
    intensity: 3,
    creativeFreedom: 'madura',
    isAdult20: false,
    contentWarnings: '',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    useDefaultKey: false,
    creativity: 0.8,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: [],
    characters: [
      {
        id: 'c1',
        name: 'Jungkook',
        age: '27',
        universe: 'Original',
        category: 'OC',
        favorite: false,
        nickname: '',
        characteristics: '',
        personality: 'Intenso',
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
        color: '#C084FC',
        tags: [],
        attachments: [],
        controlMode: 'ai',
        updatedAt: 1000,
      },
      {
        id: 'c2',
        name: 'Gabriella',
        age: '26',
        universe: 'Original',
        category: 'OC',
        favorite: false,
        nickname: '',
        characteristics: '',
        personality: 'Protetora',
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
        color: '#F472B6',
        tags: [],
        attachments: [],
        controlMode: 'ai',
        updatedAt: 1000,
      },
    ],
    memories: [],
    messages: [],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    createdAt: 1000,
    updatedAt: 1000,
  };
}

test('selectOptimalHistoryTurns keeps pinned anchors plus recent turns under budget', () => {
  const messages: Message[] = Array.from({ length: 24 }, (_, idx) => ({
    id: `m-${idx}`,
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `Turno ${idx} ` + 'x'.repeat(180),
    pinned: idx === 1,
    createdAt: idx * 1000,
  }));

  const selected = selectOptimalHistoryTurns(messages, {
    maxChars: 2400,
    minRecentTurns: 8,
  });

  assert.equal(selected.some((t) => t.content.includes('Turno 1 ')), true);
  assert.equal(selected.some((t) => t.content.includes('Turno 23 ')), true);
  assert.equal(selected.some((t) => t.content.includes('Continuidade de histórico')), true);
});

test('buildNarrativeEnginePromptBlocks outputs scene presence, absent barriers, and 4D knowledge rules', () => {
  const story = makeBaseStory();
  const scene = createDefaultScenePanel(story);
  scene.presentCharacters = ['Jungkook'];
  scene.absentCharacters = ['Gabriella'];

  const memories: NarrativeMemoryItem[] = [
    {
      id: 'nm-1',
      storyId: story.id,
      dimension: 'conhecimento',
      characterName: 'Jungkook',
      importance: 'alta',
      status: 'confirmada',
      pinned: true,
      content: 'Ainda não sabe que IU chegou ao hotel hoje.',
      createdAt: 1000,
      updatedAt: 1000,
    },
  ];

  const blocks = buildNarrativeEnginePromptBlocks({
    story,
    scenePanel: scene,
    narrativeMemories: memories,
  }).join('\n');

  assert.match(blocks, /Personagens PRESENTES na cena: Jungkook/);
  assert.match(blocks, /Personagens AUSENTES desta cena \(Gabriella\)/);
  assert.match(blocks, /BARREIRA DE CONHECIMENTO/);
  assert.match(blocks, /Ainda não sabe que IU chegou ao hotel hoje/);
});

test('detectMemoryContradictions flags opposing statements about same character', () => {
  const existing: NarrativeMemoryItem[] = [
    {
      id: 'm-1',
      storyId: 's1',
      dimension: 'conhecimento',
      characterName: 'Jungkook',
      importance: 'media',
      status: 'confirmada',
      pinned: false,
      content: 'Jungkook desconhece o contrato secreto da gravadora.',
      createdAt: 1000,
      updatedAt: 1000,
    },
  ];

  const conflicts = detectMemoryContradictions(
    existing,
    'Jungkook sempre sabe sobre o contrato secreto da gravadora.',
    'Jungkook',
  );
  assert.equal(conflicts.length, 1);
});


test('selectContextualMemories bounds protected memory context without mutating persisted records', () => {
  const memories: NarrativeMemoryItem[] = Array.from({ length: 6 }, (_, idx) => ({
    id: `protected-${idx}`,
    storyId: 's1',
    dimension: idx % 2 ? 'emocional' : 'geral',
    importance: 'critica',
    status: 'confirmada',
    pinned: true,
    content: `Fato crítico ${idx}: ` + 'detalhe '.repeat(120),
    createdAt: idx,
    updatedAt: idx,
  }));
  const selected = selectContextualMemories(memories, {
    limit: 20,
    maxChars: 1800,
    maxMemoryChars: 420,
  });
  assert.ok(selected.length > 0);
  assert.ok(selected.reduce((sum, memory) => sum + memory.content.length, 0) <= 1800);
  assert.ok(selected.some((memory) => memory.content.includes('[memória compactada para o contexto]')));
  assert.equal(memories[0].content.includes('[memória compactada'), false);
});


test('selectOptimalHistoryTurns counts attachment payloads and keeps the returned turn bounded', () => {
  const message: Message = {
    id: 'with-image',
    role: 'user',
    content: 'Considere este arquivo.',
    attachments: [{
      id: 'att-1',
      name: 'referencia.png',
      mimeType: 'image/png',
      size: 8_000_000,
      dataUrl: 'data:image/png;base64,' + 'a'.repeat(10_000),
    }],
    createdAt: 1,
  };
  const selected = selectOptimalHistoryTurns([message], { maxChars: 2_000, minRecentTurns: 1 });
  assert.equal(selected.length, 1);
  assert.ok(estimateMessageContextChars(selected[0]) <= 2_000);
  assert.equal(selected[0].attachments, undefined);
});
