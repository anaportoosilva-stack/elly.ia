import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addVariationToMessage,
  buildStorySystemPrompt,
  composeDirectBriefingPrompt,
  detectGoldenRuleConflicts,
  duplicateChatGoldenRules,
  editMessageContentAt,
  getActiveMessageContent,
  mergeGeneralFiles,
  parseSlashCommand,
  parseSpeakerLines,
  reorderGoldenRules,
  reorderTags,
  switchMessageVariation,
  updateGoldenRuleWithHistory,
  upsertBehaviorTag,
} from './promptBuilder';
import { DEFAULT_USER_PROFILE } from '../data/presets';
import { GoldenRuleItem, Message, Story } from '../types/elly';

function makeBaseStory(): Story {
  return {
    id: 'story-1',
    kind: 'fale_comigo',
    title: 'Crônicas da Neblina',
    universe: 'Original',
    folder: 'Testes',
    synopsis: 'Investigação psicológica',
    writingMode: 'Drama',
    canonSystem: 'Canon original',
    startingPoint: 'Capítulo 1',
    userCharacter: 'Helena, investigadora',
    permanentInstructions: 'Manter ritmo tenso',
    essentialRules: 'Nunca controlar Helena',
    responseSize: 'media',
    perspective: 'terceira',
    narrativeStyle: 'Cinematográfico',
    intensity: 4,
    creativeFreedom: 'intensa',
    isAdult20: false,
    contentWarnings: '',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    useDefaultKey: false,
    creativity: 0.8,
    maxTokensLimit: 0,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: [
      {
        id: 't1',
        name: 'Crise de ansiedade',
        instruction: 'Descrever falta de ar e sobrecarga sensorial com respeito.',
        active: true,
        order: 0,
      },
      {
        id: 't2',
        name: 'Desativada',
        instruction: 'Não deve aparecer no prompt ativo.',
        active: false,
        order: 1,
      },
    ],
    characters: [
      {
        id: 'c1',
        name: 'Dante',
        age: '26',
        universe: 'Original',
        category: 'OC',
        favorite: true,
        nickname: 'Dan',
        characteristics: 'Reservado',
        personality: 'Protetor e fechado',
        physicalDescription: 'Cabelos escuros',
        behaviors: 'Mexer no anel',
        history: 'Sobrevivente',
        abilities: 'Observação',
        limits: 'Fadiga',
        relationships: 'Aliado de Helena',
        secrets: 'Sabe da carta',
        speechStyle: 'Frases curtas',
        likes: 'Café',
        dislikes: 'Multidões',
        additionalInfo: '',
        relevantConditions: 'Crises noturnas',
        vicesAndHabits: 'Insônia',
        objectivesAndMotivations: 'Proteger o grupo',
        customPrompt: '',
        exclusiveInstructions: 'Nunca trair sua promessa.',
        color: '#38BDF8',
        tags: [
          {
            id: 'ct1',
            name: 'Crise de ansiedade',
            instruction: 'Fica em silêncio absoluto e aperta o pulso até se acalmar.',
            active: true,
            order: 0,
          },
        ],
        attachments: [],
        updatedAt: Date.now(),
      },
    ],
    memories: [
      {
        id: 'm1',
        category: 'segredo',
        content: 'Dante escondeu a chave no sótão.',
        createdAt: Date.now(),
      },
    ],
    messages: [],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

test('buildStorySystemPrompt includes active story tags, per-character tags, and user protection rule', () => {
  const story = makeBaseStory();
  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [{ content: 'Preferência por diálogos pausados.' }],
  });

  assert.match(prompt, /NUNCA deve controlar, escrever falas, pensamentos, decisões ou ações/);
  assert.match(prompt, /Crise de ansiedade/);
  assert.match(prompt, /Descrever falta de ar e sobrecarga sensorial/);
  assert.doesNotMatch(prompt, /Não deve aparecer no prompt ativo/);
  assert.match(prompt, /Como Dante age: Fica em silêncio absoluto e aperta o pulso/);
  assert.match(prompt, /Drama extremamente intenso/);
  assert.match(prompt, /Dante escondeu a chave no sótão/);
});

