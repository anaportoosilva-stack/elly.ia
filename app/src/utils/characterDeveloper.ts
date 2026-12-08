import {
  Character,
  CharacterDossierSections,
  CharacterDeveloperFictionalInput,
  DossierFieldEntry,
  DossierOriginTag,
  DossierSectionKey,
  PublicFigureProfile,
  ReferenceUsageMode,
} from '../types/elly';
import { CHARACTER_COLOR_PALETTE } from '../data/presets';

export const REFERENCE_USAGE_MODES: Array<{
  id: ReferenceUsageMode;
  label: string;
  description: string;
  recommended?: boolean;
}> = [
  {
    id: 'fictional_inspired',
    label: 'Criar personagem totalmente fictício inspirado nesta referência',
    description:
      'Recomendado: usa o perfil público apenas como inspiração e transforma nome, vida e universo em uma criação autoral.',
    recommended: true,
  },
  {
    id: 'professional_only',
    label: 'Usar apenas características profissionais e públicas',
    description:
      'Aproveita estilo de palco, atuação ou disciplina profissional, criando toda a vida pessoal de forma fictícia.',
  },
  {
    id: 'alt_universe',
    label: 'Criar uma versão alternativa para um universo fictício',
    description:
      'Insere o personagem em fantasia, dark romance, ficção científica ou outro universo mantendo a referência.',
  },
  {
    id: 'original_reference',
    label: 'Usar como referência para um personagem original',
    description:
      'Serve apenas como base visual/comportamental para um OC independente.',
  },
  {
    id: 'fictional_celebrity_no_real_name',
    label: 'Criar uma celebridade fictícia sem usar o nome real',
    description:
      'Substitui o nome real por um nome e título artístico totalmente novos.',
  },
];

export const DOSSIER_SECTION_META: Array<{
  key: DossierSectionKey;
  title: string;
  subtitle: string;
}> = [
  { key: 'identidade', title: 'Identidade', subtitle: 'Nome, idade, pronomes, origem e papel' },
  { key: 'aparencia', title: 'Aparência', subtitle: 'Traços físicos, estilo, cabelo, postura' },
  { key: 'personalidade', title: 'Personalidade', subtitle: 'Qualidades, defeitos, medos e limites' },
  { key: 'historiaPassado', title: 'História e passado', subtitle: 'Origem, infância fictícia, segredos e metas' },
  { key: 'comportamento', title: 'Comportamento', subtitle: 'Maneirismos, hábitos, público vs particular' },
  { key: 'comunicacao', title: 'Comunicação', subtitle: 'Voz, vocabulário, ritmo e ironia' },
  { key: 'relacoes', title: 'Relações', subtitle: 'Vínculo com usuário, aliados, rivais e conflitos' },
  { key: 'funcaoNarrativa', title: 'Função narrativa', subtitle: 'Papel, arco, decisões e trama principal' },
  { key: 'regrasInterpretacao', title: 'Regras de interpretação', subtitle: 'Diretrizes fixas e respeito à OC do usuário' },
];

export function createEmptyFictionalInput(
  publicProfile?: PublicFigureProfile,
  usesRealName = true,
): CharacterDeveloperFictionalInput {
  const defaultName =
    usesRealName && publicProfile?.stageName && publicProfile.verificationStatus !== 'unconfirmed'
      ? publicProfile.stageName
      : '';
  return {
    name: defaultName,
    nickname: '',
    fictionalAge: '',
    pronouns: '',
    appearance: '',
    personality: '',
    lifeStory: '',
    past: '',
    fictionalFamily: '',
    relationships: '',
    goals: '',
    fears: '',
    secrets: '',
    abilities: '',
    weaknesses: '',
    likes: '',
    dislikes: '',
    quirks: '',
    speechStyle: '',
    behaviors: '',
    fictionalProfession: '',
    storyUniverse: '',
    narrativeRole: '',
    relationToUser: '',
    psychologicalConditions: '',
    romanceDramaConflictLevel: '',
    narrativeIntensity: '',
    storyTags: '',
    interpretationRules: '',
    exclusiveInstructions: '',
  };
}

export interface MissingCharacterQuestion {
  id: string;
  fieldKey: keyof CharacterDeveloperFictionalInput;
  question: string;
  placeholder: string;
  priority: 'alta' | 'media';
}

