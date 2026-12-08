import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_USER_PROFILE } from '../data/presets';
import {
  applySimplifiedConfigMerge,
  buildStoryFromSimplifiedConfig,
  computeSimplifiedConfigDiff,
  createEmptySimplifiedCharacter,
  extractJsonObjectFromAiText,
  normalizeSimplifiedAnalysisJson,
  SIMPLIFIED_TO_CONFIRM,
  SIMPLIFIED_UNINFORMED,
} from './simplifiedStory';

test('normalizeSimplifiedAnalysisJson populates all 14 sections and fills missing fields without inventing', () => {
  const raw = extractJsonObjectFromAiText(`\`\`\`json
  {
    "historiaGeral": {
      "titulo": "Noite de Névoa",
      "sinopse": "Encontro tenso após o acidente.",
      "tom": "Dramático",
      "intensidade": 3,
      "provenance": "Extraída do PDF"
    },
    "universoAmbientacao": {
      "universo": "Original",
      "localInicial": "Hospital Santa Clara",
      "provenance": "Extraída do PDF"
    },
    "personagemControladaUsuario": {
      "characterName": "Clara",
      "note": "Solicitado no prompt adicional"
    },
    "personagens": [
      {
        "nome": "Clara",
        "idade": "27",
        "personalidade": "Determinada e cautelosa",
        "tagsIndividuais": [
          {
            "name": "Defesa silenciosa",
            "description": "Fecha-se ao sentir ameaça",
            "howActs": "Cruza os braços e evita contato visual",
            "whatToAvoid": "Não chorar em público"
          }
        ]
      },
      {
        "nome": "Rafael",
        "papelNaHistoria": "Médico de plantão"
      }
    ],
    "relacoesEntrePersonagens": "Clara e Rafael são ex-noivos que não se falavam há dois anos.",
    "tagsGerais": [
      { "name": "Tensão contida", "instruction": "Ritmo pausado com foco em subtexto" }
    ],
    "historiaAnterior": "O rompimento ocorreu após a carta não entregue.",
    "momentoAtual": {
      "ondeCadaUmEsta": "Corredor da ala B",
      "acaoInicial": "Rafael segura o prontuário de Clara"
    },
    "memoriaInicial": {
      "segredos": "Rafael guardou a carta original"
    },
    "regrasNarrativa": {
      "regrasObrigatorias": "Nunca controlar Clara."
    },
    "informacoesConfirmacao": [
      { "section": "Personagens", "question": "Confirmar profissão atual de Clara?", "provenance": "Inferida pela IA" }
    ]
  }
  \`\`\``);

  const config = normalizeSimplifiedAnalysisJson(raw, {
    sourceFiles: [{ id: 'f1', name: 'historia.pdf', mimeType: 'application/pdf', size: 1200, textContent: 'abc' }],
    pastedPrompt: 'Prompt colado',
    additionalPrompt: 'Clara será controlada por mim.',
    intensity: 3,
    isAdult20: true,
    showWarnings: true,
  });

  assert.equal(config.historiaGeral.titulo, 'Noite de Névoa');
  assert.equal(config.personagens.length, 2);
  assert.equal(config.personagens[0].controlMode, 'user');
  assert.equal(config.personagens[1].personalidade, SIMPLIFIED_UNINFORMED);
  assert.equal(config.personagens[0].tagsIndividuais[0].howActs, 'Cruza os braços e evita contato visual');
  assert.equal(config.momentoAtual.ondeCadaUmEsta, 'Corredor da ala B');
  assert.equal(config.momentoAtual.oQueCadaUmFaz, SIMPLIFIED_TO_CONFIRM);
  assert.equal(config.informacoesConfirmacao.length, 1);

  const story = buildStoryFromSimplifiedConfig({
    config,
    profile: DEFAULT_USER_PROFILE,
  });
  assert.equal(story.kind, 'simplificada');
  assert.equal(story.title, 'Noite de Névoa');
  assert.equal(story.userCharacter, 'Clara');
  assert.equal(story.characters[0].controlMode, 'user');
  assert.match(story.characters[0].tags[0].instruction, /Como age: Cruza os braços/);
  assert.ok(story.memories.some((m) => m.content.includes('Rafael guardou a carta original')));
  assert.ok(story.storyGoldenRules && story.storyGoldenRules.length === 1);
  assert.ok(story.messages.length === 1);
});

test('computeSimplifiedConfigDiff and applySimplifiedConfigMerge preserve user edits during merge', () => {
  const base = normalizeSimplifiedAnalysisJson(
    {
      historiaGeral: { titulo: 'Base', sinopse: 'Sinopse original' },
      personagens: [{ nome: 'Alice', personalidade: 'Calma' }],
      momentoAtual: { acaoInicial: 'Entra no café' },
    },
    {
      sourceFiles: [],
      pastedPrompt: 'x',
      additionalPrompt: '',
      intensity: 2,
      isAdult20: false,
      showWarnings: true,
    },
  );
  // Simulate user editing Alice's age manually
  base.personagens[0].idade = '24 anos';

  const updated = normalizeSimplifiedAnalysisJson(
    {
      historiaGeral: { titulo: 'Base Revisada', sinopse: 'Sinopse atualizada' },
      personagens: [
        { nome: 'Alice', idade: '29', personalidade: 'Calma', profissao: 'Arquiteta' },
        createEmptySimplifiedCharacter(1, { nome: 'Bruno', personalidade: 'Sério' }),
      ],
      momentoAtual: { acaoInicial: 'Entra no café sob chuva' },
    },
    {
      sourceFiles: [],
      pastedPrompt: 'x2',
      additionalPrompt: '',
      intensity: 2,
      isAdult20: false,
      showWarnings: true,
    },
  );

  const diffs = computeSimplifiedConfigDiff(base, updated);
  assert.ok(diffs.some((d) => d.label === 'Título'));
  assert.ok(diffs.some((d) => d.label === 'Quantidade de personagens'));

  const merged = applySimplifiedConfigMerge(base, updated, 'merge');
  assert.equal(merged.historiaGeral.titulo, 'Base'); // Kept existing non-placeholder title
  assert.equal(merged.personagens.length, 2); // Appended Bruno
  assert.equal(merged.personagens[0].idade, '24 anos'); // Kept user edit
  assert.equal(merged.personagens[0].profissao, 'Arquiteta'); // Filled missing placeholder

  const replaced = applySimplifiedConfigMerge(base, updated, 'replace');
  assert.equal(replaced.historiaGeral.titulo, 'Base Revisada');
});