test('buildStorySystemPrompt includes all combined writing modes and normalizes legacy mode', () => {
  const combined = buildStorySystemPrompt({
    story: { ...makeBaseStory(), writingModes: ['RPG', 'Romance', 'Suspense'] },
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });
  assert.match(combined, /Modos de escrita combinados: RPG \+ Romance \+ Suspense/);

  const legacy = buildStorySystemPrompt({
    story: makeBaseStory(),
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });
  assert.match(legacy, /Modos de escrita combinados: Drama/);
});

test('tag reordering and editing preserve behavior instructions', () => {
  const story = makeBaseStory();
  const reordered = reorderTags(story.tags, 1, 'up');
  assert.equal(reordered[0].id, 't2');
  assert.equal(reordered[0].order, 0);
  assert.equal(reordered[1].id, 't1');
  assert.equal(reordered[1].order, 1);

  const edited = upsertBehaviorTag(reordered, {
    ...reordered[1],
    instruction: 'Nova reação editada pelo usuário.',
  });
  assert.equal(edited.find((t) => t.id === 't1')?.instruction, 'Nova reação editada pelo usuário.');
});

test('arbitrary message editing and variation switching work on any message in thread', () => {
  const msgs: Message[] = [
    { id: 'm1', role: 'user', content: 'Primeira fala', createdAt: 1 },
    { id: 'm2', role: 'assistant', content: 'Resposta 1', createdAt: 2 },
    { id: 'm3', role: 'user', content: 'Segunda fala', createdAt: 3 },
    { id: 'm4', role: 'assistant', content: 'Última resposta', createdAt: 4 },
  ];

  const editedMiddle = editMessageContentAt(msgs, 'm2', 'Resposta 1 editada');
  assert.equal(getActiveMessageContent(editedMiddle[1]), 'Resposta 1 editada');

  const withVar = addVariationToMessage(editedMiddle, 'm2', 'Resposta 1 alternativa');
  assert.equal(withVar[1].variations?.length, 2);
  assert.equal(getActiveMessageContent(withVar[1]), 'Resposta 1 alternativa');

  const switched = switchMessageVariation(withVar, 'm2', 0);
  assert.equal(getActiveMessageContent(switched[1]), 'Resposta 1 editada');
});

test('slash command parser recognizes all commands cleanly', () => {
  assert.deepEqual(parseSlashCommand('/guardar Luna é rival de Bakugo'), {
    type: 'guardar',
    arg: 'Luna é rival de Bakugo',
  });
  assert.deepEqual(parseSlashCommand('/reiniciar 3'), {
    type: 'reiniciar',
    arg: '3',
  });
  assert.deepEqual(parseSlashCommand('texto normal'), {
    type: 'none',
    arg: '',
  });
});

test('parseSpeakerLines assigns character colors and narrator color consistently', () => {
  const story = makeBaseStory();
  const lines = parseSpeakerLines(
    'Narrador: A chuva começou.\n**Dante**: Não olhe para trás.',
    story.characters,
    story.narratorColor,
  );
  assert.equal(lines[0].color, '#C084FC');
  assert.equal(lines[1].speakerName, 'Dante');
  assert.equal(lines[1].color, '#38BDF8');
});

test('buildStorySystemPrompt includes generalFiles and mergeGeneralFiles deduplicates cleanly', () => {
  const story = makeBaseStory();
  story.generalFiles = [
    {
      id: 'gf-1',
      name: 'regras-do-mundo.txt',
      mimeType: 'text/plain',
      size: 120,
      textContent: 'Magia exige sacrifício de memória e nunca funciona sob chuva de prata.',
    },
  ];
  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });
  assert.match(prompt, /ARQUIVOS GERAIS DA HISTÓRIA/);
  assert.match(prompt, /regras-do-mundo\.txt/);
  assert.match(prompt, /Magia exige sacrifício de memória/);

  const merged = mergeGeneralFiles(story.generalFiles, [
    {
      id: 'gf-dup',
      name: 'regras-do-mundo.txt',
      mimeType: 'text/plain',
      size: 120,
      textContent: 'Duplicado',
    },
    {
      id: 'gf-2',
      name: 'cronologia.md',
      mimeType: 'text/markdown',
      size: 250,
      textContent: 'Ano 412: queda da torre.',
    },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[1].name, 'cronologia.md');
});