export function detectMissingCharacterFields(params: {
  publicProfile?: PublicFigureProfile;
  fictional: CharacterDeveloperFictionalInput;
  answeredQuestions?: Record<string, string>;
}): MissingCharacterQuestion[] {
  const { fictional, answeredQuestions = {} } = params;

  const catalog: MissingCharacterQuestion[] = [
    {
      id: 'q-age',
      fieldKey: 'fictionalAge',
      question: 'Qual é a idade fictícia?',
      placeholder: 'Ex: 24 anos, adulto, 27...',
      priority: 'alta',
    },
    {
      id: 'q-universe',
      fieldKey: 'storyUniverse',
      question: 'Qual é o universo da história?',
      placeholder: 'Ex: Mundo real contemporâneo, Dark Romance, Fantasia sombria, Universo alternativo...',
      priority: 'alta',
    },
    {
      id: 'q-relation',
      fieldKey: 'relationToUser',
      question: 'O personagem será aliado, rival ou interesse romântico?',
      placeholder: 'Ex: Interesse romântico conturbado / aliado relutante / rival...',
      priority: 'alta',
    },
    {
      id: 'q-how-met',
      fieldKey: 'relationships',
      question: 'Como ele(a) conheceu o personagem do usuário?',
      placeholder: 'Ex: Nos bastidores de uma turnê, em um contrato forçado, na universidade...',
      priority: 'alta',
    },
    {
      id: 'q-fear',
      fieldKey: 'fears',
      question: 'Qual é o maior medo dele(a)?',
      placeholder: 'Ex: Perder o controle, abandono, ser exposto(a)...',
      priority: 'media',
    },
    {
      id: 'q-secret',
      fieldKey: 'secrets',
      question: 'Qual segredo ele(a) esconde?',
      placeholder: 'Ex: Um pacto antigo, identidade oculta, sentimento proibido...',
      priority: 'media',
    },
    {
      id: 'q-goal',
      fieldKey: 'goals',
      question: 'Qual é o objetivo principal neste enredo?',
      placeholder: 'Ex: Reconquistar confiança, proteger a família, chegar ao topo a qualquer custo...',
      priority: 'alta',
    },
    {
      id: 'q-style',
      fieldKey: 'romanceDramaConflictLevel',
      question: 'Qual será o estilo da narrativa (grau de romance, drama, suspense ou conflito)?',
      placeholder: 'Ex: Romance intenso com tensão psicológica e conflito de poder...',
      priority: 'media',
    },
    {
      id: 'q-intensity',
      fieldKey: 'narrativeIntensity',
      question: 'Que intensidade narrativa você deseja utilizar?',
      placeholder: 'Ex: Nível 3 (Sombria) ou Nível 4 (Drama extremamente intenso +20)...',
      priority: 'media',
    },
  ];

  return catalog.filter((item) => {
    const fieldVal = (fictional[item.fieldKey] || '').trim();
    const ansVal = (answeredQuestions[item.id] || '').trim();
    return !fieldVal && !ansVal;
  });
}

function makeEntry(
  key: string,
  label: string,
  fictionalVal: string | undefined,
  publicFallback: string | undefined,
  narrativeDefault?: string,
): DossierFieldEntry {
  const cleanFic = (fictionalVal || '').trim();
  if (cleanFic) {
    return { key, label, value: cleanFic, origin: 'elemento fictício' };
  }
  const cleanPub = (publicFallback || '').trim();
  if (
    cleanPub &&
    !cleanPub.toLowerCase().includes('não confirmado') &&
    !cleanPub.toLowerCase().includes('não disponível')
  ) {
    return { key, label, value: cleanPub, origin: 'referência pública' };
  }
  if (narrativeDefault && narrativeDefault.trim()) {
    return { key, label, value: narrativeDefault.trim(), origin: 'elemento narrativo' };
  }
  return { key, label, value: 'Elemento fictício a definir', origin: 'não definido' };
}

export function resolveCharacterDisplayName(params: {
  usesRealName: boolean;
  usageMode: ReferenceUsageMode;
  publicProfile?: PublicFigureProfile;
  fictional: CharacterDeveloperFictionalInput;
}): string {
  const cleanFicName = params.fictional.name.trim();
  if (cleanFicName) return cleanFicName;

  const canKeepRealName =
    params.usesRealName &&
    params.usageMode !== 'fictional_celebrity_no_real_name' &&
    params.publicProfile?.stageName &&
    params.publicProfile.verificationStatus !== 'unconfirmed';

  if (canKeepRealName && params.publicProfile?.stageName) {
    return params.publicProfile.stageName;
  }
  return params.fictional.nickname.trim() || 'Personagem Original';
}

