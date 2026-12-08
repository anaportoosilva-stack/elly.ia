import { CHARACTER_COLOR_PALETTE } from '../data/presets';
import {
  AttachmentItem,
  BehaviorTag,
  Character,
  GoldenRuleItem,
  MemoryItem,
  NarrativeIntensity,
  ProviderId,
  SimplifiedCharacterSheet,
  SimplifiedCharacterTagDetail,
  SimplifiedGeneralTag,
  SimplifiedProvenance,
  SimplifiedStoryConfig,
  Story,
  UserProfile,
} from '../types/elly';

export const SIMPLIFIED_UNINFORMED = 'Não informado';
export const SIMPLIFIED_UNDEFINED = 'Não definido';
export const SIMPLIFIED_TO_CONFIRM = 'A confirmar';

export function createEmptySimplifiedCharacter(
  index = 0,
  overrides: Partial<SimplifiedCharacterSheet> = {},
): SimplifiedCharacterSheet {
  const id = overrides.id || `schar-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    color: overrides.color || CHARACTER_COLOR_PALETTE[index % CHARACTER_COLOR_PALETTE.length],
    controlMode: overrides.controlMode || 'ai',
    nome: overrides.nome || '',
    apelido: overrides.apelido ?? SIMPLIFIED_UNINFORMED,
    idade: overrides.idade ?? SIMPLIFIED_UNINFORMED,
    pronomes: overrides.pronomes ?? SIMPLIFIED_UNINFORMED,
    aparenciaFisica: overrides.aparenciaFisica ?? SIMPLIFIED_UNINFORMED,
    personalidade: overrides.personalidade ?? SIMPLIFIED_UNINFORMED,
    historiaPassado: overrides.historiaPassado ?? SIMPLIFIED_UNINFORMED,
    familia: overrides.familia ?? SIMPLIFIED_UNINFORMED,
    profissao: overrides.profissao ?? SIMPLIFIED_UNINFORMED,
    trabalhoCarreira: overrides.trabalhoCarreira ?? SIMPLIFIED_UNINFORMED,
    riquezaPatrimonio: overrides.riquezaPatrimonio ?? SIMPLIFIED_UNINFORMED,
    caracteristicasPsicologicas: overrides.caracteristicasPsicologicas ?? SIMPLIFIED_UNINFORMED,
    habitos: overrides.habitos ?? SIMPLIFIED_UNINFORMED,
    manias: overrides.manias ?? SIMPLIFIED_UNINFORMED,
    gostos: overrides.gostos ?? SIMPLIFIED_UNINFORMED,
    aversoes: overrides.aversoes ?? SIMPLIFIED_UNINFORMED,
    medos: overrides.medos ?? SIMPLIFIED_UNINFORMED,
    desejos: overrides.desejos ?? SIMPLIFIED_UNINFORMED,
    objetivos: overrides.objetivos ?? SIMPLIFIED_UNINFORMED,
    segredos: overrides.segredos ?? SIMPLIFIED_UNINFORMED,
    habilidades: overrides.habilidades ?? SIMPLIFIED_UNINFORMED,
    fraquezas: overrides.fraquezas ?? SIMPLIFIED_UNINFORMED,
    formaDeFalar: overrides.formaDeFalar ?? SIMPLIFIED_UNINFORMED,
    tomDeVoz: overrides.tomDeVoz ?? SIMPLIFIED_UNINFORMED,
    comportamento: overrides.comportamento ?? SIMPLIFIED_UNINFORMED,
    relacoesComDemais: overrides.relacoesComDemais ?? SIMPLIFIED_UNINFORMED,
    conflitos: overrides.conflitos ?? SIMPLIFIED_UNINFORMED,
    papelNaHistoria: overrides.papelNaHistoria ?? SIMPLIFIED_UNDEFINED,
    regrasEspecificasInterpretacao: overrides.regrasEspecificasInterpretacao ?? SIMPLIFIED_UNINFORMED,
    instrucoesExclusivas: overrides.instrucoesExclusivas ?? SIMPLIFIED_UNINFORMED,
    tagsIndividuais: overrides.tagsIndividuais || [],
    provenance: overrides.provenance || {},
  };
}

export function createEmptySimplifiedCharTag(
  characterName: string,
  order = 0,
  overrides: Partial<SimplifiedCharacterTagDetail> = {},
): SimplifiedCharacterTagDetail {
  return {
    id: overrides.id || `stag-${Date.now()}-${order}-${Math.random().toString(36).slice(2, 6)}`,
    name: overrides.name || 'Nova tag individual',
    description: overrides.description || '',
    characterName: overrides.characterName || characterName,
    howActs: overrides.howActs || '',
    whatThinksFeels: overrides.whatThinksFeels || '',
    howSpeaks: overrides.howSpeaks || '',
    howOthersReact: overrides.howOthersReact || '',
    whatToAvoid: overrides.whatToAvoid || '',
    whenToApply: overrides.whenToApply || '',
    specificAiRules: overrides.specificAiRules || '',
    active: overrides.active ?? true,
    order: overrides.order ?? order,
    provenance: overrides.provenance || 'Informada diretamente pelo usuário',
  };
}

export function createEmptySimplifiedConfig(params?: {
  sourceFiles?: AttachmentItem[];
  pastedPrompt?: string;
  additionalPrompt?: string;
  intensity?: NarrativeIntensity;
  isAdult20?: boolean;
  showWarnings?: boolean;
}): SimplifiedStoryConfig {
  const files = params?.sourceFiles || [];
  return {
    version: 1,
    pastedPrompt: params?.pastedPrompt || '',
    additionalPrompt: params?.additionalPrompt || '',
    sourceFiles: files,
    historiaGeral: {
      titulo: '',
      sinopse: SIMPLIFIED_UNINFORMED,
      tom: SIMPLIFIED_UNDEFINED,
      estiloNarrativo: SIMPLIFIED_UNDEFINED,
      intensidade: params?.intensity || 2,
      temasPrincipais: SIMPLIFIED_UNINFORMED,
      provenance: 'Ainda não definida',
    },
    universoAmbientacao: {
      universo: SIMPLIFIED_UNINFORMED,
      ambientacao: SIMPLIFIED_UNINFORMED,
      epoca: SIMPLIFIED_UNINFORMED,
      localInicial: SIMPLIFIED_TO_CONFIRM,
      regrasUniverso: SIMPLIFIED_UNINFORMED,
      provenance: 'Ainda não definida',
    },
    personagemControladaUsuario: {
      characterId: '',
      characterName: SIMPLIFIED_TO_CONFIRM,
      note: '',
      provenance: 'Ainda não definida',
    },
    personagens: [],
    relacoesEntrePersonagens: SIMPLIFIED_UNINFORMED,
    tagsGerais: [],
    historiaAnterior: SIMPLIFIED_UNINFORMED,
    momentoAtual: {
      ondeCadaUmEsta: SIMPLIFIED_TO_CONFIRM,
      oQueCadaUmFaz: SIMPLIFIED_TO_CONFIRM,
      acabouDeAcontecer: SIMPLIFIED_UNINFORMED,
      aconteceuAntes: SIMPLIFIED_UNINFORMED,
      relacaoNesteMomento: SIMPLIFIED_UNINFORMED,
      conflitosAtivos: SIMPLIFIED_UNINFORMED,
      personagensPresentes: SIMPLIFIED_TO_CONFIRM,
      oQueCadaSabe: SIMPLIFIED_UNINFORMED,
      oQueCadaDesconhece: SIMPLIFIED_UNINFORMED,
      segredosNaoRevelados: SIMPLIFIED_UNINFORMED,
      climaEmocional: SIMPLIFIED_UNDEFINED,
      objetivosImediatos: SIMPLIFIED_UNINFORMED,
      acaoInicial: SIMPLIFIED_TO_CONFIRM,
    },
    memoriaInicial: {
      acontecimentosImportantes: SIMPLIFIED_UNINFORMED,
      relacoes: SIMPLIFIED_UNINFORMED,
      promessas: SIMPLIFIED_UNINFORMED,
      segredos: SIMPLIFIED_UNINFORMED,
      conflitos: SIMPLIFIED_UNINFORMED,
      regrasUniverso: SIMPLIFIED_UNINFORMED,
      caracteristicas: SIMPLIFIED_UNINFORMED,
      fatosIncontraditorios: SIMPLIFIED_UNINFORMED,
      infosOcultas: SIMPLIFIED_UNINFORMED,
    },
    regrasNarrativa: {
      regrasObrigatorias: '',
      regrasPrioritarias: '',
      regrasGerais: '',
    },
    temasSensiveis: {
      isAdult20: params?.isAdult20 ?? false,
      avisosConteudo: '',
      mostrarAvisos: params?.showWarnings ?? true,
      intensidade: params?.intensity || 2,
      notasSeguranca: '',
    },
    arquivosUtilizados: files.map((f) => ({
      id: f.id,
      name: f.name,
      type: f.mimeType,
      size: f.size,
      extractedChars: (f.textContent || '').length,
    })),
    informacoesConfirmacao: [],
  };
}

function strVal(v: unknown, fallback = SIMPLIFIED_UNINFORMED): string {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (Array.isArray(v)) {
    const joined = v.map((item) => String(item || '').trim()).filter(Boolean).join('; ');
    return joined || fallback;
  }
  return fallback;
}

function normProvenance(v: unknown, fallback: SimplifiedProvenance = 'Extraída do prompt'): SimplifiedProvenance {
  const s = typeof v === 'string' ? v.trim() : '';
  if (
    s === 'Extraída do PDF' ||
    s === 'Extraída do prompt' ||
    s === 'Informada diretamente pelo usuário' ||
    s === 'Inferida pela IA' ||
    s === 'Ainda não definida'
  ) {
    return s;
  }
  return fallback;
}

export function extractJsonObjectFromAiText(rawText: string): Record<string, unknown> {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error('A análise retornou vazia.');
  }
  const codeFenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = codeFenceMatch ? codeFenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Não foi possível interpretar o JSON estruturado da análise.');
  }
  const jsonSlice = candidate
    .slice(firstBrace, lastBrace + 1)
    .replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(jsonSlice) as Record<string, unknown>;
}

export function normalizeSimplifiedAnalysisJson(
  raw: Record<string, unknown>,
  context: {
    sourceFiles: AttachmentItem[];
    pastedPrompt: string;
    additionalPrompt: string;
    intensity: NarrativeIntensity;
    isAdult20: boolean;
    showWarnings: boolean;
  },
): SimplifiedStoryConfig {
  const base = createEmptySimplifiedConfig(context);
  const defaultProv: SimplifiedProvenance =
    context.sourceFiles.some((f) => /\.pdf$/i.test(f.name) || f.mimeType === 'application/pdf')
      ? 'Extraída do PDF'
      : 'Extraída do prompt';

  const hg = (raw.historiaGeral || {}) as Record<string, unknown>;
  const ua = (raw.universoAmbientacao || {}) as Record<string, unknown>;
  const pcu = (raw.personagemControladaUsuario || {}) as Record<string, unknown>;
  const ma = (raw.momentoAtual || {}) as Record<string, unknown>;
  const mi = (raw.memoriaInicial || {}) as Record<string, unknown>;
  const rn = (raw.regrasNarrativa || {}) as Record<string, unknown>;
  const ts = (raw.temasSensiveis || {}) as Record<string, unknown>;

  const rawChars = Array.isArray(raw.personagens) ? raw.personagens : [];
  const personagens: SimplifiedCharacterSheet[] = rawChars.map((item, idx) => {
    const c = (item || {}) as Record<string, unknown>;
    const nome = strVal(c.nome, `Personagem ${idx + 1}`);
    const rawTags = Array.isArray(c.tagsIndividuais) ? c.tagsIndividuais : [];
    const tagsIndividuais: SimplifiedCharacterTagDetail[] = rawTags.map((tItem, tIdx) => {
      const t = (tItem || {}) as Record<string, unknown>;
      return createEmptySimplifiedCharTag(nome, tIdx, {
        name: strVal(t.name || t.nome, `Tag ${tIdx + 1}`),
        description: strVal(t.description || t.descricao, ''),
        characterName: strVal(t.characterName || t.personagemRelacionado, nome),
        howActs: strVal(t.howActs || t.comoAge, ''),
        whatThinksFeels: strVal(t.whatThinksFeels || t.oQuePensaOuSente, ''),
        howSpeaks: strVal(t.howSpeaks || t.comoFala, ''),
        howOthersReact: strVal(t.howOthersReact || t.comoDemaisReagem, ''),
        whatToAvoid: strVal(t.whatToAvoid || t.oQueEvitar, ''),
        whenToApply: strVal(t.whenToApply || t.quandoAplicar, ''),
        specificAiRules: strVal(t.specificAiRules || t.regrasEspecificasIa, ''),
        active: t.active !== false,
        order: tIdx,
        provenance: normProvenance(t.provenance, defaultProv),
      });
    });

    const provMap: Record<string, SimplifiedProvenance> = {};
    if (c.provenance && typeof c.provenance === 'object') {
      for (const [k, v] of Object.entries(c.provenance as Record<string, unknown>)) {
        provMap[k] = normProvenance(v, defaultProv);
      }
    }

    return createEmptySimplifiedCharacter(idx, {
      nome,
      controlMode: c.controlMode === 'user' || c.controladaPeloUsuario === true ? 'user' : 'ai',
      apelido: strVal(c.apelido),
      idade: strVal(c.idade),
      pronomes: strVal(c.pronomes),
      aparenciaFisica: strVal(c.aparenciaFisica),
      personalidade: strVal(c.personalidade),
      historiaPassado: strVal(c.historiaPassado),
      familia: strVal(c.familia),
      profissao: strVal(c.profissao),
      trabalhoCarreira: strVal(c.trabalhoCarreira),
      riquezaPatrimonio: strVal(c.riquezaPatrimonio),
      caracteristicasPsicologicas: strVal(c.caracteristicasPsicologicas),
      habitos: strVal(c.habitos),
      manias: strVal(c.manias),
      gostos: strVal(c.gostos),
      aversoes: strVal(c.aversoes),
      medos: strVal(c.medos),
      desejos: strVal(c.desejos),
      objetivos: strVal(c.objetivos),
      segredos: strVal(c.segredos),
      habilidades: strVal(c.habilidades),
      fraquezas: strVal(c.fraquezas),
      formaDeFalar: strVal(c.formaDeFalar),
      tomDeVoz: strVal(c.tomDeVoz),
      comportamento: strVal(c.comportamento),
      relacoesComDemais: strVal(c.relacoesComDemais),
      conflitos: strVal(c.conflitos),
      papelNaHistoria: strVal(c.papelNaHistoria, SIMPLIFIED_UNDEFINED),
      regrasEspecificasInterpretacao: strVal(c.regrasEspecificasInterpretacao),
      instrucoesExclusivas: strVal(c.instrucoesExclusivas),
      tagsIndividuais,
      provenance: provMap,
    });
  });

  // Auto-resolve user-controlled character link
  const requestedUserName = strVal(pcu.characterName || pcu.nome, '');
  let matchedUserChar =
    personagens.find((p) => p.controlMode === 'user') ||
    (requestedUserName && requestedUserName !== SIMPLIFIED_UNINFORMED
      ? personagens.find((p) => p.nome.toLowerCase() === requestedUserName.toLowerCase())
      : undefined);

  if (matchedUserChar) {
    matchedUserChar.controlMode = 'user';
  }

  const rawGeneralTags = Array.isArray(raw.tagsGerais) ? raw.tagsGerais : [];
  const tagsGerais: SimplifiedGeneralTag[] = rawGeneralTags.map((tItem, idx) => {
    const t = (tItem || {}) as Record<string, unknown>;
    return {
      id: `sgtag-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name: strVal(t.name || t.nome, `Tag geral ${idx + 1}`),
      instruction: strVal(t.instruction || t.instrucao || t.descricao, ''),
      active: t.active !== false,
      order: idx,
      isAdult: Boolean(t.isAdult),
      provenance: normProvenance(t.provenance, defaultProv),
    };
  });

  const rawConfirm = Array.isArray(raw.informacoesConfirmacao) ? raw.informacoesConfirmacao : [];
  const informacoesConfirmacao = rawConfirm
    .map((item, idx) => {
      const q = (item || {}) as Record<string, unknown>;
      const question = strVal(q.question || q.pergunta, '');
      if (!question || question === SIMPLIFIED_UNINFORMED) return null;
      return {
        id: `sconf-${Date.now()}-${idx}`,
        section: strVal(q.section || q.secao, 'Geral'),
        question,
        suggestedValue: strVal(q.suggestedValue || q.sugestao, ''),
        provenance: normProvenance(q.provenance, 'Inferida pela IA'),
        resolved: false,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const intensidadRaw = Number(hg.intensidade || ts.intensidade || context.intensity);
  const safeIntensity = (intensidadRaw >= 1 && intensidadRaw <= 4 ? intensidadRaw : context.intensity) as NarrativeIntensity;

  return {
    ...base,
    historiaGeral: {
      titulo: strVal(hg.titulo, 'História Simplificada'),
      sinopse: strVal(hg.sinopse),
      tom: strVal(hg.tom, SIMPLIFIED_UNDEFINED),
      estiloNarrativo: strVal(hg.estiloNarrativo, 'Cinematográfico em 1ª pessoa'),
      intensidade: safeIntensity,
      temasPrincipais: strVal(hg.temasPrincipais),
      provenance: normProvenance(hg.provenance, defaultProv),
    },
    universoAmbientacao: {
      universo: strVal(ua.universo),
      ambientacao: strVal(ua.ambientacao),
      epoca: strVal(ua.epoca),
      localInicial: strVal(ua.localInicial, SIMPLIFIED_TO_CONFIRM),
      regrasUniverso: strVal(ua.regrasUniverso),
      provenance: normProvenance(ua.provenance, defaultProv),
    },
    personagemControladaUsuario: {
      characterId: matchedUserChar?.id || '',
      characterName: matchedUserChar?.nome || requestedUserName || SIMPLIFIED_TO_CONFIRM,
      note: strVal(pcu.note || pcu.observacao, ''),
      provenance: matchedUserChar ? normProvenance(pcu.provenance, defaultProv) : 'Ainda não definida',
    },
    personagens,
    relacoesEntrePersonagens: strVal(raw.relacoesEntrePersonagens),
    tagsGerais,
    historiaAnterior: strVal(raw.historiaAnterior),
    momentoAtual: {
      ondeCadaUmEsta: strVal(ma.ondeCadaUmEsta, SIMPLIFIED_TO_CONFIRM),
      oQueCadaUmFaz: strVal(ma.oQueCadaUmFaz, SIMPLIFIED_TO_CONFIRM),
      acabouDeAcontecer: strVal(ma.acabouDeAcontecer),
      aconteceuAntes: strVal(ma.aconteceuAntes),
      relacaoNesteMomento: strVal(ma.relacaoNesteMomento),
      conflitosAtivos: strVal(ma.conflitosAtivos),
      personagensPresentes: strVal(ma.personagensPresentes, SIMPLIFIED_TO_CONFIRM),
      oQueCadaSabe: strVal(ma.oQueCadaSabe),
      oQueCadaDesconhece: strVal(ma.oQueCadaDesconhece),
      segredosNaoRevelados: strVal(ma.segredosNaoRevelados),
      climaEmocional: strVal(ma.climaEmocional, SIMPLIFIED_UNDEFINED),
      objetivosImediatos: strVal(ma.objetivosImediatos),
      acaoInicial: strVal(ma.acaoInicial, SIMPLIFIED_TO_CONFIRM),
    },
    memoriaInicial: {
      acontecimentosImportantes: strVal(mi.acontecimentosImportantes),
      relacoes: strVal(mi.relacoes),
      promessas: strVal(mi.promessas),
      segredos: strVal(mi.segredos),
      conflitos: strVal(mi.conflitos),
      regrasUniverso: strVal(mi.regrasUniverso),
      caracteristicas: strVal(mi.caracteristicas),
      fatosIncontraditorios: strVal(mi.fatosIncontraditorios),
      infosOcultas: strVal(mi.infosOcultas),
    },
    regrasNarrativa: {
      regrasObrigatorias: strVal(rn.regrasObrigatorias, ''),
      regrasPrioritarias: strVal(rn.regrasPrioritarias, ''),
      regrasGerais: strVal(rn.regrasGerais, ''),
    },
    temasSensiveis: {
      isAdult20: Boolean(ts.isAdult20 ?? context.isAdult20),
      avisosConteudo: strVal(ts.avisosConteudo, ''),
      mostrarAvisos: context.showWarnings,
      intensidade: safeIntensity,
      notasSeguranca: strVal(ts.notasSeguranca, ''),
    },
    informacoesConfirmacao,
  };
}

export function compileSimplifiedCharTagInstruction(tag: SimplifiedCharacterTagDetail): string {
  const lines = [
    tag.description ? `Descrição: ${tag.description}` : '',
    tag.howActs ? `Como age: ${tag.howActs}` : '',
    tag.whatThinksFeels ? `O que pensa/sente: ${tag.whatThinksFeels}` : '',
    tag.howSpeaks ? `Como fala: ${tag.howSpeaks}` : '',
    tag.howOthersReact ? `Como os demais reagem: ${tag.howOthersReact}` : '',
    tag.whatToAvoid ? `O que evitar: ${tag.whatToAvoid}` : '',
    tag.whenToApply ? `Quando aplicar: ${tag.whenToApply}` : '',
    tag.specificAiRules ? `Regras específicas para a IA: ${tag.specificAiRules}` : '',
  ].filter(Boolean);
  return lines.join(' | ');
}

export function buildStoryFromSimplifiedConfig(params: {
  config: SimplifiedStoryConfig;
  profile: UserProfile;
  existingStory?: Story;
}): Story {
  const { config, profile, existingStory } = params;
  const now = Date.now();

  const existingChars = existingStory?.characters || [];
  const matchedExistingCharIds = new Set<string>();

  const mappedConfigChars: Character[] = config.personagens.map((sc, idx) => {
    const existingMatch = existingChars.find(
      (ec) =>
        (sc.id && ec.id === sc.id) ||
        (sc.nome && ec.name.toLowerCase() === sc.nome.toLowerCase()),
    );
    if (existingMatch) {
      matchedExistingCharIds.add(existingMatch.id);
    }

    const isUserControlled =
      sc.controlMode === 'user' ||
      sc.id === config.personagemControladaUsuario.characterId ||
      (config.personagemControladaUsuario.characterName &&
        sc.nome.toLowerCase() === config.personagemControladaUsuario.characterName.toLowerCase());

    const charTags: BehaviorTag[] = sc.tagsIndividuais.map((t, tIdx) => ({
      id: t.id,
      name: t.name,
      instruction: compileSimplifiedCharTagInstruction(t),
      active: t.active,
      order: t.order ?? tIdx,
    }));

    return {
      ...(existingMatch || {}),
      id: existingMatch?.id || sc.id || `char-simp-${now}-${idx}`,
      name: sc.nome || existingMatch?.name || `Personagem ${idx + 1}`,
      age: sc.idade,
      universe: config.universoAmbientacao.universo,
      category: existingMatch?.category || 'OC',
      favorite: existingMatch?.favorite ?? false,
      nickname: sc.apelido,
      characteristics: [sc.pronomes && `Pronomes: ${sc.pronomes}`, sc.caracteristicasPsicologicas]
        .filter((x) => x && x !== SIMPLIFIED_UNINFORMED)
        .join(' · '),
      personality: sc.personalidade,
      physicalDescription: sc.aparenciaFisica,
      behaviors: [sc.comportamento, sc.manias !== SIMPLIFIED_UNINFORMED ? `Manias: ${sc.manias}` : '']
        .filter((x) => x && x !== SIMPLIFIED_UNINFORMED)
        .join(' · '),
      history: [sc.historiaPassado, sc.familia !== SIMPLIFIED_UNINFORMED ? `Família: ${sc.familia}` : '']
        .filter((x) => x && x !== SIMPLIFIED_UNINFORMED)
        .join(' · '),
      abilities: sc.habilidades,
      limits: [sc.fraquezas, sc.medos !== SIMPLIFIED_UNINFORMED ? `Medos: ${sc.medos}` : '']
        .filter((x) => x && x !== SIMPLIFIED_UNINFORMED)
        .join(' · '),
      relationships: [sc.relacoesComDemais, sc.conflitos !== SIMPLIFIED_UNINFORMED ? `Conflitos: ${sc.conflitos}` : '']
        .filter((x) => x && x !== SIMPLIFIED_UNINFORMED)
        .join(' · '),
      secrets: sc.segredos,
      speechStyle: [sc.formaDeFalar, sc.tomDeVoz !== SIMPLIFIED_UNINFORMED ? `Tom de voz: ${sc.tomDeVoz}` : '']
        .filter((x) => x && x !== SIMPLIFIED_UNINFORMED)
        .join(' · '),
      likes: sc.gostos,
      dislikes: sc.aversoes,
      additionalInfo: [
        sc.profissao !== SIMPLIFIED_UNINFORMED ? `Profissão: ${sc.profissao}` : '',
        sc.papelNaHistoria !== SIMPLIFIED_UNDEFINED ? `Papel: ${sc.papelNaHistoria}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      relevantConditions: sc.caracteristicasPsicologicas,
      vicesAndHabits: sc.habitos,
      objectivesAndMotivations: [sc.objetivos, sc.desejos !== SIMPLIFIED_UNINFORMED ? `Desejos: ${sc.desejos}` : '']
        .filter((x) => x && x !== SIMPLIFIED_UNINFORMED)
        .join(' · '),
      workAndCareer:
        [
          sc.trabalhoCarreira && sc.trabalhoCarreira !== SIMPLIFIED_UNINFORMED ? sc.trabalhoCarreira : '',
          sc.profissao && sc.profissao !== SIMPLIFIED_UNINFORMED && sc.profissao !== sc.trabalhoCarreira
            ? sc.profissao
            : '',
        ]
          .filter(Boolean)
          .join(' · ') || existingMatch?.workAndCareer || '',
      wealthAndAssets:
        (sc.riquezaPatrimonio && sc.riquezaPatrimonio !== SIMPLIFIED_UNINFORMED
          ? sc.riquezaPatrimonio
          : existingMatch?.wealthAndAssets) || '',
      customPrompt: sc.regrasEspecificasInterpretacao,
      exclusiveInstructions: sc.instrucoesExclusivas,
      color: sc.color || existingMatch?.color || CHARACTER_COLOR_PALETTE[idx % CHARACTER_COLOR_PALETTE.length],
      tags: charTags,
      attachments: existingMatch?.attachments || [],
      controlMode: isUserControlled ? 'user' : 'ai',
      narrativeRole: existingMatch?.narrativeRole,
      narratorPriority: existingMatch?.narratorPriority,
      isSecondary: existingMatch?.isSecondary,
      storyRole: sc.papelNaHistoria !== SIMPLIFIED_UNDEFINED ? sc.papelNaHistoria : existingMatch?.storyRole,
      relationToMains: sc.relacoesComDemais !== SIMPLIFIED_UNINFORMED ? sc.relacoesComDemais : existingMatch?.relationToMains,
      updatedAt: now,
    };
  });

  // Preserve secondary or extra characters added later during the chat
  const preservedExtraChars = existingChars.filter((ec) => !matchedExistingCharIds.has(ec.id));
  const characters: Character[] = [...mappedConfigChars, ...preservedExtraChars];

  const storyTags: BehaviorTag[] = config.tagsGerais.map((t, idx) => ({
    id: t.id,
    name: t.name,
    instruction: t.instruction,
    active: t.active,
    order: t.order ?? idx,
    isAdult: t.isAdult,
  }));

  // Preserve existing chat memories and append non-duplicate initial memories
  const memories: MemoryItem[] = existingStory?.memories ? [...existingStory.memories] : [];
  const existingMemNormalized = new Set(
    memories.map((m) => m.content.trim().toLowerCase()),
  );
  const memEntries: Array<[MemoryItem['category'], string, string]> = [
    ['acontecimento', 'Acontecimentos importantes', config.memoriaInicial.acontecimentosImportantes],
    ['relacao', 'Relações', config.memoriaInicial.relacoes],
    ['promessa', 'Promessas', config.memoriaInicial.promessas],
    ['segredo', 'Segredos', config.memoriaInicial.segredos],
    ['conflito', 'Conflitos', config.memoriaInicial.conflitos],
    ['geral', 'Regras do universo', config.memoriaInicial.regrasUniverso],
    ['geral', 'Características permanentes', config.memoriaInicial.caracteristicas],
    ['geral', 'Fatos incontraditórios', config.memoriaInicial.fatosIncontraditorios],
    ['segredo', 'Informações ocultas entre personagens', config.memoriaInicial.infosOcultas],
  ];
  memEntries.forEach(([category, label, value], idx) => {
    if (value && value !== SIMPLIFIED_UNINFORMED && value !== SIMPLIFIED_UNDEFINED && value !== SIMPLIFIED_TO_CONFIRM) {
      const text = `${label}: ${value}`;
      if (!existingMemNormalized.has(text.trim().toLowerCase())) {
        existingMemNormalized.add(text.trim().toLowerCase());
        memories.push({
          id: `smem-${now}-${idx}`,
          category,
          content: text,
          createdAt: now + idx,
        });
      }
    }
  });

  // Preserve existing Story Golden Rules added in chat and merge config rules without duplicating
  const storyGoldenRules: GoldenRuleItem[] = existingStory?.storyGoldenRules
    ? [...existingStory.storyGoldenRules]
    : [];
  const existingStoryRuleTexts = new Set(
    storyGoldenRules.map((r) => r.text.trim().toLowerCase()),
  );
  if (
    config.regrasNarrativa.regrasObrigatorias.trim() &&
    !existingStoryRuleTexts.has(config.regrasNarrativa.regrasObrigatorias.trim().toLowerCase())
  ) {
    storyGoldenRules.push({
      id: `sgr-obr-${now}`,
      scope: 'story',
      text: config.regrasNarrativa.regrasObrigatorias.trim(),
      classification: 'obrigatoria',
      active: true,
      order: storyGoldenRules.length,
      createdAt: now,
      updatedAt: now,
    });
  }
  if (
    config.regrasNarrativa.regrasPrioritarias.trim() &&
    !existingStoryRuleTexts.has(config.regrasNarrativa.regrasPrioritarias.trim().toLowerCase())
  ) {
    storyGoldenRules.push({
      id: `sgr-pri-${now}`,
      scope: 'story',
      text: config.regrasNarrativa.regrasPrioritarias.trim(),
      classification: 'prioritaria',
      active: true,
      order: storyGoldenRules.length,
      createdAt: now,
      updatedAt: now,
    });
  }

  const chatGoldenRules: GoldenRuleItem[] = existingStory?.chatGoldenRules ? [...existingStory.chatGoldenRules] : [];
  if (
    chatGoldenRules.length === 0 &&
    config.regrasNarrativa.regrasGerais.trim()
  ) {
    chatGoldenRules.push({
      id: `cgr-gen-${now}`,
      scope: 'chat',
      text: config.regrasNarrativa.regrasGerais.trim(),
      classification: 'flexivel',
      active: true,
      order: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  const userCharName =
    config.personagemControladaUsuario.characterName &&
    config.personagemControladaUsuario.characterName !== SIMPLIFIED_TO_CONFIRM
      ? config.personagemControladaUsuario.characterName
      : profile.callName || 'Autora';

  const resolvedTitle = config.historiaGeral.titulo.trim() || 'História Simplificada';
  const approvedConfig: SimplifiedStoryConfig = {
    ...config,
    approvedAt: now,
    version: (config.version || 1) + (existingStory ? 1 : 0),
  };

  const provider: ProviderId = existingStory?.provider || profile.defaultProvider || 'gemini';
  const model = existingStory?.model || profile.defaultModel || '';

  const openingLines = [
    `Narrador: *O ponto de partida da história está alinhado ao momento atual configurado.*`,
    config.momentoAtual.ondeCadaUmEsta !== SIMPLIFIED_TO_CONFIRM
      ? `Cenário e posições: ${config.momentoAtual.ondeCadaUmEsta}`
      : '',
    config.momentoAtual.acaoInicial !== SIMPLIFIED_TO_CONFIRM
      ? `Acontecimento imediato: ${config.momentoAtual.acaoInicial}`
      : '',
    'Você já está no momento atual — envie a ação ou fala da sua personagem (ou toque em "Continuar cena") para avançar a narrativa.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const initialMessages =
    existingStory && existingStory.messages.length > 0
      ? existingStory.messages
      : [
          {
            id: `msg-simp-init-${now}`,
            role: 'assistant' as const,
            content: openingLines,
            variations: [openingLines],
            activeVariationIndex: 0,
            createdAt: now,
          },
        ];

  return {
    ...(existingStory || {}),
    id: existingStory?.id || `simp-${now}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'simplificada',
    title: resolvedTitle,
    universe: config.universoAmbientacao.universo || 'Original',
    folder: existingStory?.folder || 'História Simplificada',
    synopsis: config.historiaGeral.sinopse,
    writingMode: config.temasSensiveis.isAdult20 ? 'Conteúdo maduro +20' : existingStory?.writingMode || profile.defaultMode || 'Drama',
    canonSystem: 'Configuração de História Simplificada',
    startingPoint:
      config.momentoAtual.acaoInicial !== SIMPLIFIED_TO_CONFIRM
        ? config.momentoAtual.acaoInicial
        : config.universoAmbientacao.localInicial,
    generalStoryConnections: config.relacoesEntrePersonagens,
    userCharacter: userCharName,
    permanentInstructions: [
      config.historiaAnterior !== SIMPLIFIED_UNINFORMED ? `História anterior: ${config.historiaAnterior}` : '',
      config.additionalPrompt,
    ]
      .filter(Boolean)
      .join('\n\n'),
    essentialRules:
      config.regrasNarrativa.regrasObrigatorias || existingStory?.essentialRules || 'Nunca controlar a personagem do usuário.',
    responseSize: existingStory?.responseSize || profile.defaultResponseSize || 'media',
    perspective: existingStory?.perspective || 'primeira',
    narrativeStyle: config.historiaGeral.estiloNarrativo || profile.narrativeStyle || 'Cinematográfico',
    intensity: config.historiaGeral.intensidade || 2,
    creativeFreedom: config.temasSensiveis.isAdult20 ? 'intensa' : existingStory?.creativeFreedom || 'madura',
    isAdult20: config.temasSensiveis.isAdult20,
    contentWarnings: config.temasSensiveis.mostrarAvisos ? config.temasSensiveis.avisosConteudo : '',
    provider,
    model,
    useDefaultKey: existingStory?.useDefaultKey ?? false,
    creativity: existingStory?.creativity ?? 0.85,
    maxTokensLimit: existingStory?.maxTokensLimit ?? 0,
    detailLevel: existingStory?.detailLevel || 'profundo',
    narratorColor: existingStory?.narratorColor || '#C084FC',
    thoughtColor: existingStory?.thoughtColor || '#D8CCF0',
    tags: storyTags,
    characters,
    memories,
    generalFiles: config.sourceFiles,
    storyGoldenRules,
    chatGoldenRules,
    messages: initialMessages,
    chatMode: existingStory?.chatMode || 'geral',
    chatCustomInstruction: existingStory?.chatCustomInstruction || '',
    chatAmigo: existingStory?.chatAmigo || false,
    simplifiedConfig: approvedConfig,
    archived: existingStory?.archived ?? false,
    favorite: existingStory?.favorite ?? false,
    createdAt: existingStory?.createdAt || now,
    updatedAt: now,
  };
}

export interface SimplifiedDiffEntry {
  section: string;
  label: string;
  currentValue: string;
  nextValue: string;
}

export function computeSimplifiedConfigDiff(
  current: SimplifiedStoryConfig,
  next: SimplifiedStoryConfig,
): SimplifiedDiffEntry[] {
  const diffs: SimplifiedDiffEntry[] = [];
  const check = (section: string, label: string, a: string, b: string) => {
    const cleanA = (a || '').trim();
    const cleanB = (b || '').trim();
    if (cleanA !== cleanB) {
      diffs.push({ section, label, currentValue: cleanA || '—', nextValue: cleanB || '—' });
    }
  };

  check('História Geral', 'Título', current.historiaGeral.titulo, next.historiaGeral.titulo);
  check('História Geral', 'Sinopse', current.historiaGeral.sinopse, next.historiaGeral.sinopse);
  check('Universo', 'Ambientação', current.universoAmbientacao.ambientacao, next.universoAmbientacao.ambientacao);
  check('Universo', 'Local inicial', current.universoAmbientacao.localInicial, next.universoAmbientacao.localInicial);
  check('Personagens', 'Quantidade de personagens', `${current.personagens.length}`, `${next.personagens.length}`);
  check(
    'Personagens',
    'Lista de nomes',
    current.personagens.map((p) => p.nome).join(', '),
    next.personagens.map((p) => p.nome).join(', '),
  );
  check('Relações', 'Relações entre personagens', current.relacoesEntrePersonagens, next.relacoesEntrePersonagens);
  check('Tags Gerais', 'Quantidade de tags gerais', `${current.tagsGerais.length}`, `${next.tagsGerais.length}`);
  check('História Anterior', 'Resumo anterior', current.historiaAnterior, next.historiaAnterior);
  check('Momento Atual', 'Onde cada um está', current.momentoAtual.ondeCadaUmEsta, next.momentoAtual.ondeCadaUmEsta);
  check('Momento Atual', 'Ação inicial', current.momentoAtual.acaoInicial, next.momentoAtual.acaoInicial);
  check('Memória Inicial', 'Segredos', current.memoriaInicial.segredos, next.memoriaInicial.segredos);
  check('Regras', 'Regras obrigatórias', current.regrasNarrativa.regrasObrigatorias, next.regrasNarrativa.regrasObrigatorias);

  return diffs;
}

function isPlaceholderValue(val: string): boolean {
  const trimmed = (val || '').trim();
  return (
    !trimmed ||
    trimmed === SIMPLIFIED_UNINFORMED ||
    trimmed === SIMPLIFIED_UNDEFINED ||
    trimmed === SIMPLIFIED_TO_CONFIRM
  );
}

export function applySimplifiedConfigMerge(
  current: SimplifiedStoryConfig,
  incoming: SimplifiedStoryConfig,
  mode: 'keep' | 'replace' | 'merge',
): SimplifiedStoryConfig {
  if (mode === 'keep') {
    return current;
  }
  if (mode === 'replace') {
    return {
      ...incoming,
      version: (current.version || 1) + 1,
      approvedAt: current.approvedAt,
    };
  }

  // 'merge': keep approved non-placeholder user edits, fill gaps and append new characters/tags
  const pickStr = (curr: string, inc: string) => (!isPlaceholderValue(curr) ? curr : inc);

  const mergedChars = [...current.personagens];
  for (const incChar of incoming.personagens) {
    const existingIdx = mergedChars.findIndex(
      (c) => c.nome.toLowerCase() === incChar.nome.toLowerCase(),
    );
    if (existingIdx === -1) {
      mergedChars.push(incChar);
    } else {
      const currChar = mergedChars[existingIdx];
      const existingTagNames = new Set(currChar.tagsIndividuais.map((t) => t.name.toLowerCase()));
      const newTags = incChar.tagsIndividuais.filter(
        (t) => !existingTagNames.has(t.name.toLowerCase()),
      );
      mergedChars[existingIdx] = {
        ...currChar,
        apelido: pickStr(currChar.apelido, incChar.apelido),
        idade: pickStr(currChar.idade, incChar.idade),
        pronomes: pickStr(currChar.pronomes, incChar.pronomes),
        aparenciaFisica: pickStr(currChar.aparenciaFisica, incChar.aparenciaFisica),
        personalidade: pickStr(currChar.personalidade, incChar.personalidade),
        historiaPassado: pickStr(currChar.historiaPassado, incChar.historiaPassado),
        familia: pickStr(currChar.familia, incChar.familia),
        profissao: pickStr(currChar.profissao, incChar.profissao),
        caracteristicasPsicologicas: pickStr(currChar.caracteristicasPsicologicas, incChar.caracteristicasPsicologicas),
        habitos: pickStr(currChar.habitos, incChar.habitos),
        manias: pickStr(currChar.manias, incChar.manias),
        gostos: pickStr(currChar.gostos, incChar.gostos),
        aversoes: pickStr(currChar.aversoes, incChar.aversoes),
        medos: pickStr(currChar.medos, incChar.medos),
        desejos: pickStr(currChar.desejos, incChar.desejos),
        objetivos: pickStr(currChar.objetivos, incChar.objetivos),
        segredos: pickStr(currChar.segredos, incChar.segredos),
        habilidades: pickStr(currChar.habilidades, incChar.habilidades),
        fraquezas: pickStr(currChar.fraquezas, incChar.fraquezas),
        formaDeFalar: pickStr(currChar.formaDeFalar, incChar.formaDeFalar),
        tomDeVoz: pickStr(currChar.tomDeVoz, incChar.tomDeVoz),
        comportamento: pickStr(currChar.comportamento, incChar.comportamento),
        relacoesComDemais: pickStr(currChar.relacoesComDemais, incChar.relacoesComDemais),
        conflitos: pickStr(currChar.conflitos, incChar.conflitos),
        papelNaHistoria: pickStr(currChar.papelNaHistoria, incChar.papelNaHistoria),
        regrasEspecificasInterpretacao: pickStr(
          currChar.regrasEspecificasInterpretacao,
          incChar.regrasEspecificasInterpretacao,
        ),
        instrucoesExclusivas: pickStr(currChar.instrucoesExclusivas, incChar.instrucoesExclusivas),
        tagsIndividuais: [...currChar.tagsIndividuais, ...newTags],
      };
    }
  }

  const existingGeneralTagNames = new Set(current.tagsGerais.map((t) => t.name.toLowerCase()));
  const appendedGeneralTags = incoming.tagsGerais.filter(
    (t) => !existingGeneralTagNames.has(t.name.toLowerCase()),
  );

  return {
    ...current,
    version: (current.version || 1) + 1,
    sourceFiles: incoming.sourceFiles,
    pastedPrompt: incoming.pastedPrompt || current.pastedPrompt,
    additionalPrompt: incoming.additionalPrompt || current.additionalPrompt,
    historiaGeral: {
      ...current.historiaGeral,
      titulo: pickStr(current.historiaGeral.titulo, incoming.historiaGeral.titulo),
      sinopse: pickStr(current.historiaGeral.sinopse, incoming.historiaGeral.sinopse),
      tom: pickStr(current.historiaGeral.tom, incoming.historiaGeral.tom),
      estiloNarrativo: pickStr(current.historiaGeral.estiloNarrativo, incoming.historiaGeral.estiloNarrativo),
      temasPrincipais: pickStr(current.historiaGeral.temasPrincipais, incoming.historiaGeral.temasPrincipais),
    },
    universoAmbientacao: {
      ...current.universoAmbientacao,
      universo: pickStr(current.universoAmbientacao.universo, incoming.universoAmbientacao.universo),
      ambientacao: pickStr(current.universoAmbientacao.ambientacao, incoming.universoAmbientacao.ambientacao),
      epoca: pickStr(current.universoAmbientacao.epoca, incoming.universoAmbientacao.epoca),
      localInicial: pickStr(current.universoAmbientacao.localInicial, incoming.universoAmbientacao.localInicial),
      regrasUniverso: pickStr(current.universoAmbientacao.regrasUniverso, incoming.universoAmbientacao.regrasUniverso),
    },
    personagens: mergedChars,
    relacoesEntrePersonagens: pickStr(current.relacoesEntrePersonagens, incoming.relacoesEntrePersonagens),
    tagsGerais: [...current.tagsGerais, ...appendedGeneralTags],
    historiaAnterior: pickStr(current.historiaAnterior, incoming.historiaAnterior),
    momentoAtual: {
      ondeCadaUmEsta: pickStr(current.momentoAtual.ondeCadaUmEsta, incoming.momentoAtual.ondeCadaUmEsta),
      oQueCadaUmFaz: pickStr(current.momentoAtual.oQueCadaUmFaz, incoming.momentoAtual.oQueCadaUmFaz),
      acabouDeAcontecer: pickStr(current.momentoAtual.acabouDeAcontecer, incoming.momentoAtual.acabouDeAcontecer),
      aconteceuAntes: pickStr(current.momentoAtual.aconteceuAntes, incoming.momentoAtual.aconteceuAntes),
      relacaoNesteMomento: pickStr(current.momentoAtual.relacaoNesteMomento, incoming.momentoAtual.relacaoNesteMomento),
      conflitosAtivos: pickStr(current.momentoAtual.conflitosAtivos, incoming.momentoAtual.conflitosAtivos),
      personagensPresentes: pickStr(current.momentoAtual.personagensPresentes, incoming.momentoAtual.personagensPresentes),
      oQueCadaSabe: pickStr(current.momentoAtual.oQueCadaSabe, incoming.momentoAtual.oQueCadaSabe),
      oQueCadaDesconhece: pickStr(current.momentoAtual.oQueCadaDesconhece, incoming.momentoAtual.oQueCadaDesconhece),
      segredosNaoRevelados: pickStr(current.momentoAtual.segredosNaoRevelados, incoming.momentoAtual.segredosNaoRevelados),
      climaEmocional: pickStr(current.momentoAtual.climaEmocional, incoming.momentoAtual.climaEmocional),
      objetivosImediatos: pickStr(current.momentoAtual.objetivosImediatos, incoming.momentoAtual.objetivosImediatos),
      acaoInicial: pickStr(current.momentoAtual.acaoInicial, incoming.momentoAtual.acaoInicial),
    },
    memoriaInicial: {
      acontecimentosImportantes: pickStr(
        current.memoriaInicial.acontecimentosImportantes,
        incoming.memoriaInicial.acontecimentosImportantes,
      ),
      relacoes: pickStr(current.memoriaInicial.relacoes, incoming.memoriaInicial.relacoes),
      promessas: pickStr(current.memoriaInicial.promessas, incoming.memoriaInicial.promessas),
      segredos: pickStr(current.memoriaInicial.segredos, incoming.memoriaInicial.segredos),
      conflitos: pickStr(current.memoriaInicial.conflitos, incoming.memoriaInicial.conflitos),
      regrasUniverso: pickStr(current.memoriaInicial.regrasUniverso, incoming.memoriaInicial.regrasUniverso),
      caracteristicas: pickStr(current.memoriaInicial.caracteristicas, incoming.memoriaInicial.caracteristicas),
      fatosIncontraditorios: pickStr(
        current.memoriaInicial.fatosIncontraditorios,
        incoming.memoriaInicial.fatosIncontraditorios,
      ),
      infosOcultas: pickStr(current.memoriaInicial.infosOcultas, incoming.memoriaInicial.infosOcultas),
    },
    arquivosUtilizados: incoming.arquivosUtilizados,
  };
}

export function ensureValidSimplifiedConfig(
  raw: Partial<SimplifiedStoryConfig> | null | undefined,
  fallback?: {
    sourceFiles?: AttachmentItem[];
    pastedPrompt?: string;
    additionalPrompt?: string;
    intensity?: NarrativeIntensity;
    isAdult20?: boolean;
    showWarnings?: boolean;
  },
): SimplifiedStoryConfig {
  const base = createEmptySimplifiedConfig(fallback);
  if (!raw || typeof raw !== 'object') return base;

  const rawPersonagens = Array.isArray(raw.personagens) ? raw.personagens : [];
  const personagens: SimplifiedCharacterSheet[] = rawPersonagens.map((ch, idx) =>
    createEmptySimplifiedCharacter(idx, {
      ...(ch && typeof ch === 'object' ? ch : {}),
      tagsIndividuais: Array.isArray(ch?.tagsIndividuais) ? ch.tagsIndividuais : [],
      provenance: ch?.provenance && typeof ch.provenance === 'object' ? ch.provenance : {},
    }),
  );

  return {
    ...base,
    ...raw,
    sourceFiles: Array.isArray(raw.sourceFiles) ? raw.sourceFiles : base.sourceFiles,
    historiaGeral: {
      ...base.historiaGeral,
      ...(raw.historiaGeral && typeof raw.historiaGeral === 'object' ? raw.historiaGeral : {}),
    },
    universoAmbientacao: {
      ...base.universoAmbientacao,
      ...(raw.universoAmbientacao && typeof raw.universoAmbientacao === 'object'
        ? raw.universoAmbientacao
        : {}),
    },
    personagemControladaUsuario: {
      ...base.personagemControladaUsuario,
      ...(raw.personagemControladaUsuario && typeof raw.personagemControladaUsuario === 'object'
        ? raw.personagemControladaUsuario
        : {}),
    },
    personagens,
    tagsGerais: Array.isArray(raw.tagsGerais) ? raw.tagsGerais : [],
    momentoAtual: {
      ...base.momentoAtual,
      ...(raw.momentoAtual && typeof raw.momentoAtual === 'object' ? raw.momentoAtual : {}),
    },
    memoriaInicial: {
      ...base.memoriaInicial,
      ...(raw.memoriaInicial && typeof raw.memoriaInicial === 'object' ? raw.memoriaInicial : {}),
    },
    regrasNarrativa: {
      ...base.regrasNarrativa,
      ...(raw.regrasNarrativa && typeof raw.regrasNarrativa === 'object' ? raw.regrasNarrativa : {}),
    },
    temasSensiveis: {
      ...base.temasSensiveis,
      ...(raw.temasSensiveis && typeof raw.temasSensiveis === 'object' ? raw.temasSensiveis : {}),
    },
    arquivosUtilizados: Array.isArray(raw.arquivosUtilizados)
      ? raw.arquivosUtilizados
      : base.arquivosUtilizados,
    informacoesConfirmacao: Array.isArray(raw.informacoesConfirmacao)
      ? raw.informacoesConfirmacao
      : [],
  };
}