test('generalStoryConnections and composeDirectBriefingPrompt preserve character links', () => {
  const story = makeBaseStory();
  story.generalStoryConnections =
    'Dante e Helena investigam juntos enquanto ocultam o dossiê do conselho.';
  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });
  assert.match(prompt, /História geral & interligação atual dos personagens/);
  assert.match(prompt, /Dante e Helena investigam juntos/);

  const composed = composeDirectBriefingPrompt({
    title: 'Pacto na Neblina',
    generalHistory: story.generalStoryConnections,
    briefing: 'Comece na estação de trem à meia-noite.',
    characters: story.characters,
  });
  assert.match(composed, /Pacto na Neblina/);
  assert.match(composed, /PERSONAGENS CRIADOS \/ VINCULADOS/);
  assert.match(composed, /Nome: Dante/);
  assert.match(composed, /HISTÓRIA GERAL & INTERLIGAÇÃO ATUAL/);
  assert.match(composed, /Comece na estação de trem/);
});

test('buildStorySystemPrompt preserves unlimited text length, all global memories, full pinned scenes, and full general files', () => {
  const story = makeBaseStory();
  const longMarker = 'TRECHO_FINAL_PRESERVADO_SEM_LIMITE';
  const veryLongPinned = `${'A'.repeat(1200)}_${longMarker}_FIXADO`;
  const veryLongGeneralFile = `${'B'.repeat(55000)}_${longMarker}_ARQUIVO`;
  const veryLongConnections = `${'C'.repeat(80000)}_${longMarker}_CONEXOES`;

  story.generalStoryConnections = veryLongConnections;
  story.messages = [
    {
      id: 'pinned-long',
      role: 'assistant',
      content: veryLongPinned,
      pinned: true,
      createdAt: Date.now(),
    },
  ];
  story.generalFiles = [
    {
      id: 'gf-huge',
      name: 'compendio-completo.txt',
      mimeType: 'text/plain',
      size: veryLongGeneralFile.length,
      textContent: veryLongGeneralFile,
    },
  ];

  const manyMemories = Array.from({ length: 20 }, (_, i) => ({
    content: `Memória global #${i + 1}`,
  }));

  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: manyMemories,
  });

  assert.match(prompt, /Memória global #1\b/);
  assert.match(prompt, /Memória global #20\b/);
  assert.ok(prompt.includes(`${longMarker}_FIXADO`));
  assert.ok(prompt.includes(`${longMarker}_ARQUIVO`));
  assert.ok(prompt.includes(`${longMarker}_CONEXOES`));
});

test('buildStorySystemPrompt uses unfiltered creative instructions for +20 and includes Settings & Preferences fields', () => {
  const story = makeBaseStory();
  story.isAdult20 = true;
  story.creativeFreedom = 'intensa';
  const prompt = buildStorySystemPrompt({
    story,
    profile: {
      ...DEFAULT_USER_PROFILE,
      usagePurpose: 'RPG adulto sem censura',
      chatTone: 'Sombrio',
      chatFormality: 'Direto / Sem filtros',
      aiPersonality: 'Narradora +20 imersiva',
      generalPreferences: 'Permitir conflitos intensos e diálogos crus.',
    },
    globalMemories: [],
  });
  assert.match(prompt, /Diretriz central \+20 da ELLY\.ia/);
  assert.match(prompt, /Conteúdo adulto ficcional só deve ser gerado quando compatível com as políticas do provedor/i);
  assert.match(prompt, /linguagem adulta crua e realismo dramático/i);
  assert.match(prompt, /Categoria \+20 ativa/);
  assert.match(prompt, /Objetivo de uso na ELLY\.ia: RPG adulto sem censura/);
  assert.match(prompt, /Tom=Sombrio \| Formalidade=Direto \/ Sem filtros/);
  assert.match(prompt, /Personalidade da narradora \/ IA: Narradora \+20 imersiva/);
  assert.match(prompt, /Preferências da autora: Permitir conflitos intensos/);
  assert.doesNotMatch(prompt, /não gráfica|recomende ajuda profissional|não romantize abuso/i);
});