export function buildDossierSection(params: {
  section: DossierSectionKey;
  usesRealName: boolean;
  usageMode: ReferenceUsageMode;
  publicProfile?: PublicFigureProfile;
  fictional: CharacterDeveloperFictionalInput;
  answeredQuestions?: Record<string, string>;
}): DossierFieldEntry[] {
  const { section, usesRealName, usageMode, publicProfile, fictional, answeredQuestions = {} } = params;

  const ans = (qId: string, fallbackKey: keyof CharacterDeveloperFictionalInput): string =>
    (fictional[fallbackKey] || answeredQuestions[qId] || '').trim();

  const resolvedName = resolveCharacterDisplayName({
    usesRealName,
    usageMode,
    publicProfile,
    fictional,
  });

  const stageOrNick =
    fictional.nickname.trim() ||
    (usesRealName && usageMode !== 'fictional_celebrity_no_real_name'
      ? publicProfile?.stageName
      : '') ||
    'Não definido pelo usuário';

  const pubRefAllowed = Boolean(publicProfile && publicProfile.verificationStatus !== 'unconfirmed');

  switch (section) {
    case 'identidade':
      return [
        {
          key: 'nome',
          label: 'Nome do personagem',
          value: resolvedName,
          origin:
            usesRealName &&
            usageMode !== 'fictional_celebrity_no_real_name' &&
            (!fictional.name.trim() || fictional.name.trim() === publicProfile?.stageName) &&
            pubRefAllowed
              ? 'referência pública'
              : 'elemento fictício',
        },
        makeEntry('apelido', 'Nome artístico ou apelido', fictional.nickname, usesRealName && pubRefAllowed ? publicProfile?.stageName : undefined),
        makeEntry('idade', 'Idade', ans('q-age', 'fictionalAge'), undefined, pubRefAllowed && publicProfile?.birthData ? `Inspirado na faixa etária pública (${publicProfile.birthData}), ajustável ao enredo.` : undefined),
        makeEntry('pronomes', 'Pronomes', fictional.pronouns, undefined),
        makeEntry('origem', 'Nacionalidade ou origem fictícia', fictional.storyUniverse ? undefined : undefined, pubRefAllowed ? publicProfile?.originCountryCity : undefined),
        makeEntry('profissao', 'Profissão', fictional.fictionalProfession, pubRefAllowed ? publicProfile?.profession : undefined),
        makeEntry('papel', 'Papel na história', fictional.narrativeRole, undefined, 'Personagem central de interação direta com a narrativa.'),
      ];

    case 'aparencia':
      return [
        makeEntry(
          'caracteristicasFisicas',
          'Características físicas',
          fictional.appearance,
          pubRefAllowed ? `Referência visual pública de ${publicProfile?.stageName} (${publicProfile?.careerTraits || 'figura pública'}).` : undefined,
        ),
        makeEntry('estiloRoupas', 'Estilo de roupas', undefined, pubRefAllowed && publicProfile?.artisticStyle ? `Inspirado no estilo público (${publicProfile.artisticStyle})` : undefined, 'Definido conforme o clima da cena e universo.'),
        makeEntry('cabelo', 'Cabelo', undefined, undefined, fictional.appearance ? 'Conforme descrição física fictícia.' : 'Elemento fictício a definir'),
        makeEntry('olhos', 'Olhos', undefined, undefined, 'Elemento fictício a definir'),
        makeEntry('altura', 'Altura aproximada', undefined, undefined, 'Elemento fictício a definir'),
        makeEntry('marcas', 'Marcas visuais', undefined, undefined, 'Elemento fictício a definir'),
        makeEntry('expressoes', 'Expressões', fictional.behaviors, undefined, 'Olhar atento e microexpressões coerentes com a cena.'),
        makeEntry('linguagemCorporal', 'Linguagem corporal', fictional.behaviors, undefined, 'Postura marcante e presença física evidente em cada turno.'),
      ];

    case 'personalidade': {
      const basePers = fictional.personality.trim();
      return [
        makeEntry('tracos', 'Traços principais', basePers, undefined, 'Presença magnética, intensidade emocional e profundidade psicológica.'),
        makeEntry('qualidades', 'Qualidades', basePers ? `Aspectos positivos derivados de: ${basePers}` : '', undefined, 'Lealdade seletiva, foco e observação aguçada.'),
        makeEntry('defeitos', 'Defeitos', fictional.weaknesses, undefined, 'Orgulho, dificuldade em ceder controle ou impulsividade em momentos críticos.'),
        makeEntry('contradicoes', 'Contradições', fictional.psychologicalConditions, undefined, 'Alterna autocontrole rígido em público com vulnerabilidade intensa em privado.'),
        makeEntry('medos', 'Medos', ans('q-fear', 'fears'), undefined),
        makeEntry('desejos', 'Desejos', ans('q-goal', 'goals'), undefined),
        makeEntry('insegurancas', 'Inseguranças', ans('q-fear', 'fears') ? `Ligadas a: ${ans('q-fear', 'fears')}` : '', undefined),
        makeEntry('valores', 'Valores', fictional.interpretationRules, undefined),
        makeEntry('limites', 'Limites', fictional.weaknesses || fictional.interpretationRules, undefined),
        makeEntry('sobPressao', 'Forma de reagir sob pressão', fictional.behaviors, undefined, 'Fica mais silencioso(a), direto(a) e estratégico(a) antes de confrontar.'),
        makeEntry('afeto', 'Forma de demonstrar afeto', fictional.likes, undefined, 'Por gestos concretos, proteção velada e atenção aos detalhes do usuário.'),
        makeEntry('conflitos', 'Forma de lidar com conflitos', ans('q-style', 'romanceDramaConflictLevel'), undefined, 'Sustenta o embate sem recuar facilmente, expondo tensões reais.'),
      ];
    }

    case 'historiaPassado':
      return [
        makeEntry('origem', 'Origem', fictional.past || fictional.lifeStory, pubRefAllowed ? publicProfile?.originCountryCity : undefined),
        makeEntry('infancia', 'Infância fictícia', fictional.past, undefined),
        makeEntry('eventos', 'Eventos importantes', fictional.lifeStory, pubRefAllowed && publicProfile?.knownWorks.length ? `Marcos públicos usados apenas como inspiração: ${publicProfile.knownWorks.slice(0, 4).join(', ')}` : undefined),
        makeEntry('traumas', 'Traumas / feridas emocionais (quando definidos)', fictional.psychologicalConditions || fictional.past, undefined, 'Não definido pelo usuário'),
        makeEntry('experiencias', 'Experiências marcantes', fictional.lifeStory, undefined),
        makeEntry('familia', 'Relações familiares', fictional.fictionalFamily, undefined),
        makeEntry('segredos', 'Segredos', ans('q-secret', 'secrets'), undefined),
        makeEntry('objetivosAtuais', 'Objetivos atuais', ans('q-goal', 'goals'), undefined),
      ];

    case 'comportamento':
      return [
        makeEntry('maneirismos', 'Maneirismos', fictional.quirks || fictional.behaviors, undefined),
        makeEntry('habitos', 'Hábitos', fictional.quirks, undefined),
        makeEntry('gostos', 'Gostos', fictional.likes, undefined),
        makeEntry('aversoes', 'Aversões', fictional.dislikes, undefined),
        makeEntry('rotina', 'Rotina', fictional.fictionalProfession ? `Rotina ligada a ${fictional.fictionalProfession}` : '', pubRefAllowed ? `Rotina inspirada em carreira de ${publicProfile?.profession}` : undefined),
        makeEntry('linguagemCorporal', 'Linguagem corporal', fictional.behaviors, undefined),
        makeEntry('reacoesEmocionais', 'Reações emocionais', fictional.psychologicalConditions || fictional.personality, undefined),
        makeEntry('publicoVsParticular', 'Comportamentos em público vs em particular', fictional.secrets ? 'Reserva calculada em público; intensidade total e sem máscaras em particular.' : '', undefined, 'Em público mantém postura composta; a sós mostra seu lado cru e verdadeiro.'),
      ];

    case 'comunicacao':
      return [
        makeEntry('formaFalar', 'Forma de falar', fictional.speechStyle, undefined, 'Diálogos diretos, naturais e com subtexto forte.'),
        makeEntry('vocabulario', 'Vocabulário', fictional.speechStyle, pubRefAllowed && publicProfile?.languages.length ? `Idiomas de referência pública: ${publicProfile.languages.join(', ')}` : undefined),
        makeEntry('tomVoz', 'Tom de voz', fictional.speechStyle, undefined, 'Firme, próximo e expressivo conforme a tensão da cena.'),
        makeEntry('ritmoFalas', 'Ritmo das falas', fictional.behaviors, undefined, 'Pausas significativas nos momentos de confronto ou intimidade.'),
        makeEntry('frasesRecorrentes', 'Frases recorrentes', fictional.quirks, undefined, 'Elemento fictício a definir'),
        makeEntry('formalidade', 'Grau de formalidade', fictional.romanceDramaConflictLevel, undefined, 'Equilibrado e adaptável à intimidade com o usuário.'),
        makeEntry('ironiaCarinhoRaiva', 'Ironia, carinho ou raiva', fictional.personality, undefined, 'Ironia afiada na defesa, toque direto no carinho e frieza ou explosão contida na raiva.'),
      ];

    case 'relacoes':
      return [
        makeEntry('relacaoUsuario', 'Relação com o usuário', ans('q-relation', 'relationToUser'), undefined),
        makeEntry('outrosPersonagens', 'Relação com os demais personagens', ans('q-how-met', 'relationships'), undefined),
        makeEntry('aliados', 'Aliados', fictional.relationships, undefined),
        makeEntry('rivais', 'Rivais', fictional.relationships, undefined),
        makeEntry('romance', 'Interesse romântico (quando definido)', ans('q-relation', 'relationToUser'), undefined),
        makeEntry('conflitos', 'Conflitos', ans('q-style', 'romanceDramaConflictLevel'), undefined),
        makeEntry('limitesRelacao', 'Limites de relacionamento', fictional.interpretationRules, undefined),
        makeEntry('historicoInteracoes', 'Histórico de interações', ans('q-how-met', 'relationships'), undefined),
      ];

    case 'funcaoNarrativa':
      return [
        makeEntry('papelHistoria', 'Papel na história', fictional.narrativeRole, undefined),
        makeEntry('objetivoPrincipal', 'Objetivo principal', ans('q-goal', 'goals'), undefined),
        makeEntry('conflitoCentral', 'Conflito central', ans('q-style', 'romanceDramaConflictLevel'), undefined),
        makeEntry('motivacao', 'Motivação', ans('q-goal', 'goals'), undefined),
        makeEntry('arco', 'Arco de desenvolvimento', fictional.storyUniverse ? `Evolução progressiva dentro de ${fictional.storyUniverse}` : '', undefined, 'Transformação gradual das defesas ao longo dos capítulos e escolhas.'),
        makeEntry('possiveisDecisoes', 'Possíveis decisões', fictional.abilities, undefined, 'Escolhas movidas por lealdade, desejo, orgulho ou sobrevivência.'),
        makeEntry('consequencias', 'Consequências de suas escolhas', ans('q-intensity', 'narrativeIntensity'), undefined, 'Impactos emocionais e narrativos permanentes nas relações.'),
        makeEntry('tramaPrincipal', 'Relação com a trama principal', ans('q-universe', 'storyUniverse'), undefined),
      ];

    case 'regrasInterpretacao':
      return [
        makeEntry('comoInterpretar', 'Como interpretar o personagem', fictional.exclusiveInstructions || fictional.interpretationRules, undefined, `Manter coerência total com a personalidade${usesRealName && stageOrNick ? ` e o nome "${resolvedName}" como obra puramente fictícia` : ''}.`),
        makeEntry('manterPersonalidade', 'Como manter sua personalidade', fictional.personality, undefined, 'Respeitar contradições, desejos e forma própria de reagir.'),
        makeEntry('reagirConflitos', 'Como reagir a conflitos', ans('q-style', 'romanceDramaConflictLevel'), undefined, 'Nunca suavizar artificialmente discussões, tensões ou dilemas morais definidos pelo usuário.'),
        makeEntry('falarComOutros', 'Como falar com outros personagens', fictional.speechStyle, undefined, 'Iniciar falas com o nome do personagem e preservar subtexto.'),
        makeEntry('nuncaFaria', 'O que o personagem nunca faria', fictional.interpretationRules, undefined, 'Nunca agir de forma desconectada de suas motivações nem quebrar regras exclusivas definidas pelo usuário.'),
        makeEntry('segredosOcultos', 'Quais informações devem permanecer em segredo', ans('q-secret', 'secrets'), undefined, 'Segredos só devem ser revelados quando a cena e as escolhas do usuário justificarem.'),
        makeEntry('evolucao', 'Quais comportamentos devem evoluir com a história', fictional.narrativeIntensity, undefined, 'Confiança, vulnerabilidade, ressentimento ou alianças evoluem conforme as ações da narrativa.'),
        {
          key: 'respeitoUsuario',
          label: 'Como respeitar a personagem controlada pelo usuário',
          value: 'NUNCA controlar, escrever falas, pensamentos, decisões ou ações da personagem controlada pelo usuário.',
          origin: 'elemento narrativo',
        },
        {
          key: 'avisoFiccao',
          label: 'Separação entre ficção e pessoa real',
          value:
            'Na versão fictícia desta história, os acontecimentos, falas e relações são criados exclusivamente para o enredo e não afirmam fatos sobre qualquer pessoa real.',
          origin: 'elemento narrativo',
        },
      ];
  }
}

