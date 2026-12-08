import { AttachmentItem, NarrativeIntensity, SimplifiedStoryConfig } from '../src/types/elly';
import {
  extractJsonObjectFromAiText,
  normalizeSimplifiedAnalysisJson,
} from '../src/utils/simplifiedStory';
import { executeAiWithFailover, ProviderCredentialCandidate } from './aiProviders';

export function splitMaterialIntoChunks(
  text: string,
  chunkSize = 13_500,
  overlap = 1_000,
): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < clean.length) {
    let end = Math.min(clean.length, cursor + chunkSize);
    if (end < clean.length) {
      const breakSearchStart = Math.max(cursor + Math.floor(chunkSize * 0.65), cursor);
      const slice = clean.slice(breakSearchStart, end);
      const lastDoubleNewline = slice.lastIndexOf('\n\n');
      const lastNewline = slice.lastIndexOf('\n');
      if (lastDoubleNewline !== -1) {
        end = breakSearchStart + lastDoubleNewline;
      } else if (lastNewline !== -1) {
        end = breakSearchStart + lastNewline;
      }
    }

    const piece = clean.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    cursor = Math.max(cursor + 1, end - overlap);
  }

  return chunks;
}

export interface PartialCharacterNote {
  nome: string;
  apelido?: string;
  papelNaHistoria?: string;
  controladaPeloUsuario?: boolean;
  detalhes: string;
}

export function consolidatePartialCharacters(
  items: PartialCharacterNote[],
): PartialCharacterNote[] {
  const map = new Map<string, PartialCharacterNote>();
  const aliasToKey = new Map<string, string>();

  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  for (const item of items) {
    const cleanName = (item.nome || '').trim();
    if (!cleanName || /^não informado$/i.test(cleanName)) continue;

    const nameKey = norm(cleanName);
    const aliasKey = item.apelido ? norm(item.apelido) : '';

    const matchedKey =
      (map.has(nameKey) ? nameKey : undefined) ||
      aliasToKey.get(nameKey) ||
      (aliasKey ? (map.has(aliasKey) ? aliasKey : aliasToKey.get(aliasKey)) : undefined);

    if (!matchedKey) {
      map.set(nameKey, {
        nome: cleanName,
        apelido: item.apelido?.trim(),
        papelNaHistoria: item.papelNaHistoria?.trim(),
        controladaPeloUsuario: item.controladaPeloUsuario,
        detalhes: item.detalhes.trim(),
      });
      if (aliasKey && aliasKey !== nameKey) {
        aliasToKey.set(aliasKey, nameKey);
      }
    } else {
      const prev = map.get(matchedKey)!;
      const mergedDetails = prev.detalhes.includes(item.detalhes.trim())
        ? prev.detalhes
        : [prev.detalhes, item.detalhes.trim()].filter(Boolean).join(' | ');
      map.set(matchedKey, {
        nome: prev.nome.length >= cleanName.length ? prev.nome : cleanName,
        apelido: prev.apelido || item.apelido?.trim(),
        papelNaHistoria: prev.papelNaHistoria || item.papelNaHistoria?.trim(),
        controladaPeloUsuario: prev.controladaPeloUsuario || item.controladaPeloUsuario,
        detalhes: mergedDetails,
      });
      if (aliasKey && aliasKey !== matchedKey) {
        aliasToKey.set(aliasKey, matchedKey);
      }
    }
  }

  return Array.from(map.values());
}

