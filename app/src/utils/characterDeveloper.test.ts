import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOSSIER_SECTION_META,
  buildCharacterOverviewReport,
  buildCompleteDossier,
  cloneCharacterForStory,
  compileDeveloperToCharacter,
  createEmptyFictionalInput,
  detectMissingCharacterFields,
  formatDossierForExport,
  regenerateDossierSection,
  resolveCharacterDisplayName,
} from './characterDeveloper';
import { PublicFigureProfile } from '../types/elly';

const SAMPLE_PUBLIC_PROFILE: PublicFigureProfile = {
  query: 'IU',
  qid: 'Q486333',
  fullName: 'Lee Ji-eun',
  stageName: 'IU',
  birthData: '16/05/1993',
  originCountryCity: 'Seul · Coreia do Sul',
  profession: 'Cantora, compositora, atriz',
  field: 'Música pop, atuação',
  career: 'Artista sul-coreana de carreira consolidada.',
  knownWorks: ['Palette', 'Lilac', 'Hotel del Luna'],
  groupOrOrganization: 'EDAM Entertainment',
  languages: ['Coreano'],
  careerTraits: 'Cantautora versátil',
  artisticStyle: 'K-pop, R&B, balada',
  awards: ['Melon Music Awards'],
  curiosities: ['Estreou em 2008.'],
  imageUrl: 'https://example.com/iu.jpg',
  summary: 'Cantora e atriz sul-coreana.',
  sources: [
    {
      title: 'Wikipedia: IU',
      url: 'https://en.wikipedia.org/wiki/IU_(singer)',
      publisher: 'Wikipedia',
    },
  ],
  consultedAt: '2026-11-24T12:00:00.000Z',
  verificationStatus: 'verified',
  unconfirmedNotes: [],
};

test('resolveCharacterDisplayName preserves real name when usesRealName=true and respects fictional override', () => {
  const fic = createEmptyFictionalInput(SAMPLE_PUBLIC_PROFILE, true);
  assert.equal(
    resolveCharacterDisplayName({
      usesRealName: true,
      usageMode: 'fictional_inspired',
      publicProfile: SAMPLE_PUBLIC_PROFILE,
      fictional: fic,
    }),
    'IU',
  );

  assert.equal(
    resolveCharacterDisplayName({
      usesRealName: false,
      usageMode: 'fictional_celebrity_no_real_name',
      publicProfile: SAMPLE_PUBLIC_PROFILE,
      fictional: { ...fic, name: '' },
    }),
    'Personagem Original',
  );

  assert.equal(
    resolveCharacterDisplayName({
      usesRealName: false,
      usageMode: 'original_reference',
      publicProfile: SAMPLE_PUBLIC_PROFILE,
      fictional: { ...fic, name: 'Sora Han' },
    }),
    'Sora Han',
  );
});

test('detectMissingCharacterFields flags unanswered fields and omits already answered ones', () => {
  const fic = createEmptyFictionalInput(SAMPLE_PUBLIC_PROFILE, true);
  fic.fictionalAge = '26 anos';
  fic.storyUniverse = 'Dark Romance Urbano';
  const missing = detectMissingCharacterFields({
    publicProfile: SAMPLE_PUBLIC_PROFILE,
    fictional: fic,
    answeredQuestions: { 'q-fear': 'Perder sua liberdade artística' },
  });
  assert.equal(missing.some((q) => q.fieldKey === 'fictionalAge'), false);
  assert.equal(missing.some((q) => q.fieldKey === 'storyUniverse'), false);
  assert.equal(missing.some((q) => q.fieldKey === 'fears'), false);
  assert.equal(missing.some((q) => q.fieldKey === 'secrets'), true);
});

test('buildCompleteDossier builds all 9 sections and regenerateDossierSection preserves untouched sections', () => {
  const fic = createEmptyFictionalInput(SAMPLE_PUBLIC_PROFILE, true);
  fic.personality = 'Gentil em público, implacável nas negociações privadas.';
  fic.exclusiveInstructions = 'Nunca quebrar sua postura elegante no palco.';

  const dossier = buildCompleteDossier({
    usesRealName: true,
    usageMode: 'alt_universe',
    publicProfile: SAMPLE_PUBLIC_PROFILE,
    fictional: fic,
  });

  assert.equal(DOSSIER_SECTION_META.length, 9);
  for (const meta of DOSSIER_SECTION_META) {
    assert.ok(Array.isArray(dossier[meta.key]));
    assert.ok(dossier[meta.key].length >= 5);
  }
  assert.equal(dossier.identidade[0].value, 'IU');
  assert.equal(dossier.identidade[0].origin, 'referência pública');

  // Edit another section manually and ensure regenerating 'personalidade' does NOT overwrite it
  dossier.aparencia[0].value = 'Cicatriz discreta no pulso esquerdo (editado manualmente).';
  const regenerated = regenerateDossierSection({
    currentDossier: dossier,
    section: 'personalidade',
    usesRealName: true,
    usageMode: 'alt_universe',
    publicProfile: SAMPLE_PUBLIC_PROFILE,
    fictional: fic,
    aiEntries: [
      {
        label: 'Defeitos',
        value: 'Perfeccionismo extremo que gera noites sem dormir.',
        origin: 'elemento narrativo',
      },
    ],
  });

  assert.equal(
    regenerated.aparencia[0].value,
    'Cicatriz discreta no pulso esquerdo (editado manualmente).',
  );
  assert.equal(
    regenerated.personalidade.find((e) => e.label === 'Defeitos')?.value,
    'Perfeccionismo extremo que gera noites sem dormir.',
  );
});