export function buildCompleteDossier(params: {
  usesRealName: boolean;
  usageMode: ReferenceUsageMode;
  publicProfile?: PublicFigureProfile;
  fictional: CharacterDeveloperFictionalInput;
  answeredQuestions?: Record<string, string>;
}): CharacterDossierSections {
  return {
    identidade: buildDossierSection({ ...params, section: 'identidade' }),
    aparencia: buildDossierSection({ ...params, section: 'aparencia' }),
    personalidade: buildDossierSection({ ...params, section: 'personalidade' }),
    historiaPassado: buildDossierSection({ ...params, section: 'historiaPassado' }),
    comportamento: buildDossierSection({ ...params, section: 'comportamento' }),
    comunicacao: buildDossierSection({ ...params, section: 'comunicacao' }),
    relacoes: buildDossierSection({ ...params, section: 'relacoes' }),
    funcaoNarrativa: buildDossierSection({ ...params, section: 'funcaoNarrativa' }),
    regrasInterpretacao: buildDossierSection({ ...params, section: 'regrasInterpretacao' }),
  };
}

export function regenerateDossierSection(params: {
  currentDossier: CharacterDossierSections;
  section: DossierSectionKey;
  usesRealName: boolean;
  usageMode: ReferenceUsageMode;
  publicProfile?: PublicFigureProfile;
  fictional: CharacterDeveloperFictionalInput;
  answeredQuestions?: Record<string, string>;
  aiEntries?: Array<{ label: string; value: string; origin?: DossierOriginTag }>;
}): CharacterDossierSections {
  const freshBase = buildDossierSection({
    section: params.section,
    usesRealName: params.usesRealName,
    usageMode: params.usageMode,
    publicProfile: params.publicProfile,
    fictional: params.fictional,
    answeredQuestions: params.answeredQuestions,
  });

  if (params.aiEntries && params.aiEntries.length > 0) {
    const merged = freshBase.map((entry) => {
      const match = params.aiEntries?.find(
        (ai) => ai.label.toLowerCase().trim() === entry.label.toLowerCase().trim() && ai.value.trim(),
      );
      if (!match) return entry;
      // Preserve verified real-person facts if original was referência pública and AI tried to overwrite blindly
      if (entry.origin === 'referência pública') return entry;
      return {
        ...entry,
        value: match.value.trim(),
        origin: match.origin || (entry.origin === 'não definido' ? 'elemento narrativo' : entry.origin),
      };
    });
    return { ...params.currentDossier, [params.section]: merged };
  }

  return {
    ...params.currentDossier,
    [params.section]: freshBase,
  };
}

