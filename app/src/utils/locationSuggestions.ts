import { LocationCategory, LocationSuggestion, StoryLocation } from '../types/elly';

const CATEGORY_PATTERNS: Array<{ pattern: RegExp; category: LocationCategory }> = [
  { pattern: /\b(mans[aã]o|casa|resid[eê]ncia|apartamento|chal[eé])\b/i, category: 'residencia' },
  { pattern: /\b(boate|balada|casa noturna|club[eê])\b/i, category: 'boate' },
  { pattern: /\b(restaurante|bar|caf[eé]|lanchonete)\b/i, category: 'restaurante_bar' },
  { pattern: /\b(hotel|resort|pousada)\b/i, category: 'hotel_resort' },
  { pattern: /\b(hospital|cl[ií]nica|consult[oó]rio)\b/i, category: 'hospital_clinica' },
  { pattern: /\b(empresa|escrit[oó]rio|ag[eê]ncia|sede)\b/i, category: 'empresa' },
  { pattern: /\b(est[uú]dio|ateli[eê]|local de trabalho)\b/i, category: 'estudio_trabalho' },
  { pattern: /\b(escola|universidade|faculdade|campus)\b/i, category: 'escola_universidade' },
  { pattern: /\b(cidade|bairro|regi[aã]o|vilarejo)\b/i, category: 'cidade_regiao' },
];

const INTRO = '(?:novo|nova|um novo|uma nova|na|no|em|para a|para o|entrou na|entrou no|chegou [aà]o?|foi para|est[aá] em)';
const clean = (value: string) => value.replace(/[\n\r]+/g, ' ').replace(/\s+/g, ' ').replace(/^[,.;:!?\s]+|[,.;:!?\s]+$/g, '').trim();
const key = (value: string) => clean(value).toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function sentenceAround(text: string, index: number): string {
  const start = Math.max(text.lastIndexOf('.', index), text.lastIndexOf('!', index), text.lastIndexOf('?', index)) + 1;
  const next = [text.indexOf('.', index), text.indexOf('!', index), text.indexOf('?', index)].filter((value) => value >= 0);
  const end = next.length ? Math.min(...next) + 1 : text.length;
  return clean(text.slice(start, end)).slice(0, 700);
}

function candidateName(raw: string): string {
  return clean(raw)
    .replace(/^(?:o|a|os|as|um|uma|novo|nova)\s+/i, '')
    .replace(/\s+(?:onde|que|quando|e ent[aã]o|foi|era)\b.*$/i, '')
    .slice(0, 100);
}

export function detectLocationSuggestions(
  text: string,
  locations: StoryLocation[] = [],
  suggestions: LocationSuggestion[] = [],
  sourceMessageId?: string,
): LocationSuggestion[] {
  const result: LocationSuggestion[] = [];
  const known = new Set([...locations.map((location) => key(location.name)), ...suggestions.map((suggestion) => key(suggestion.name))]);
  const source = text.trim();
  if (!source) return result;

  for (const { pattern, category } of CATEGORY_PATTERNS) {
    const categoryMatch = source.match(pattern);
    if (!categoryMatch) continue;
    const after = source.slice((categoryMatch.index || 0) + categoryMatch[0].length).match(/^\s+(?:chamado|chamada|de nome|denominado|denominada)?\s*([A-ZÁÀÃÂÉÊÍÓÔÕÚÇ][\wÁÀÃÂÉÊÍÓÔÕÚÇ'’-]*(?:\s+[A-ZÁÀÃÂÉÊÍÓÔÕÚÇ][\wÁÀÃÂÉÊÍÓÔÕÚÇ'’-]*){0,5})/u);
    const name = candidateName(after?.[1] || categoryMatch[0]);
    if (name.length < 3 || known.has(key(name))) continue;
    known.add(key(name));
    result.push({ id: `loc-suggestion-${Date.now()}-${result.length}`, name, category, extractedDescription: sentenceAround(source, categoryMatch.index || 0), sourceMessageId, status: 'pendente', createdAt: Date.now() });
  }

  const explicit = new RegExp(`${INTRO}\\s+(?:o\\s+local\\s+)?([A-ZÁÀÃÂÉÊÍÓÔÕÚÇ][\\wÁÀÃÂÉÊÍÓÔÕÚÇ'’-]*(?:\\s+[A-ZÁÀÃÂÉÊÍÓÔÕÚÇ][\\wÁÀÃÂÉÊÍÓÔÕÚÇ'’-]*){0,4})`, 'giu');
  let match: RegExpExecArray | null;
  while ((match = explicit.exec(source))) {
    const name = candidateName(match[1]);
    if (name.length < 4 || known.has(key(name)) || /^[A-ZÁÀÃÂÉÊÍÓÔÕÚÇ]$/.test(name)) continue;
    const matchedText = match[0] || '';
    if (CATEGORY_PATTERNS.some(({ pattern }) => pattern.test(matchedText))) continue;
    const category = CATEGORY_PATTERNS.find(({ pattern }) => pattern.test(matchedText))?.category || 'outro';
    known.add(key(name));
    result.push({ id: `loc-suggestion-${Date.now()}-${result.length}`, name, category, extractedDescription: sentenceAround(source, match.index), sourceMessageId, status: 'pendente', createdAt: Date.now() });
  }
  return result.slice(0, 5);
}

export function mergeLocationSuggestions(existing: LocationSuggestion[] = [], additions: LocationSuggestion[] = []): LocationSuggestion[] {
  const byName = new Map(existing.map((suggestion) => [key(suggestion.name), suggestion]));
  for (const suggestion of additions) {
    const previous = byName.get(key(suggestion.name));
    if (!previous || previous.status === 'rejeitada') byName.set(key(suggestion.name), suggestion);
  }
  return Array.from(byName.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export function locationFromSuggestion(suggestion: LocationSuggestion): StoryLocation {
  const timestamp = Date.now();
  return {
    id: `loc-${timestamp}-${Math.random().toString(36).slice(2, 7)}`,
    name: suggestion.name,
    category: suggestion.category || 'outro',
    description: suggestion.extractedDescription,
    connectedLocationIds: [],
    links: [],
    knowledge: [],
    referenceImages: [],
    archived: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
