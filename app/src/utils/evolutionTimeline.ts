import {
  CharacterEvolutionDimension,
  CharacterEvolutionEntry,
  CharacterEvolutionHistoryEntry,
} from '../types/elly';

export interface EvolutionAspectOption {
  value: CharacterEvolutionDimension;
  label: string;
  shortLabel: string;
  supportsNumericScore: boolean;
  suggestsTargetCharacter: boolean;
  legacy?: boolean;
}

export const EVOLUTION_ASPECT_OPTIONS: EvolutionAspectOption[] = [
  {
    value: 'confianca',
    label: 'Confiança',
    shortLabel: 'Confiança',
    supportsNumericScore: true,
    suggestsTargetCharacter: true,
  },
  {
    value: 'ciume',
    label: 'Ciúme',
    shortLabel: 'Ciúme',
    supportsNumericScore: true,
    suggestsTargetCharacter: true,
  },
  {
    value: 'desejo',
    label: 'Desejo',
    shortLabel: 'Desejo',
    supportsNumericScore: true,
    suggestsTargetCharacter: true,
  },
  {
    value: 'raiva',
    label: 'Raiva',
    shortLabel: 'Raiva',
    supportsNumericScore: true,
    suggestsTargetCharacter: true,
  },
  {
    value: 'afeto',
    label: 'Afeto',
    shortLabel: 'Afeto',
    supportsNumericScore: true,
    suggestsTargetCharacter: true,
  },
  {
    value: 'medo',
    label: 'Medo',
    shortLabel: 'Medo',
    supportsNumericScore: true,
    suggestsTargetCharacter: false,
  },
  {
    value: 'postura',
    label: 'Postura',
    shortLabel: 'Postura',
    supportsNumericScore: false,
    suggestsTargetCharacter: false,
  },
  {
    value: 'vinculo_emocional',
    label: 'Vínculo emocional',
    shortLabel: 'Vínculo',
    supportsNumericScore: true,
    suggestsTargetCharacter: true,
  },
  {
    value: 'relacao',
    label: 'Relação com outro personagem',
    shortLabel: 'Relação',
    supportsNumericScore: true,
    suggestsTargetCharacter: true,
  },
  {
    value: 'segredo',
    label: 'Segredos e revelações',
    shortLabel: 'Segredos',
    supportsNumericScore: false,
    suggestsTargetCharacter: true,
  },
  {
    value: 'emocional',
    label: 'Estado emocional (geral)',
    shortLabel: 'Emocional',
    supportsNumericScore: true,
    suggestsTargetCharacter: false,
    legacy: true,
  },
  {
    value: 'comportamento',
    label: 'Comportamento',
    shortLabel: 'Comportamento',
    supportsNumericScore: false,
    suggestsTargetCharacter: false,
    legacy: true,
  },
  {
    value: 'conhecimento',
    label: 'Conhecimento',
    shortLabel: 'Conhecimento',
    supportsNumericScore: false,
    suggestsTargetCharacter: false,
    legacy: true,
  },
];

const ASPECT_BY_VALUE = new Map<CharacterEvolutionDimension, EvolutionAspectOption>(
  EVOLUTION_ASPECT_OPTIONS.map((opt) => [opt.value, opt]),
);

const VALID_DIMENSIONS = new Set<string>(EVOLUTION_ASPECT_OPTIONS.map((opt) => opt.value));

export function normalizeEvolutionText(value?: string | null): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeEvolutionDimension(raw?: string | null): CharacterEvolutionDimension {
  const norm = normalizeEvolutionText(raw).replace(/\s+/g, '_');
  if (VALID_DIMENSIONS.has(norm)) {
    return norm as CharacterEvolutionDimension;
  }
  if (norm.includes('confian')) return 'confianca';
  if (norm.includes('cium')) return 'ciume';
  if (norm.includes('desej')) return 'desejo';
  if (norm.includes('raiv') || norm.includes('odio') || norm.includes('ira')) return 'raiva';
  if (norm.includes('afet') || norm.includes('carinh') || norm.includes('amor')) return 'afeto';
  if (norm.includes('medo') || norm.includes('temor') || norm.includes('pavor')) return 'medo';
  if (norm.includes('postur') || norm.includes('atitud')) return 'postura';
  if (norm.includes('segred') || norm.includes('revel')) return 'segredo';
  if (norm.includes('vincul') || norm.includes('apego') || /(^|_)lacos?($|_)/.test(norm)) {
    return 'vinculo_emocional';
  }
  if (norm.includes('relac')) return 'relacao';
  if (norm.includes('comport')) return 'comportamento';
  if (norm.includes('conhec')) return 'conhecimento';
  return 'emocional';
}