const SIMPLIFIED_SCHEMA_INSTRUCTION = `Você é o analisador estrutural da funcionalidade "História simplificada" da ELLY.ia.
Sua tarefa é ler TODOS os arquivos enviados, o texto colado e o prompt adicional do usuário e devolver EXCLUSIVAMENTE um JSON válido (sem markdown fora do JSON, sem comentários) seguindo exatamente a estrutura abaixo.

REGRAS CRÍTICAS DE FIDELIDADE (PROIBIDO INVENTAR):
1. NÃO invente informações, acontecimentos, segredos, relações ou traços que não estejam nos arquivos ou nos prompts do usuário.
2. Se uma informação não estiver presente no material, preencha literalmente com "Não informado", "Não definido" ou "A confirmar".
3. Identifique TODOS os personagens presentes OU mencionados no material (principais, secundários, coadjuvantes, familiares, chefes, rivais) sem omitir ninguém.
4. Identifique claramente qual personagem será controlada pelo usuário quando informado nos arquivos ou no prompt adicional.
5. Preserve exatamente o que já aconteceu na história anterior e organize o "momentoAtual" para a narrativa começar sem reiniciar o lore.
6. Para "provenance", use exatamente um dos valores: "Extraída do PDF", "Extraída do prompt", "Informada diretamente pelo usuário", "Inferida pela IA" ou "Ainda não definida".

SCHEMA JSON OBRIGATÓRIO:
{
  "historiaGeral": {
    "titulo": "string",
    "sinopse": "string",
    "tom": "string",
    "estiloNarrativo": "string",
    "intensidade": 1|2|3|4,
    "temasPrincipais": "string",
    "provenance": "Extraída do PDF | Extraída do prompt | Informada diretamente pelo usuário | Inferida pela IA | Ainda não definida"
  },
  "universoAmbientacao": {
    "universo": "string",
    "ambientacao": "string",
    "epoca": "string",
    "localInicial": "string",
    "regrasUniverso": "string",
    "provenance": "..."
  },
  "personagemControladaUsuario": {
    "characterName": "string",
    "note": "string",
    "provenance": "..."
  },
  "personagens": [
    {
      "nome": "string",
      "controladaPeloUsuario": true|false,
      "apelido": "string",
      "idade": "string",
      "pronomes": "string",
      "aparenciaFisica": "string",
      "personalidade": "string",
      "historiaPassado": "string",
      "familia": "string",
      "profissao": "string",
      "trabalhoCarreira": "string",
      "riquezaPatrimonio": "string",
      "caracteristicasPsicologicas": "string",
      "habitos": "string",
      "manias": "string",
      "gostos": "string",
      "aversoes": "string",
      "medos": "string",
      "desejos": "string",
      "objetivos": "string",
      "segredos": "string",
      "habilidades": "string",
      "fraquezas": "string",
      "formaDeFalar": "string",
      "tomDeVoz": "string",
      "comportamento": "string",
      "relacoesComDemais": "string",
      "conflitos": "string",
      "papelNaHistoria": "string",
      "regrasEspecificasInterpretacao": "string",
      "instrucoesExclusivas": "string",
      "tagsIndividuais": [
        {
          "name": "string",
          "description": "string",
          "characterName": "string",
          "howActs": "string",
          "whatThinksFeels": "string",
          "howSpeaks": "string",
          "howOthersReact": "string",
          "whatToAvoid": "string",
          "whenToApply": "string",
          "specificAiRules": "string",
          "provenance": "..."
        }
      ]
    }
  ],
  "relacoesEntrePersonagens": "string",
  "tagsGerais": [
    { "name": "string", "instruction": "string", "isAdult": false, "provenance": "..." }
  ],
  "historiaAnterior": "string",
  "momentoAtual": {
    "ondeCadaUmEsta": "string",
    "oQueCadaUmFaz": "string",
    "acabouDeAcontecer": "string",
    "aconteceuAntes": "string",
    "relacaoNesteMomento": "string",
    "conflitosAtivos": "string",
    "personagensPresentes": "string",
    "oQueCadaSabe": "string",
    "oQueCadaDesconhece": "string",
    "segredosNaoRevelados": "string",
    "climaEmocional": "string",
    "objetivosImediatos": "string",
    "acaoInicial": "string"
  },
  "memoriaInicial": {
    "acontecimentosImportantes": "string",
    "relacoes": "string",
    "promessas": "string",
    "segredos": "string",
    "conflitos": "string",
    "regrasUniverso": "string",
    "caracteristicas": "string",
    "fatosIncontraditorios": "string",
    "infosOcultas": "string"
  },
  "regrasNarrativa": {
    "regrasObrigatorias": "string",
    "regrasPrioritarias": "string",
    "regrasGerais": "string"
  },
  "temasSensiveis": {
    "isAdult20": true|false,
    "avisosConteudo": "string",
    "intensidade": 1|2|3|4,
    "notasSeguranca": "string"
  },
  "informacoesConfirmacao": [
    { "section": "string", "question": "string", "suggestedValue": "string", "provenance": "Inferida pela IA" }
  ]
}`;

