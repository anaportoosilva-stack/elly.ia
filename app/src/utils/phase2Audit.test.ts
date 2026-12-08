import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_USER_PROFILE } from '../data/presets';
import {
  buildStorySystemPrompt,
  parseNarrativeSegments,
  parseSpeakerLines,
} from './promptBuilder';
import {
  createDefaultScenePanel,
  detectMemoryContradictions,
  selectContextualMemories,
} from './narrativeEngine';
import {
  ensureValidSimplifiedConfig,
  extractJsonObjectFromAiText,
} from './simplifiedStory';
import type { Character, NarrativeMemoryItem, Story } from '../types/elly';

function makeChar(overrides: Partial<Character> & { id: string; name: string }): Character {
  return {
    age: '25',
    universe: 'Noir Contemporâneo',
    category: 'OC',
    favorite: false,
    nickname: '',
    characteristics: '',
    personality: 'Observadora',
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

test('ensureValidSimplifiedConfig prevents crash when config or personagens is undefined/malformed', () => {
  const fromUndefined = ensureValidSimplifiedConfig(undefined);
  assert.ok(Array.isArray(fromUndefined.personagens));
  assert.equal(fromUndefined.personagens.length, 0);
  assert.ok(fromUndefined.historiaGeral);
  assert.ok(fromUndefined.momentoAtual);
  assert.ok(fromUndefined.memoriaInicial);

  const fromPartial = ensureValidSimplifiedConfig({
    historiaGeral: { titulo: 'Crônica Parcial' } as never,
    personagens: undefined as never,
    tagsGerais: null as never,
  });
  assert.equal(fromPartial.historiaGeral.titulo, 'Crônica Parcial');
  assert.ok(Array.isArray(fromPartial.personagens));
  assert.ok(Array.isArray(fromPartial.tagsGerais));
  assert.ok(Array.isArray(fromPartial.informacoesConfirmacao));
});

test('extractJsonObjectFromAiText tolerates fenced JSON and trailing commas', () => {
  const raw =
    '```json\n{"historiaGeral": {"titulo": "Noite em Paris",}, "personagens": [{"nome": "Clara",},],}\n```';
  const parsed = extractJsonObjectFromAiText(raw) as Record<string, unknown>;
  assert.ok(parsed);
  assert.equal((parsed.historiaGeral as Record<string, unknown>).titulo, 'Noite em Paris');
  assert.equal((parsed.personagens as Array<Record<string, unknown>>)[0].nome, 'Clara');
});

test('selectContextualMemories surfaces an old critical secret among 120+ memories when relevant', () => {
  const memories: NarrativeMemoryItem[] = [];
  const baseTs = 1_700_000_000_000;

  memories.push({
    id: 'mem-old-secret',
    storyId: 's-1',
    dimension: 'conhecimento',
    content: 'Helena escondeu a chave dourada do cofre atrás do retrato antigo da biblioteca.',
    characterName: 'Helena',
    importance: 'critica',
    status: 'confirmada',
    pinned: false,
    tags: ['chave', 'cofre', 'biblioteca'],
    createdAt: baseTs,
    updatedAt: baseTs,
  });

  memories.push({
    id: 'mem-pinned',
    storyId: 's-1',
    dimension: 'geral',
    content: 'Pacto de sangue feito no telhado durante a tempestade.',
    importance: 'alta',
    status: 'confirmada',
    pinned: true,
    tags: ['pacto'],
    createdAt: baseTs + 1,
    updatedAt: baseTs + 1,
  });

  for (let i = 0; i < 120; i++) {
    memories.push({
      id: `mem-noise-${i}`,
      storyId: 's-1',
      dimension: 'geral',
      content: `Detalhes cotidianos da refeição número ${i} no refeitório com conversa trivial.`,
      importance: i % 3 === 0 ? 'media' : 'baixa',
      status: 'confirmada',
      pinned: false,
      tags: ['rotina'],
      createdAt: baseTs + 10_000 + i * 1000,
      updatedAt: baseTs + 10_000 + i * 1000,
    });
  }

  const selected = selectContextualMemories(memories, {
    recentQueryText:
      'Eu caminho até a biblioteca e procuro a chave dourada do cofre atrás do retrato.',
    presentCharacters: ['Helena', 'Ana'],
    limit: 12,
  });

  assert.equal(selected.length, 12);
  assert.ok(
    selected.some((m) => m.id === 'mem-old-secret'),
    'Old critical contextual secret must be retrieved among 120+ memories',
  );
  assert.ok(
    selected.some((m) => m.id === 'mem-pinned'),
    'Pinned memory must always remain prioritized',
  );
  assert.ok(
    selected.slice(0, 3).some((m) => m.id === 'mem-old-secret'),
    'Relevant critical secret should rank in top 3',
  );
});

test('detectMemoryContradictions catches secret revelation, presence, and trust conflicts', () => {
  const existing: NarrativeMemoryItem[] = [
    {
      id: 'm1',
      storyId: 's-1',
      dimension: 'conhecimento',
      content: 'Lucas escondeu a carta secreta da mansão e manteve tudo oculto de Marina.',
      characterName: 'Lucas',
      importance: 'critica',
      status: 'confirmada',
      pinned: false,
      tags: [],
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 'm2',
      storyId: 's-1',
      dimension: 'personagem',
      content: 'Rafael saiu do salão principal e está ausente da mansão.',
      characterName: 'Rafael',
      importance: 'alta',
      status: 'confirmada',
      pinned: false,
      tags: [],
      createdAt: 2,
      updatedAt: 2,
    },
    {
      id: 'm3',
      storyId: 's-1',
      dimension: 'emocional',
      content: 'Clara desconfia de Lucas porque ele traiu a promessa da família.',
      characterName: 'Clara',
      importance: 'alta',
      status: 'confirmada',
      pinned: false,
      tags: [],
      createdAt: 3,
      updatedAt: 3,
    },
  ];

  const secretConflict = detectMemoryContradictions(
    existing,
    'Lucas revelou a carta secreta da mansão para Marina.',
    'Lucas',
  );
  assert.ok(secretConflict.length > 0, 'Should detect secret revelation contradiction');

  const locationConflict = detectMemoryContradictions(
    existing,
    'Rafael permanece presente no salão principal da mansão.',
    'Rafael',
  );
  assert.ok(locationConflict.length > 0, 'Should detect location/presence contradiction');

  const trustConflict = detectMemoryContradictions(
    existing,
    'Clara perdoou e confia em Lucas sobre a promessa da família.',
    'Clara',
  );
  assert.ok(trustConflict.length > 0, 'Should detect trust/emotional contradiction');
});

test('buildStorySystemPrompt enforces RPG formatting, distinct voices, anti-repetition, and barriers', () => {
  const userChar = makeChar({
    id: 'c-user',
    name: 'Ana',
    age: '24',
    favorite: true,
    personality: 'Observadora',
    controlMode: 'user',
    color: '#A855F7',
  });
  const aiChar = makeChar({
    id: 'c-helena',
    name: 'Helena',
    age: '29',
    personality: 'Fria, estratégica, reservada',
    speechStyle: 'Frases curtas, irônicas e precisas',
    controlMode: 'ai',
    color: '#38BDF8',
  });

  const story: Story = {
    id: 's-rpg-1',
    kind: 'story',
    title: 'Sombras no Hotel',
    universe: 'Noir Contemporâneo',
    folder: '',
    synopsis: 'Investigação de um sumiço em noite chuvosa.',
    writingMode: 'Drama',
    canonSystem: 'Original',
    startingPoint: 'Saguão do Hotel',
    userCharacter: 'Ana',
    permanentInstructions: '',
    essentialRules: '',
    responseSize: 'media',
    perspective: 'primeira',
    narrativeStyle: 'Cinematográfico',
    intensity: 2,
    creativeFreedom: 'madura',
    isAdult20: false,
    contentWarnings: '',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    useDefaultKey: false,
    creativity: 0.75,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: [],
    characters: [userChar, aiChar],
    memories: [],
    messages: [
      {
        id: 'msg-1',
        role: 'user',
        content: '*Entro no saguão molhada pela chuva* — Helena, você viu a chave do cofre?',
        createdAt: Date.now(),
      },
    ],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const scenePanel = createDefaultScenePanel(story);
  scenePanel.location = 'Saguão do Hotel';
  scenePanel.presentCharacters = ['Ana', 'Helena'];
  scenePanel.absentCharacters = ['Marcos'];

  const narrativeMemories: NarrativeMemoryItem[] = [
    {
      id: 'nm-1',
      storyId: 's-rpg-1',
      dimension: 'conhecimento',
      content: 'Helena escondeu a chave do cofre dentro do livro vermelho.',
      characterName: 'Helena',
      importance: 'critica',
      status: 'confirmada',
      pinned: true,
      tags: ['chave', 'cofre'],
      createdAt: 1,
      updatedAt: 1,
    },
  ];

  const systemPrompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
    narrativeMemories,
    scenePanel,
    evolutions: [],
  });

  assert.match(systemPrompt, /<i>[\s\S]*?<\/i>/i, 'Prompt must enforce <i>...</i> for private thoughts');
  assert.match(systemPrompt, /VOZES DISTINTAS|SUBJETIVIDADE/i, 'Prompt must enforce distinct character voices');
  assert.match(systemPrompt, /ANTI-REPETIÇÃO/i, 'Prompt must enforce anti-repetition & scene progression');
  assert.match(systemPrompt, /MUDANÇAS? DE NARRADOR|POV/i, 'Prompt must enforce clean POV transitions');
  assert.match(systemPrompt, /Marcos/, 'Absent character barrier must include Marcos');
  assert.match(systemPrompt, /chave do cofre/i, 'Contextual 4D memory must be injected into system prompt');
  assert.match(systemPrompt, /Ana/, 'User-controlled character sovereignty must reference Ana');
});

test('parseNarrativeSegments and parseSpeakerLines preserve separation of thoughts, actions, and dialogue', () => {
  const sample =
    'Helena: *Ela gira a taça lentamente.* <i>Se Ana olhar atrás do quadro, tudo acaba.</i> — Não faço ideia do que você está falando.';
  const lines = parseSpeakerLines(
    sample,
    [makeChar({ id: 'c-h', name: 'Helena', age: '29', color: '#38BDF8' })],
    '#C084FC',
  );

  assert.equal(lines.length, 1);
  assert.equal(lines[0].speakerName, 'Helena');

  const segments = parseNarrativeSegments(lines[0].text);
  assert.ok(segments.some((s) => s.kind === 'action' && s.text.includes('gira a taça')));
  assert.ok(segments.some((s) => s.kind === 'thought' && s.text.includes('Se Ana olhar atrás do quadro')));
  assert.ok(segments.some((s) => s.kind === 'text' && s.text.includes('— Não faço ideia')));
});