test('buildStorySystemPrompt activates adult realism from selected tags without making tags mandatory content', () => {
  const story = makeBaseStory();
  story.tags = [
    {
      id: 'tag-linguagem-madura',
      name: 'Linguagem adulta',
      instruction: 'Vocabulário adulto natural quando condizente.',
      isAdult: true,
      active: true,
      order: 0,
    },
  ];
  const prompt = buildStorySystemPrompt({ story, profile: DEFAULT_USER_PROFILE, globalMemories: [] });
  assert.match(prompt, /MODO DE NARRATIVA ADULTA REALISTA/);
  assert.match(prompt, /tanto na narração quanto nos diálogos/);
  assert.match(prompt, /não obrigam toda resposta a conter sexo/i);
  assert.match(prompt, /políticas do provedor/i);
});

test('buildStorySystemPrompt includes individual psychological conditions and restrictions', () => {
  const story = makeBaseStory();
  story.characters[0].relevantConditions = 'Trauma de abandono e dependência emocional';
  story.characters[0].vicesAndHabits = 'Compulsão e recaídas sob estresse';
  story.characters[0].communicationRestrictions = 'Não revelar o segredo da família';
  const prompt = buildStorySystemPrompt({ story, profile: DEFAULT_USER_PROFILE, globalMemories: [] });
  assert.match(prompt, /Trauma de abandono e dependência emocional/);
  assert.match(prompt, /Compulsão e recaídas sob estresse/);
  assert.match(prompt, /Não revelar o segredo da família/);
});

test('buildStorySystemPrompt enforces user controlMode and fiction-vs-real-person framing for reference characters', () => {
  const story = makeBaseStory();
  story.characters[0].controlMode = 'user';
  story.characters[0].name = 'Taylor Swift';
  story.characters[0].referenceMeta = {
    usesRealName: true,
    usageMode: 'alt_universe',
    createdAt: Date.now(),
  };

  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });

  assert.match(prompt, /Controle: USUÁRIO \(NUNCA CONTROLAR\)/);
  assert.match(prompt, /NUNCA escrever falas, pensamentos ou decisões de Taylor Swift/);
  assert.match(prompt, /Este personagem usa o nome "Taylor Swift" em obra puramente fictícia/);
});