export function buildCharacterOverviewReport(params: {
  usesRealName: boolean;
  usageMode: ReferenceUsageMode;
  publicProfile?: PublicFigureProfile;
  fictional: CharacterDeveloperFictionalInput;
  dossier?: CharacterDossierSections;
  answeredQuestions?: Record<string, string>;
}): string {
  const { publicProfile, fictional, usesRealName, usageMode } = params;
  const dossier =
    params.dossier ||
    buildCompleteDossier({
      usesRealName,
      usageMode,
      publicProfile,
      fictional,
      answeredQuestions: params.answeredQuestions,
    });

  const valOrMissing = (v: string | undefined, fallback = 'Não definido pelo usuário'): string =>
    v && v.trim() ? v.trim() : fallback;

  const lines: string[] = [];

  lines.push('### Informações públicas da pessoa real');
  if (!publicProfile || publicProfile.verificationStatus === 'unconfirmed') {
    lines.push('- Status: Não confirmado em fontes públicas consultadas (nenhum fato real foi inventado).');
  } else {
    const consultedDate = publicProfile.consultedAt
      ? new Date(publicProfile.consultedAt).toLocaleString('pt-BR')
      : 'Não informado';
    lines.push(`- Nome completo / artístico: ${publicProfile.fullName} (${publicProfile.stageName})`);
    lines.push(`- Dados de nascimento: ${valOrMissing(publicProfile.birthData, 'Não informado')}`);
    lines.push(`- País e cidade de origem: ${valOrMissing(publicProfile.originCountryCity, 'Não informado')}`);
    lines.push(`- Profissão e área: ${valOrMissing(publicProfile.profession, 'Não informado')}`);
    lines.push(`- Grupo / banda / organização: ${valOrMissing(publicProfile.groupOrOrganization, 'Não informado')}`);
    lines.push(
      `- Trabalhos conhecidos: ${publicProfile.knownWorks.length > 0 ? publicProfile.knownWorks.join(', ') : 'Não informado'}`,
    );
    lines.push(
      `- Fontes consultadas: ${
        publicProfile.sources.length > 0
          ? publicProfile.sources.map((s) => `${s.title} (${s.url})`).join(' | ')
          : 'Não informado'
      }`,
    );
    lines.push(`- Data da consulta: ${consultedDate}`);
  }

  lines.push('', '### Informações fictícias do personagem');
  lines.push(`- Nome usado na história: ${resolveCharacterDisplayName({ usesRealName, usageMode, publicProfile, fictional })}`);
  lines.push(`- Apelido: ${valOrMissing(fictional.nickname)}`);
  lines.push(`- Idade fictícia: ${valOrMissing(fictional.fictionalAge, 'Elemento fictício a definir')}`);
  lines.push(`- Aparência fictícia: ${valOrMissing(fictional.appearance)}`);
  lines.push(`- Personalidade: ${valOrMissing(fictional.personality)}`);
  lines.push(`- História e passado: ${valOrMissing(fictional.past || fictional.lifeStory)}`);
  lines.push(`- Relações: ${valOrMissing(fictional.relationships || fictional.relationToUser)}`);
  lines.push(`- Objetivos: ${valOrMissing(fictional.goals)}`);
  lines.push(`- Conflitos e medos: ${valOrMissing([fictional.romanceDramaConflictLevel, fictional.fears].filter(Boolean).join(' · '))}`);
  lines.push(`- Segredos: ${valOrMissing(fictional.secrets, 'Elemento fictício a definir')}`);
  lines.push(`- Forma de falar: ${valOrMissing(fictional.speechStyle)}`);
  lines.push(`- Papel na história: ${valOrMissing(fictional.narrativeRole, 'Elemento fictício a definir')}`);

  lines.push('', '### Elementos narrativos');
  lines.push(`- Universo: ${valOrMissing(fictional.storyUniverse, 'Elemento fictício a definir')}`);
  lines.push(`- Intensidade e tags: ${valOrMissing([fictional.narrativeIntensity, fictional.storyTags].filter(Boolean).join(' | '), 'Não definido pelo usuário')}`);
  lines.push(`- Regras de interpretação: ${valOrMissing(fictional.exclusiveInstructions || fictional.interpretationRules, 'Respeitar personalidade, manter separação ficção/realidade e nunca controlar a personagem do usuário.')}`);

  const undefinedFields: string[] = [];
  for (const sec of DOSSIER_SECTION_META) {
    for (const item of dossier[sec.key]) {
      if (item.origin === 'não definido' || item.value === 'Elemento fictício a definir' || item.value === 'Não definido pelo usuário') {
        undefinedFields.push(`${sec.title} → ${item.label}`);
      }
    }
  }
  lines.push('', '### Campos ainda não definidos');
  if (undefinedFields.length === 0) {
    lines.push('- Todos os campos principais estão preenchidos.');
  } else {
    undefinedFields.forEach((f) => lines.push(`- ${f}: Elemento fictício a definir`));
  }

  return lines.join('\n');
}