export async function analyzeSimplifiedMaterialWithChunking(params: {
  candidates: ProviderCredentialCandidate[];
  files: AttachmentItem[];
  pastedPrompt: string;
  additionalPrompt: string;
  intensity: NarrativeIntensity;
  isAdult20: boolean;
  showWarnings: boolean;
  totalTimeoutMs?: number;
}): Promise<{ config: SimplifiedStoryConfig; usedProvider: string; usedModel: string }> {
  const {
    candidates,
    files,
    pastedPrompt,
    additionalPrompt,
    intensity,
    isAdult20,
    showWarnings,
    totalTimeoutMs = 46_000,
  } = params;

  const materialBlocks: string[] = [];
  if (files.length > 0) {
    materialBlocks.push('=== ARQUIVOS ENVIADOS PELO USUÁRIO ===');
    files.forEach((f, idx) => {
      materialBlocks.push(
        `[Arquivo ${idx + 1}: ${f.name} (${f.mimeType})]\n${f.textContent || '(Arquivo visual/PDF escaneado anexado diretamente)'}`,
      );
    });
  }
  if (pastedPrompt) {
    materialBlocks.push('=== PROMPT PRINCIPAL EM TEXTO COLADO ===', pastedPrompt);
  }
  if (additionalPrompt) {
    materialBlocks.push('=== PROMPT ADICIONAL / INSTRUÇÕES DE INÍCIO ===', additionalPrompt);
  }

  const combinedText = materialBlocks.join('\n\n');
  const visualAttachments = files.filter((f) => Boolean(f.dataUrl));

  // If material fits in single structured pass, run directly
  if (combinedText.length <= 16_000) {
    const res = await executeAiWithFailover({
      candidates,
      systemInstruction: SIMPLIFIED_SCHEMA_INSTRUCTION,
      history: [
        {
          role: 'user',
          content: combinedText,
          attachments: visualAttachments,
        },
      ],
      temperature: 0.2,
      totalTimeoutMs,
    });
    const parsedJson = extractJsonObjectFromAiText(res.text);
    const config = normalizeSimplifiedAnalysisJson(parsedJson, {
      sourceFiles: files,
      pastedPrompt,
      additionalPrompt,
      intensity,
      isAdult20,
      showWarnings,
    });
    return { config, usedProvider: res.provider, usedModel: res.model };
  }

  // Multi-chunk progressive extraction + consolidation for large PDFs / long lore prompts
  const chunks = splitMaterialIntoChunks(combinedText, 12_500, 1_000).slice(0, 6);
  const partialChars: PartialCharacterNote[] = [];
  const partialEvents: string[] = [];
  const partialRules: string[] = [];
  const startedAt = Date.now();

  for (let i = 0; i < chunks.length; i++) {
    const elapsed = Date.now() - startedAt;
    const remaining = totalTimeoutMs - elapsed;
    if (remaining < 16_000) break;

    const chunkSys = `Você está lendo a PARTE ${i + 1} de ${chunks.length} de um material extenso.
Extraia TODOS os personagens (principais, secundários, mencionados) e eventos/regras desta parte em JSON compacto:
{
  "personagens": [
    { "nome": "string", "apelido": "string", "papelNaHistoria": "string", "controladaPeloUsuario": false, "detalhes": "traços, relações, fala, segredos encontrados nesta parte" }
  ],
  "eventos": ["evento ou acontecimento"],
  "regras": ["regra ou diretriz encontrada"]
}`;

    try {
      const chunkRes = await executeAiWithFailover({
        candidates,
        systemInstruction: chunkSys,
        history: [{ role: 'user', content: chunks[i] }],
        temperature: 0.15,
        maxTokens: 1600,
        totalTimeoutMs: Math.min(12_000, remaining - 14_000),
      });
      const json = extractJsonObjectFromAiText(chunkRes.text);
      if (Array.isArray(json.personagens)) {
        for (const p of json.personagens) {
          const obj = p as Record<string, unknown>;
          partialChars.push({
            nome: String(obj.nome || '').trim(),
            apelido: typeof obj.apelido === 'string' ? obj.apelido : undefined,
            papelNaHistoria: typeof obj.papelNaHistoria === 'string' ? obj.papelNaHistoria : undefined,
            controladaPeloUsuario: Boolean(obj.controladaPeloUsuario),
            detalhes: String(obj.detalhes || '').trim(),
          });
        }
      }
      if (Array.isArray(json.eventos)) {
        partialEvents.push(...json.eventos.map((e) => String(e).trim()).filter(Boolean));
      }
      if (Array.isArray(json.regras)) {
        partialRules.push(...json.regras.map((r) => String(r).trim()).filter(Boolean));
      }
    } catch {
      // Keep accumulating from remaining chunks/final pass
    }
  }

  const consolidatedChars = consolidatePartialCharacters(partialChars);
  const synthesisContent = [
    '=== REGISTRO CONSOLIDADO DE PERSONAGENS ENCONTRADOS NO MATERIAL (NÃO OMITIR NENHUM) ===',
    consolidatedChars.length > 0
      ? consolidatedChars
          .map(
            (c) =>
              `- ${c.nome}${c.apelido ? ` (${c.apelido})` : ''}${c.controladaPeloUsuario ? ' [CONTROLADA PELO USUÁRIO]' : ''}${c.papelNaHistoria ? ` · Papel: ${c.papelNaHistoria}` : ''}: ${c.detalhes}`,
          )
          .join('\n')
      : 'Use diretamente os trechos abaixo.',
    partialEvents.length > 0 ? `=== EVENTOS ANTERIORES EXTRAÍDOS ===\n${partialEvents.join('\n- ')}` : '',
    partialRules.length > 0 ? `=== REGRAS EXTRAÍDAS ===\n${partialRules.join('\n- ')}` : '',
    '=== TRECHO INICIAL + FINAL + PROMPT DO USUÁRIO ===',
    chunks[0],
    chunks.length > 1 ? chunks[chunks.length - 1] : '',
    additionalPrompt ? `PROMPT ADICIONAL DO USUÁRIO: ${additionalPrompt}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const finalRemaining = Math.max(12_000, totalTimeoutMs - (Date.now() - startedAt));
  const finalRes = await executeAiWithFailover({
    candidates,
    systemInstruction: SIMPLIFIED_SCHEMA_INSTRUCTION,
    history: [
      {
        role: 'user',
        content: synthesisContent,
        attachments: visualAttachments.slice(0, 3),
      },
    ],
    temperature: 0.2,
    totalTimeoutMs: finalRemaining,
  });

  const parsedFinal = extractJsonObjectFromAiText(finalRes.text);
  const config = normalizeSimplifiedAnalysisJson(parsedFinal, {
    sourceFiles: files,
    pastedPrompt,
    additionalPrompt,
    intensity,
    isAdult20,
    showWarnings,
  });

  return { config, usedProvider: finalRes.provider, usedModel: finalRes.model };
}
