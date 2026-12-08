import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consolidatePartialCharacters,
  splitMaterialIntoChunks,
} from './simplifiedExtractor';

test('splitMaterialIntoChunks splits large documents cleanly with overlap without losing content', () => {
  const paragraphs = Array.from({ length: 40 }, (_, i) => `Parágrafo ${i + 1}: ` + 'conteúdo narrativo '.repeat(30));
  const full = paragraphs.join('\n\n');
  const chunks = splitMaterialIntoChunks(full, 2500, 300);

  assert.equal(chunks.length > 2, true);
  assert.equal(chunks[0].includes('Parágrafo 1:'), true);
  assert.equal(chunks[chunks.length - 1].includes('Parágrafo 40:'), true);
});

test('consolidatePartialCharacters merges repeated character names and aliases without duplicating', () => {
  const merged = consolidatePartialCharacters([
    {
      nome: 'Lee Ji-eun',
      apelido: 'IU',
      papelNaHistoria: 'Intérprete principal',
      controladaPeloUsuario: true,
      detalhes: 'Chegará ao hotel amanhã.',
    },
    {
      nome: 'IU',
      detalhes: 'Mavie sente saudades dela.',
    },
    {
      nome: 'Gabriella',
      papelNaHistoria: 'Secundária',
      detalhes: 'Ficou no quarto com Mavie e a babá.',
    },
  ]);

  assert.equal(merged.length, 2);
  const iu = merged.find((c) => c.nome === 'Lee Ji-eun');
  assert.ok(iu);
  assert.equal(iu.controladaPeloUsuario, true);
  assert.match(iu.detalhes, /Mavie sente saudades/);
});