test('buildCharacterOverviewReport separates real info, fictional info, narrative items, and undefined slots', () => {
  const fic = createEmptyFictionalInput(SAMPLE_PUBLIC_PROFILE, true);
  fic.storyUniverse = 'Fantasia Urbana';
  const report = buildCharacterOverviewReport({
    usesRealName: true,
    usageMode: 'fictional_inspired',
    publicProfile: SAMPLE_PUBLIC_PROFILE,
    fictional: fic,
  });

  assert.match(report, /### Informações públicas da pessoa real/);
  assert.match(report, /Lee Ji-eun/);
  assert.match(report, /https:\/\/en\.wikipedia\.org\/wiki\/IU_\(singer\)/);
  assert.match(report, /### Informações fictícias do personagem/);
  assert.match(report, /### Elementos narrativos/);
  assert.match(report, /Fantasia Urbana/);
  assert.match(report, /### Campos ainda não definidos/);
  assert.match(report, /Elemento fictício a definir/);
});

test('compileDeveloperToCharacter, cloneCharacterForStory, and formatDossierForExport maintain per-story isolation', () => {
  const fic = createEmptyFictionalInput(SAMPLE_PUBLIC_PROFILE, true);
  fic.storyUniverse = 'Thriller Psicológico';
  fic.exclusiveInstructions = 'Falar baixo nos momentos decisivos.';
  const dossier = buildCompleteDossier({
    usesRealName: true,
    usageMode: 'fictional_inspired',
    publicProfile: SAMPLE_PUBLIC_PROFILE,
    fictional: fic,
  });

  const char = compileDeveloperToCharacter({
    usesRealName: true,
    usageMode: 'fictional_inspired',
    publicProfile: SAMPLE_PUBLIC_PROFILE,
    fictional: fic,
    dossier,
    controlMode: 'ai',
  });

  const copyForStoryB = cloneCharacterForStory(char);
  copyForStoryB.personality = 'Alterado somente na história B';
  if (copyForStoryB.referenceMeta?.dossier) {
    copyForStoryB.referenceMeta.dossier.identidade[0].value = 'Codinome B';
  }

  assert.notEqual(char.personality, copyForStoryB.personality);
  assert.equal(char.referenceMeta?.dossier?.identidade[0].value, 'IU');

  const exported = formatDossierForExport(char);
  assert.match(exported, /ELLY\.ia — FICHA DE PERSONAGEM: IU/);
  assert.match(exported, /### Identidade/);
});

test('cloneCharacterForStory deep-clones expanded publicProfile arrays cleanly', () => {
  const fic = createEmptyFictionalInput(SAMPLE_PUBLIC_PROFILE, true);
  const expandedProfile: PublicFigureProfile = {
    ...SAMPLE_PUBLIC_PROFILE,
    businesses: ['EDAM Shares'],
    family: ['Pais (privado)'],
    socialCircle: ['Yoo In-na'],
    relatedPeople: [
      {
        name: 'Yoo In-na',
        relation: 'Amiga próxima',
        isPublicFigure: true,
        qid: 'Q490123',
      },
    ],
  };
  const dossier = buildCompleteDossier({
    usesRealName: true,
    usageMode: 'fictional_inspired',
    publicProfile: expandedProfile,
    fictional: fic,
  });
  const char = compileDeveloperToCharacter({
    usesRealName: true,
    usageMode: 'fictional_inspired',
    publicProfile: expandedProfile,
    fictional: fic,
    dossier,
  });

  const cloned = cloneCharacterForStory(char);
  cloned.referenceMeta?.publicProfile?.family?.push('Irmão');
  cloned.referenceMeta?.publicProfile?.businesses?.push('Marca Nova');
  cloned.referenceMeta?.publicProfile?.socialCircle?.push('Outro');
  if (cloned.referenceMeta?.publicProfile?.relatedPeople?.[0]) {
    cloned.referenceMeta.publicProfile.relatedPeople[0].relation = 'Rival';
  }

  assert.equal(char.referenceMeta?.publicProfile?.family?.length, 1);
  assert.equal(char.referenceMeta?.publicProfile?.businesses?.length, 1);
  assert.equal(char.referenceMeta?.publicProfile?.socialCircle?.length, 1);
  assert.equal(char.referenceMeta?.publicProfile?.relatedPeople?.[0].relation, 'Amiga próxima');
});