export function getEvolutionAspectOption(
  dimension: CharacterEvolutionDimension,
): EvolutionAspectOption {
  return (
    ASPECT_BY_VALUE.get(dimension) || {
      value: dimension,
      label: dimension,
      shortLabel: dimension,
      supportsNumericScore: false,
      suggestsTargetCharacter: false,
    }
  );
}

export function getEvolutionAspectLabel(
  dimension: CharacterEvolutionDimension,
  aspectLabel?: string,
): string {
  const cleanCustom = (aspectLabel || '').trim();
  if (cleanCustom) return cleanCustom;
  return getEvolutionAspectOption(dimension).label;
}

export function buildEvolutionCanonicalKey(
  characterName: string,
  dimension: CharacterEvolutionDimension | string,
  targetCharacterName?: string | null,
  aspectLabel?: string | null,
): string {
  const normChar = normalizeEvolutionText(characterName);
  const normDim = normalizeEvolutionDimension(dimension);
  const normTarget = normalizeEvolutionText(targetCharacterName);
  const standardOpt = getEvolutionAspectOption(normDim);
  const normCustomLabel = normalizeEvolutionText(aspectLabel);
  const standardNorms = new Set([
    normDim,
    normalizeEvolutionText(standardOpt.label),
    normalizeEvolutionText(standardOpt.shortLabel),
  ]);

  const customSuffix =
    normCustomLabel && !standardNorms.has(normCustomLabel) ? `::${normCustomLabel}` : '';

  return `${normChar}::${normDim}::${normTarget}${customSuffix}`;
}

export function clampEvolutionScore(value?: number | null): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function findMatchingEvolutionTrack(
  evolutions: CharacterEvolutionEntry[],
  query: {
    characterName: string;
    dimension: CharacterEvolutionDimension | string;
    targetCharacterName?: string;
    aspectLabel?: string;
  },
): CharacterEvolutionEntry | undefined {
  if (!query.characterName.trim()) return undefined;
  const targetKey = buildEvolutionCanonicalKey(
    query.characterName,
    query.dimension,
    query.targetCharacterName,
    query.aspectLabel,
  );
  return evolutions.find(
    (ev) =>
      buildEvolutionCanonicalKey(
        ev.characterName,
        ev.dimension,
        ev.targetCharacterName,
        ev.aspectLabel,
      ) === targetKey,
  );
}

export function getEvolutionHistory(
  entry: CharacterEvolutionEntry,
): CharacterEvolutionHistoryEntry[] {
  if (Array.isArray(entry.history) && entry.history.length > 0) {
    return [...entry.history].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }
  return [
    {
      id: `${entry.id}-initial`,
      evolutionId: entry.id,
      previousValue: undefined,
      newValue: entry.trustScore,
      previousState: entry.previousState,
      newState: entry.newState,
      triggerReason: entry.triggerReason,
      triggerEvent: entry.triggerEvent,
      sceneReference: entry.sceneReference,
      inStoryDate: entry.inStoryDate,
      messageId: entry.messageId,
      source: entry.status === 'inferida' ? 'ai' : 'manual',
      status: entry.status,
      createdAt: entry.createdAt,
    },
  ];
}

export function formatEvolutionValueTrail(entry: CharacterEvolutionEntry): string {
  const history = getEvolutionHistory(entry);
  const numericValues = history
    .map((h) => h.newValue)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  if (numericValues.length >= 2) {
    return numericValues.map((v) => `${v}/100`).join(' → ');
  }
  if (history.length >= 2) {
    return history
      .slice(-4)
      .map((h) => h.newState)
      .join(' → ');
  }
  if (typeof entry.trustScore === 'number') {
    return `${entry.trustScore}/100`;
  }
  return entry.newState;
}