function joinDossierSection(entries: DossierFieldEntry[]): string {
  return entries
    .filter((e) => e.origin !== 'não definido' && e.value !== 'Elemento fictício a definir')
    .map((e) => `${e.label}: ${e.value} [${e.origin}]`)
    .join('\n');
}

function mergeDeveloperTags(
  existingTags: Character['tags'] | undefined,
  storyTagsRaw: string | undefined,
): Character['tags'] {
  const base = Array.isArray(existingTags) ? existingTags.map((t) => ({ ...t })) : [];
  const raw = (storyTagsRaw || '').trim();
  if (!raw || raw.toLowerCase() === 'a definir') {
    return base.map((t, idx) => ({ ...t, order: idx }));
  }
  const seen = new Set(base.map((t) => (t.name || '').trim().toLowerCase()));
  const parsedNames = raw
    .split(/[,;\n|]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.toLowerCase() !== 'a definir');

  const now = Date.now();
  for (let i = 0; i < parsedNames.length; i++) {
    const name = parsedNames[i];
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    base.push({
      id: `tag-dev-${now}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      name,
      instruction: `Aplicar o tema/comportamento "${name}" de forma fiel à psicologia deste personagem.`,
      active: true,
      order: base.length,
    });
  }
  return base.map((t, idx) => ({ ...t, order: idx }));
}

export function compileDeveloperToCharacter(params: {
  existingId?: string;
  usesRealName: boolean;
  usageMode: ReferenceUsageMode;
  publicProfile?: PublicFigureProfile;
  fictional: CharacterDeveloperFictionalInput;
  dossier: CharacterDossierSections;
  answeredQuestions?: Record<string, string>;
  color?: string;
  controlMode?: 'ai' | 'user';
  favorite?: boolean;
  existingCreatedAt?: number;
  existingTags?: Character['tags'];
  existingAttachments?: Character['attachments'];
  existingNarrativeRole?: Character['narrativeRole'];
  existingNarratorPriority?: number;
  existingIsSecondary?: boolean;
}): Character {
  const now = Date.now();
  const displayName = resolveCharacterDisplayName(params);
  const { publicProfile, fictional, dossier, usesRealName, usageMode } = params;

  const fictionNotice = usesRealName
    ? 'AVISO DE FICÇÃO: Este personagem utiliza o nome de uma pessoa pública em uma narrativa fictícia. Os acontecimentos, falas, pensamentos, relações e características pertencem exclusivamente à ficção e não afirmam fatos sobre a pessoa real.'
    : 'Personagem fictício inspirado em referência pública; os elementos fictícios pertencem à criação autoral.';

  const mergedTags = mergeDeveloperTags(params.existingTags, fictional.storyTags);
  const mergedAttachments = Array.isArray(params.existingAttachments)
    ? params.existingAttachments.map((a) => ({ ...a }))
    : [];

  return {
    id: params.existingId || `char-dev-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: displayName,
    avatar: publicProfile?.imageUrl || '',
    age: fictional.fictionalAge.trim() || '',
    universe: fictional.storyUniverse.trim() || (usesRealName ? 'Ficção com referência pública' : 'Original'),
    category: usesRealName ? 'Fandom' : 'OC',
    favorite: Boolean(params.favorite),
    nickname: fictional.nickname.trim(),
    characteristics:
      joinDossierSection(dossier.identidade.slice(0, 4)) ||
      fictional.narrativeRole.trim() ||
      publicProfile?.careerTraits ||
      '',
    personality: joinDossierSection(dossier.personalidade) || fictional.personality.trim(),
    physicalDescription: joinDossierSection(dossier.aparencia) || fictional.appearance.trim(),
    behaviors: joinDossierSection(dossier.comportamento) || fictional.behaviors.trim(),
    history: joinDossierSection(dossier.historiaPassado) || fictional.past.trim() || fictional.lifeStory.trim(),
    abilities: fictional.abilities.trim(),
    limits: fictional.weaknesses.trim(),
    relationships: joinDossierSection(dossier.relacoes) || fictional.relationships.trim(),
    secrets: fictional.secrets.trim(),
    speechStyle: joinDossierSection(dossier.comunicacao) || fictional.speechStyle.trim(),
    likes: fictional.likes.trim(),
    dislikes: fictional.dislikes.trim(),
    additionalInfo: `${fictionNotice}\n\nFunção narrativa:\n${joinDossierSection(dossier.funcaoNarrativa)}`,
    relevantConditions: fictional.psychologicalConditions.trim(),
    vicesAndHabits: fictional.quirks.trim(),
    objectivesAndMotivations: fictional.goals.trim(),
    workAndCareer:
      (fictional.workAndCareer || '').trim() ||
      fictional.fictionalProfession.trim() ||
      [publicProfile?.profession, publicProfile?.career].filter(Boolean).join(' · '),
    wealthAndAssets:
      (fictional.wealthAndAssets || '').trim() ||
      [
        publicProfile?.financialInfo || '',
        publicProfile?.businesses && publicProfile.businesses.length > 0
          ? `Negócios: ${publicProfile.businesses.join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
    customPrompt: joinDossierSection(dossier.regrasInterpretacao),
    exclusiveInstructions: [
      fictional.exclusiveInstructions.trim(),
      fictional.interpretationRules.trim(),
      fictionNotice,
    ]
      .filter(Boolean)
      .join('\n\n'),
    color: params.color || CHARACTER_COLOR_PALETTE[0],
    tags: mergedTags,
    attachments: mergedAttachments,
    controlMode: params.controlMode || 'ai',
    narrativeRole: params.existingNarrativeRole,
    narratorPriority: params.existingNarratorPriority,
    isSecondary: params.existingIsSecondary,
    referenceMeta: {
      usesRealName,
      usageMode,
      publicProfile,
      fictionalDraft: fictional,
      dossier,
      answeredQuestions: params.answeredQuestions || {},
      createdAt: params.existingCreatedAt || now,
    },
    updatedAt: now,
  };
}

export function formatDossierForExport(character: Character): string {
  const lines = [
    `ELLY.ia — FICHA DE PERSONAGEM: ${character.name}`,
    `Categoria: ${character.category} | Universo: ${character.universe || 'Livre'}`,
    character.referenceMeta?.usesRealName
      ? 'Aviso: Este personagem utiliza o nome de uma pessoa pública em uma narrativa fictícia. Os elementos abaixo pertencem à ficção e não afirmam fatos sobre a pessoa real.'
      : 'Origem: Personagem fictício autoral.',
    '='.repeat(55),
    '',
  ];

  const dossier = character.referenceMeta?.dossier;
  if (dossier) {
    for (const meta of DOSSIER_SECTION_META) {
      lines.push(`### ${meta.title}`);
      for (const entry of dossier[meta.key]) {
        lines.push(`- ${entry.label}: ${entry.value} [${entry.origin}]`);
      }
      lines.push('');
    }
  } else {
    if (character.physicalDescription) lines.push(`Aparência:\n${character.physicalDescription}\n`);
    if (character.personality) lines.push(`Personalidade:\n${character.personality}\n`);
    if (character.modeOfActing) lines.push(`Modo de agir:\n${character.modeOfActing}\n`);
    if (character.modeOfDressing) lines.push(`Modo de se vestir:\n${character.modeOfDressing}\n`);
    if (character.routineAndHabits) lines.push(`Rotina e hábitos:\n${character.routineAndHabits}\n`);
    if (character.history) lines.push(`História:\n${character.history}\n`);
    if (character.relationships) lines.push(`Relações:\n${character.relationships}\n`);
    if (character.speechStyle) lines.push(`Comunicação:\n${character.speechStyle}\n`);
    if (character.exclusiveInstructions) {
      lines.push(`Instruções exclusivas:\n${character.exclusiveInstructions}\n`);
    }
  }

  return lines.join('\n');
}

export function cloneCharacterForStory(character: Character): Character {
  const pub = character.referenceMeta?.publicProfile;
  return {
    ...character,
    tags: (character.tags || []).map((t) => ({ ...t })),
    attachments: (character.attachments || []).map((a) => ({ ...a })),
    referenceMeta: character.referenceMeta
      ? {
          ...character.referenceMeta,
          publicProfile: pub
            ? {
                ...pub,
                knownWorks: [...(pub.knownWorks || [])],
                languages: [...(pub.languages || [])],
                awards: [...(pub.awards || [])],
                curiosities: [...(pub.curiosities || [])],
                unconfirmedNotes: [...(pub.unconfirmedNotes || [])],
                sources: (pub.sources || []).map((s) => ({ ...s })),
                businesses: pub.businesses ? [...pub.businesses] : undefined,
                family: pub.family ? [...pub.family] : undefined,
                socialCircle: pub.socialCircle ? [...pub.socialCircle] : undefined,
                relationshipsPublic: pub.relationshipsPublic ? [...pub.relationshipsPublic] : undefined,
                exPartners: pub.exPartners ? [...pub.exPartners] : undefined,
                controversies: pub.controversies ? [...pub.controversies] : undefined,
                difficultiesAndTraumas: pub.difficultiesAndTraumas
                  ? [...pub.difficultiesAndTraumas]
                  : undefined,
                addictionsAndRisks: pub.addictionsAndRisks ? [...pub.addictionsAndRisks] : undefined,
                unconfirmedRumors: pub.unconfirmedRumors ? [...pub.unconfirmedRumors] : undefined,
                relatedPeople: pub.relatedPeople
                  ? pub.relatedPeople.map((rp) => ({ ...rp }))
                  : undefined,
              }
            : undefined,
          fictionalDraft: character.referenceMeta.fictionalDraft
            ? { ...character.referenceMeta.fictionalDraft }
            : undefined,
          answeredQuestions: character.referenceMeta.answeredQuestions
            ? { ...character.referenceMeta.answeredQuestions }
            : undefined,
          dossier: character.referenceMeta.dossier
            ? (Object.fromEntries(
                Object.entries(character.referenceMeta.dossier).map(([k, list]) => [
                  k,
                  list.map((entry) => ({ ...entry })),
                ]),
              ) as CharacterDossierSections)
            : undefined,
        }
      : undefined,
  };
}
