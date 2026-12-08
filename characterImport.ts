import { Character } from '../types/elly';

export type ImportedCharacterFields = Partial<Pick<
  Character,
  | 'name'
  | 'nickname'
  | 'age'
  | 'universe'
  | 'characteristics'
  | 'personality'
  | 'physicalDescription'
  | 'behaviors'
  | 'modeOfActing'
  | 'modeOfDressing'
  | 'routineAndHabits'
  | 'history'
  | 'abilities'
  | 'limits'
  | 'relationships'
  | 'secrets'
  | 'speechStyle'
  | 'likes'
  | 'dislikes'
  | 'relevantConditions'
  | 'vicesAndHabits'
  | 'objectivesAndMotivations'
  | 'workAndCareer'
  | 'wealthAndAssets'
  | 'additionalInfo'
  | 'customPrompt'
  | 'exclusiveInstructions'
>>;

const FIELD_ALIASES: Array<{ field: keyof ImportedCharacterFields; aliases: string[] }> = [
  { field: 'name', aliases: ['nome', 'personagem', 'character'] },
  { field: 'nickname', aliases: ['apelido', 'alcunha', 'codinome'] },
  { field: 'age', aliases: ['idade', 'age'] },
  { field: 'universe', aliases: ['universo', 'fandom', 'origem'] },
  { field: 'characteristics', aliases: ['características', 'caracteristicas', 'traços', 'tracos'] },
  { field: 'personality', aliases: ['personalidade', 'temperamento', 'psicologia'] },
  { field: 'physicalDescription', aliases: ['aparência', 'aparencia', 'descrição física', 'descricao fisica'] },
  { field: 'behaviors', aliases: ['comportamentos', 'maneirismos', 'hábitos', 'habitos'] },
  { field: 'modeOfActing', aliases: ['modo de agir', 'como age', 'comportamento detalhado'] },
  { field: 'modeOfDressing', aliases: ['modo de se vestir', 'modo de vestir', 'vestuário', 'vestuario', 'roupas'] },
  { field: 'routineAndHabits', aliases: ['rotina e hábitos', 'rotina e habitos', 'rotina', 'hábitos diários', 'habitos diarios'] },
  { field: 'history', aliases: ['história', 'historia', 'passado', 'biografia', 'antecedentes'] },
  { field: 'abilities', aliases: ['habilidades', 'poderes', 'competências', 'competencias'] },
  { field: 'limits', aliases: ['limites', 'fraquezas', 'barreiras'] },
  { field: 'relationships', aliases: ['relações', 'relacoes', 'relacionamentos', 'vínculos', 'vinculos'] },
  { field: 'secrets', aliases: ['segredos', 'segredo'] },
  { field: 'speechStyle', aliases: ['fala', 'forma de falar', 'estilo de fala', 'comunicação', 'comunicacao'] },
  { field: 'likes', aliases: ['gosta', 'gostos', 'preferências', 'preferencias'] },
  { field: 'dislikes', aliases: ['não gosta', 'nao gosta', 'aversões', 'aversoes', 'detesta'] },
  { field: 'relevantConditions', aliases: ['condições', 'condicoes', 'saúde', 'saude', 'transtornos', 'fobias'] },
  { field: 'vicesAndHabits', aliases: ['vícios', 'vicios', 'vícios e hábitos', 'vicios e habitos'] },
  { field: 'objectivesAndMotivations', aliases: ['objetivos', 'motivações', 'motivacoes', 'desejos', 'metas'] },
  { field: 'workAndCareer', aliases: ['trabalho', 'profissão', 'profissao', 'carreira'] },
  { field: 'wealthAndAssets', aliases: ['riqueza', 'patrimônio', 'patrimonio', 'bens', 'dinheiro'] },
  { field: 'customPrompt', aliases: ['diretriz', 'prompt', 'instrução de interpretação', 'instrucao de interpretacao'] },
  { field: 'exclusiveInstructions', aliases: ['instruções exclusivas', 'instrucoes exclusivas', 'regras de atuação', 'regras de atuacao'] },
];

function normalizeLabel(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[#:*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findField(label: string): keyof ImportedCharacterFields | undefined {
  const normalized = normalizeLabel(label);
  return FIELD_ALIASES.find(({ aliases }) => aliases.some((alias) => normalized === normalizeLabel(alias) || normalized.startsWith(`${normalizeLabel(alias)} `)))?.field;
}

export function parseCharacterFile(text: string): { fields: ImportedCharacterFields; unmappedText: string } {
  const fields: ImportedCharacterFields = {};
  const unmapped: string[] = [];
  let currentField: keyof ImportedCharacterFields | undefined;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const heading = line.match(/^(?:#{1,6}\s*)?([^:：]{1,70})\s*[:：]\s*(.*)$/);
    const markdownHeading = line.match(/^#{1,6}\s+(.+)$/);
    const label = heading?.[1] || markdownHeading?.[1];
    const field = label ? findField(label) : undefined;
    if (field) {
      currentField = field;
      const value = (heading?.[2] || '').trim();
      if (value) fields[field] = value as never;
      continue;
    }
    const bullet = line.replace(/^[-*•]\s+/, '').trim();
    if (currentField) {
      const previous = String(fields[currentField] || '');
      fields[currentField] = (previous ? `${previous}\n` : '') + bullet as never;
    } else {
      unmapped.push(line);
    }
  }

  if (!fields.name) {
    const firstUseful = lines.find((line) => line.trim() && !/^[-*#]/.test(line.trim()) && !line.includes(':'))?.trim();
    if (firstUseful && firstUseful.length <= 80) fields.name = firstUseful;
  }
  return { fields, unmappedText: unmapped.join('\n').trim() };
}

export function importedFieldEntries(fields: ImportedCharacterFields): Array<[string, string]> {
  return Object.entries(fields).filter(([, value]) => typeof value === 'string' && value.trim()) as Array<[string, string]>;
}
