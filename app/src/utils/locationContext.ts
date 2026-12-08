import { ScenePanelState, StoryLocation, Story } from '../types/elly';

export function normalizeLocations(locations?: StoryLocation[]): StoryLocation[] {
  return (locations || []).map((location) => ({
    ...location,
    connectedLocationIds: location.connectedLocationIds || [],
    links: location.links || [],
    knowledge: location.knowledge || [],
    referenceImages: location.referenceImages || [],
    archived: Boolean(location.archived),
  }));
}

export function findLocation(locations: StoryLocation[], id?: string): StoryLocation | undefined {
  return id ? locations.find((location) => location.id === id) : undefined;
}

export function isDescendant(locations: StoryLocation[], candidateId: string, ancestorId: string): boolean {
  let current = locations.find((location) => location.id === candidateId);
  const seen = new Set<string>();
  while (current?.parentLocationId && !seen.has(current.id)) {
    if (current.parentLocationId === ancestorId) return true;
    seen.add(current.id);
    current = locations.find((location) => location.id === current?.parentLocationId);
  }
  return false;
}

export function canSetParent(locations: StoryLocation[], childId: string, parentId?: string): boolean {
  return !parentId || (childId !== parentId && !isDescendant(locations, parentId, childId));
}

export function getLocationAncestors(locations: StoryLocation[], locationId?: string): StoryLocation[] {
  const result: StoryLocation[] = [];
  let current = locations.find((location) => location.id === locationId);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    result.unshift(current);
    seen.add(current.id);
    current = locations.find((location) => location.id === current?.parentLocationId);
  }
  return result;
}

function containsName(location: StoryLocation, text: string): boolean {
  const query = text.trim().toLocaleLowerCase();
  return Boolean(query && location.name.toLocaleLowerCase().includes(query));
}

export function resolveSceneLocation(story: Story, scenePanel: ScenePanelState): StoryLocation | undefined {
  const locations = normalizeLocations(story.locations);
  return findLocation(locations, scenePanel.environmentId) ||
    findLocation(locations, scenePanel.locationId) ||
    locations.find((location) => containsName(location, scenePanel.location) && !location.archived);
}

export function buildSpatialContext(story: Story, scenePanel: ScenePanelState, narratorId?: string): string {
  const locations = normalizeLocations(story.locations).filter((location) => !location.archived);
  if (locations.length === 0) return '';
  const current = resolveSceneLocation(story, scenePanel);
  if (!current) return '';
  const ancestors = getLocationAncestors(locations, current.id);
  const relevant = [...ancestors, current, ...current.connectedLocationIds
    .map((id) => findLocation(locations, id))
    .filter((location): location is StoryLocation => Boolean(location))]
    .filter((location, index, list) => list.findIndex((item) => item.id === location.id) === index);
  const lines: string[] = ['=== GEOGRAFIA NARRATIVA E CONTINUIDADE ESPACIAL ==='];
  lines.push(`Local atual: ${current.name}${current.parentLocationId ? ' (ambiente hierárquico)' : ''}.`);
  for (const location of relevant) {
    const knowledge = narratorId ? location.knowledge.find((item) => item.characterId === narratorId) : undefined;
    const canSeeDetails = !narratorId || knowledge?.knowsExists || knowledge?.hasVisited;
    lines.push(`- ${location.name}${location.id === current.id ? ' [ATUAL]' : ''}${location.id === current.id && scenePanel.environmentId === location.id ? ' [AMBIENTE ATUAL]' : ''}`);
    if (!canSeeDetails) {
      lines.push('  Conhecimento do narrador: não confirmado; não inventar descrição interna nem segredos.');
      continue;
    }
    for (const [label, value] of [
      ['Descrição', location.description], ['Arquitetura', location.architecture], ['Dimensões', location.dimensions],
      ['Decoração e objetos', location.decoration], ['Iluminação', location.lighting], ['Temperatura', location.temperature],
      ['Sons', location.sounds], ['Aromas', location.smells], ['Entradas', location.entries], ['Saídas', location.exits],
    ]) {
      if (value?.trim()) lines.push(`  ${label}: ${value.trim()}`);
    }
    if (location.id === current.id && location.history?.trim()) lines.push(`  História relevante: ${location.history.trim()}`);
    if (location.id === current.id && location.secrets?.trim() && knowledge?.knownSecretIds?.length) {
      lines.push(`  Segredos autorizados ao narrador: ${location.secrets.trim()}`);
    }
  }
  if (scenePanel.characterLocations?.length) {
    lines.push('Posições atuais por ID de personagem:');
    scenePanel.characterLocations.forEach((position) => {
      const location = findLocation(locations, position.environmentId || position.locationId);
      lines.push(`- ${position.characterId}: ${location?.name || position.note || 'posição não confirmada'} (${position.presence})`);
    });
  }
  if (scenePanel.movementHistory?.length) {
    lines.push('Deslocamentos recentes:');
    scenePanel.movementHistory.slice(-8).forEach((movement) => {
      const from = findLocation(locations, movement.fromLocationId)?.name || 'origem não cadastrada';
      const to = findLocation(locations, movement.toLocationId)?.name || 'destino não cadastrado';
      lines.push(`- ${movement.characterId}: ${from} -> ${to}; justificativa: ${movement.reason}`);
    });
  }
  lines.push('Não transportar personagens entre ambientes sem deslocamento, passagem, justificativa narrativa ou informação explícita da autora. Respeitar portas, distância, privacidade, barreiras físicas e possibilidade de ouvir/observar.');
  return lines.join('\n');
}