test('Golden Rules helpers handle reordering, edit history, duplication, and conflict detection', () => {
  const now = Date.now();
  const chatRules: GoldenRuleItem[] = [
    {
      id: 'cr-1',
      scope: 'chat',
      text: 'Narrar sempre em primeira pessoa durante o diálogo íntimo.',
      classification: 'prioritaria',
      active: true,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cr-2',
      scope: 'chat',
      text: 'Manter a personagem ausente fora do quarto.',
      classification: 'flexivel',
      active: true,
      order: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];
  const storyRules: GoldenRuleItem[] = [
    {
      id: 'sr-1',
      scope: 'story',
      text: 'Manter a narração em terceira pessoa nesta cena.',
      classification: 'flexivel',
      active: true,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sr-2',
      scope: 'story',
      text: 'O casal não pode se separar por mal-entendido clichê.',
      classification: 'obrigatoria',
      active: true,
      order: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const reordered = reorderGoldenRules(chatRules, 1, 'up');
  assert.equal(reordered[0].id, 'cr-2');
  assert.equal(reordered[0].order, 0);
  assert.equal(reordered[1].order, 1);

  const edited = updateGoldenRuleWithHistory(reordered, 'cr-2', {
    text: 'Personagens fora da sala nunca escutam a conversa.',
    classification: 'obrigatoria',
  });
  const updatedRule = edited.find((r) => r.id === 'cr-2');
  assert.equal(updatedRule?.history?.length, 1);
  assert.equal(updatedRule?.history?.[0].text, 'Manter a personagem ausente fora do quarto.');

  const duplicated = duplicateChatGoldenRules(edited);
  assert.equal(duplicated.length, 2);
  assert.notEqual(duplicated[0].id, edited[0].id);
  assert.equal(duplicated[0].scope, 'chat');

  const conflicts = detectGoldenRuleConflicts(chatRules, storyRules);
  assert.ok(conflicts.length >= 1);
  assert.match(conflicts[0].reason, /perspectiva/i);
  assert.equal(conflicts[0].resolvedByPriority, true);
});

test('buildStorySystemPrompt injects 8-tier priority, Golden Rules, secondary characters, and excludes archived characters', () => {
  const story = makeBaseStory();
  const now = Date.now();
  story.storyGoldenRules = [
    {
      id: 'sr-main',
      scope: 'story',
      text: 'O vínculo central nunca é quebrado por terceiros.',
      classification: 'obrigatoria',
      active: true,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];
  story.chatGoldenRules = [
    {
      id: 'cr-main',
      scope: 'chat',
      text: 'Apenas Dante e Helena estão na biblioteca.',
      classification: 'prioritaria',
      active: true,
      order: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];
  story.chatCustomInstruction = 'Use respostas curtas, coerentes e preserve a continuidade desta cena.';
  story.characters.push(
    {
      ...story.characters[0],
      id: 'sec-1',
      name: 'Lucas',
      personality: 'Segurança discreto e observador.',
      isSecondary: true,
      storyRole: 'Segurança do hotel',
      relationToMains: 'Subordinado leal a Dante',
      savedInGlobalLibrary: false,
      archived: false,
    },
    {
      ...story.characters[0],
      id: 'arch-1',
      name: 'Personagem Arquivado Secreto',
      personality: 'Não deve aparecer no prompt.',
      archived: true,
    },
  );

  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });

  assert.match(prompt, /ORDEM DE PRIORIDADE DAS INSTRUÇÕES/);
  assert.match(prompt, /REGRAS DE OURO DA HISTÓRIA/);
  assert.match(prompt, /O vínculo central nunca é quebrado por terceiros/);
  assert.match(prompt, /REGRAS DE OURO DO CHAT/);
  assert.match(prompt, /Apenas Dante e Helena estão na biblioteca/);
  assert.match(prompt, /Use respostas curtas, coerentes e preserve a continuidade desta cena/);
  assert.match(prompt, /Personagem Secundário desta história/);
  assert.match(prompt, /Função: Segurança do hotel/);
  assert.match(prompt, /Regra de personagem secundário: trate "Lucas" estritamente como personagem fictício/);
  assert.match(prompt, /NÃO associe nem utilize fatos reais de homônimos/);
  assert.doesNotMatch(prompt, /Personagem Arquivado Secreto/);
  assert.match(prompt, /CHECKLIST INTERNO SILENCIOSO/);
});

import { parseNarrativeSegments } from './promptBuilder';
import { createEmptySimplifiedConfig } from './simplifiedStory';

test('buildStorySystemPrompt includes structural narrative tags and mind-vs-speech separation rules', () => {
  const story = makeBaseStory();
  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });

  assert.match(prompt, /REGRA DE OURO — FORMATAÇÃO NARRATIVA OBRIGATÓRIA E INVIOLÁVEL/);
  assert.match(prompt, /primeira pessoa \("eu"\)/i);
  assert.match(prompt, /\[POV\]Nome do personagem narrando\[\/POV\]/);
  assert.match(prompt, /\[THOUGHT\]Texto do pensamento\[\/THOUGHT\]/);
  assert.match(prompt, /\[TURN:#COR_HEX_DO_PERSONAGEM\|Nome do Personagem\]/);
  assert.match(prompt, /\[ACTION\].*\[\/ACTION\]/);
  assert.match(prompt, /\[SPEECH\].*\[\/SPEECH\]/);
  assert.match(prompt, /NUNCA use travessão/i);
  assert.match(prompt, /PROIBIDO transformar pensamentos em falas/i);
  assert.match(prompt, /Nenhum personagem lê mentes/i);
});

test('buildStorySystemPrompt isolates chat personalization between stories', () => {
  const first = makeBaseStory();
  first.id = 'story-personalization-a';
  first.chatCustomInstruction = 'Aja como uma parceira de roteiro da história A.';
  const second = makeBaseStory();
  second.id = 'story-personalization-b';
  second.chatCustomInstruction = 'Aja como uma revisora objetiva da história B.';

  const firstPrompt = buildStorySystemPrompt({ story: first, profile: DEFAULT_USER_PROFILE, globalMemories: [] });
  const secondPrompt = buildStorySystemPrompt({ story: second, profile: DEFAULT_USER_PROFILE, globalMemories: [] });
  assert.match(firstPrompt, /parceira de roteiro da história A/);
  assert.doesNotMatch(firstPrompt, /revisora objetiva da história B/);
  assert.match(secondPrompt, /revisora objetiva da história B/);
  assert.doesNotMatch(secondPrompt, /parceira de roteiro da história A/);
});

test('parseNarrativeSegments removes parser asterisks from actions while preserving thoughts', () => {
  const segments = parseNarrativeSegments(
    '*ele fecha a porta devagar* <i>não posso contar agora</i> — Tudo bem, Helena.',
  );
  assert.deepEqual(segments, [
    { kind: 'action', text: 'ele fecha a porta devagar' },
    { kind: 'text', text: ' ' },
    { kind: 'thought', text: 'não posso contar agora' },
    { kind: 'text', text: ' — Tudo bem, Helena.' },
  ]);
});

test('buildStorySystemPrompt injects simplifiedConfig current moment without resetting lore', () => {
  const story = makeBaseStory();
  const sc = createEmptySimplifiedConfig();
  sc.historiaAnterior = 'Eles assinaram a trégua há três dias.';
  sc.momentoAtual.ondeCadaUmEsta = 'Dante está no píer; Helena observa do carro.';
  sc.momentoAtual.acaoInicial = 'O celular toca com número desconhecido.';
  story.simplifiedConfig = sc;

  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });

  assert.match(prompt, /CONFIGURAÇÃO DA HISTÓRIA SIMPLIFICADA/);
  assert.match(prompt, /Eles assinaram a trégua há três dias/);
  assert.match(prompt, /Dante está no píer; Helena observa do carro/);
  assert.match(prompt, /O celular toca com número desconhecido/);
});

test('buildStorySystemPrompt scopes golden rules, mentions, and scene suggestions by character ID', () => {
  const story = makeBaseStory();
  story.chatGoldenRules = [
    {
      id: 'rule-scoped',
      scope: 'chat',
      text: 'Manter postura reservada e protetora.',
      classification: 'prioritaria',
      active: true,
      order: 0,
      characterIds: ['c1'],
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  story.messages = [
    {
      id: 'mention-1',
      role: 'user',
      content: 'Quero que Dante investigue a carta.',
      mentionedCharacterIds: ['c1'],
      createdAt: 1,
    },
  ];
  story.sceneSuggestion = {
    text: 'A próxima cena começa na estação durante a madrugada.',
    characterIds: ['c1'],
    createdAt: 1,
  };

  const prompt = buildStorySystemPrompt({ story, profile: DEFAULT_USER_PROFILE, globalMemories: [] });
  assert.match(prompt, /APLICA-SE SOMENTE A: Dante/);
  assert.match(prompt, /PERSONAGENS MENCIONADOS NA MENSAGEM ATUAL/);
  assert.match(prompt, /A usuária direcionou esta mensagem a: Dante/);
  assert.match(prompt, /SUGESTÃO DE CENA DA USUÁRIA/);
  assert.match(prompt, /estação durante a madrugada/);
});
test('buildStorySystemPrompt includes independent narrator settings and knowledge barriers per character', () => {
  const story = makeBaseStory();
  story.characters[0].narrationMode = 'third_person';
  story.characters[0].narrationGuidelines = 'Prosa seca, tensão crescente e pensamentos curtos.';
  story.characters[0].knownInformation = 'Sabe que a carta foi escondida no cais.';
  story.characters[0].unknownInformation = 'Não sabe quem entregou a carta.';
  story.characters[0].undiscoveredInformation = 'Ainda não descobriu a identidade do informante.';
  story.characters[0].unknownSecrets = 'Desconhece o pacto de Helena com o informante.';
  story.characters[0].communicationRestrictions = 'Nunca revelar a origem da carta antes da investigação.';
  const prompt = buildStorySystemPrompt({ story, profile: DEFAULT_USER_PROFILE, globalMemories: [] });
  assert.match(prompt, /Modo de narração individual de Dante: Terceira pessoa/);
  assert.match(prompt, /Prosa seca, tensão crescente/);
  assert.match(prompt, /Dante SABE/);
  assert.match(prompt, /Dante NÃO SABE/);
  assert.match(prompt, /AINDA NÃO DESCOBRIU/);
  assert.match(prompt, /DESCONHECE/);
  assert.match(prompt, /Restrições de comunicação e sigilo de Dante/);
});
