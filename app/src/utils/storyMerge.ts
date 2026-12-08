import { Character, GoldenRuleItem, Message, ScenePanelState, Story, StoryLocation } from '../types/elly';

function mergeMessages(localMsgs: Message[], serverMsgs: Message[]): Message[] {
  const localById = new Map<string, Message>();
  for (const m of localMsgs) localById.set(m.id, m);

  const serverById = new Map<string, Message>();
  for (const m of serverMsgs) serverById.set(m.id, m);

  // If local explicitly truncated/edited messages (fewer messages and all local IDs exist in server),
  // preserve local list unless server actually gained brand-new messages not in local.
  const serverHasExtraNewer = serverMsgs.some(
    (sm) => !localById.has(sm.id) && (sm.createdAt || 0) >= (localMsgs[localMsgs.length - 1]?.createdAt || 0),
  );
  if (!serverHasExtraNewer && localMsgs.length < serverMsgs.length) {
    const allLocalInServer = localMsgs.every((lm) => serverById.has(lm.id));
    if (allLocalInServer) {
      return localMsgs;
    }
  }

  const orderedIds: string[] = [];
  const seen = new Set<string>();
  const baseOrder = serverMsgs.length >= localMsgs.length ? serverMsgs : localMsgs;
  const secondaryOrder = serverMsgs.length >= localMsgs.length ? localMsgs : serverMsgs;

  for (const m of baseOrder) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      orderedIds.push(m.id);
    }
  }
  for (const m of secondaryOrder) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      orderedIds.push(m.id);
    }
  }

  return orderedIds.map((id) => {
    const lm = localById.get(id);
    const sm = serverById.get(id);
    if (lm && !sm) return lm;
    if (!lm && sm) return sm;
    const lTime = lm!.updatedAt || lm!.createdAt || 0;
    const sTime = sm!.updatedAt || sm!.createdAt || 0;
    return lTime >= sTime ? lm! : sm!;
  });
}

function mergeCharacters(localChars: Character[], serverChars: Character[]): Character[] {
  const localById = new Map(localChars.map((c) => [c.id, c]));
  const serverById = new Map(serverChars.map((c) => [c.id, c]));
  const result: Character[] = [];
  const seen = new Set<string>();

  for (const lc of localChars) {
    seen.add(lc.id);
    const sc = serverById.get(lc.id);
    if (!sc) {
      result.push(lc);
      continue;
    }
    const localNewer = (lc.updatedAt || 0) >= (sc.updatedAt || 0);
    result.push(localNewer ? lc : sc);
  }

  // Keep characters that were created on the server after our local snapshot
  for (const sc of serverChars) {
    if (!seen.has(sc.id) && !localById.has(sc.id)) {
      result.push(sc);
    }
  }

  return result;
}

function mergeLocations(localLocations: StoryLocation[] = [], serverLocations: StoryLocation[] = []): StoryLocation[] {
  const byId = new Map<string, StoryLocation>();
  for (const location of [...serverLocations, ...localLocations]) {
    if (!location?.id) continue;
    const previous = byId.get(location.id);
    if (!previous || (location.updatedAt || 0) >= (previous.updatedAt || 0)) {
      byId.set(location.id, {
        ...previous,
        ...location,
        connectedLocationIds: Array.from(new Set([...(previous?.connectedLocationIds || []), ...(location.connectedLocationIds || [])])),
        links: Array.from(new Map([...(previous?.links || []), ...(location.links || [])].map((item) => [item.id, item])).values()),
        knowledge: Array.from(new Map([...(previous?.knowledge || []), ...(location.knowledge || [])].map((item) => [item.id, item])).values()),
      });
    }
  }
  return Array.from(byId.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

function mergeGoldenRules(
  localRules: Story['chatGoldenRules'] | Story['storyGoldenRules'],
  serverRules: Story['chatGoldenRules'] | Story['storyGoldenRules'],
  deletedIds: string[] = [],
): GoldenRuleItem[] {
  const byId = new Map<string, GoldenRuleItem>();
  for (const rule of [...(serverRules || []), ...(localRules || [])]) {
    if (!rule?.id) continue;
    const previous = byId.get(rule.id);
    if (!previous || (rule.updatedAt || rule.createdAt || 0) >= (previous.updatedAt || previous.createdAt || 0)) {
      byId.set(rule.id, rule);
    }
  }
  const deleted = new Set(deletedIds);
  return Array.from(byId.values())
    .filter((rule) => !deleted.has(rule.id))
    .sort((a, b) => (a.order || 0) - (b.order || 0) || (a.createdAt || 0) - (b.createdAt || 0));
}

export function mergeScenePanels(
  localScene?: ScenePanelState,
  serverScene?: ScenePanelState,
): ScenePanelState | undefined {
  if (!localScene) return serverScene;
  if (!serverScene) return localScene;

  const localIsNewer = (localScene.updatedAt || 0) >= (serverScene.updatedAt || 0);
  const primary = localIsNewer ? localScene : serverScene;
  const fallback = localIsNewer ? serverScene : localScene;

  const mergedConfirmed: Record<string, ScenePanelState['confirmedFields'][string]> = {
    ...(fallback.confirmedFields || {}),
    ...(primary.confirmedFields || {}),
  };

  return {
    ...fallback,
    ...primary,
    location: primary.location?.trim() ? primary.location : fallback.location,
    currentSceneSummary: primary.currentSceneSummary?.trim()
      ? primary.currentSceneSummary
      : fallback.currentSceneSummary,
    presentCharacters:
      primary.presentCharacters.length > 0 || mergedConfirmed.presentCharacters === 'confirmada'
        ? primary.presentCharacters
        : fallback.presentCharacters,
    absentCharacters:
      primary.absentCharacters.length > 0 || mergedConfirmed.presentCharacters === 'confirmada'
        ? primary.absentCharacters
        : fallback.absentCharacters,
    confirmedFields: mergedConfirmed,
    locationId: primary.locationId ?? fallback.locationId,
    environmentId: primary.environmentId ?? fallback.environmentId,
    characterLocations:
      (primary.characterLocations && primary.characterLocations.length > 0)
        ? primary.characterLocations
        : fallback.characterLocations,
    movementHistory:
      Array.from(new Map([...(fallback.movementHistory || []), ...(primary.movementHistory || [])].map((movement) => [
        `${movement.characterId}:${movement.createdAt}:${movement.toLocationId || ''}`,
        movement,
      ])).values()).sort((a, b) => a.createdAt - b.createdAt),
    narratorMode: primary.narratorMode ?? fallback.narratorMode,
    manualNarratorName: primary.manualNarratorName ?? fallback.manualNarratorName,
    lockNarratorForScene: primary.lockNarratorForScene ?? fallback.lockNarratorForScene,
    activeNarratorName: primary.activeNarratorName ?? fallback.activeNarratorName,
    activeInterlocutorName: primary.activeInterlocutorName ?? fallback.activeInterlocutorName,
    updatedAt: Math.max(localScene.updatedAt || 0, serverScene.updatedAt || 0),
  };
}

/**
 * Safely merges a local Story save against a newer server Story on HTTP 409 version conflict,
 * guaranteeing that concurrent saves (e.g. Scene Panel, character instructions, messages,
 * narrator priorities, or settings) never silently erase each other.
 */
export function mergeStoryConflict(
  localStory: Story,
  serverStory: Story,
  preferredSide: 'local' | 'server' = 'local',
): Story {
  const mergedMessages = mergeMessages(localStory.messages || [], serverStory.messages || []);
  const mergedCharacters = mergeCharacters(localStory.characters || [], serverStory.characters || []);
  const mergedScenePanel = mergeScenePanels(localStory.scenePanel, serverStory.scenePanel);
  const mergedLocations = mergeLocations(localStory.locations || [], serverStory.locations || []);
  const deletedChatGoldenRuleIds = Array.from(new Set([
    ...(localStory.deletedChatGoldenRuleIds || []),
    ...(serverStory.deletedChatGoldenRuleIds || []),
  ]));
  const deletedStoryGoldenRuleIds = Array.from(new Set([
    ...(localStory.deletedStoryGoldenRuleIds || []),
    ...(serverStory.deletedStoryGoldenRuleIds || []),
  ]));

  // Merge legacy memories by ID without dropping items, preserving newest record per ID
  const memMap = new Map<string, Story['memories'][number]>();
  for (const m of [...(serverStory.memories || []), ...(localStory.memories || [])]) {
    if (!m || !m.id) continue;
    const prev = memMap.get(m.id);
    if (!prev || (m.createdAt || 0) >= (prev.createdAt || 0)) {
      memMap.set(m.id, m);
    }
  }
  const mergedMemories = Array.from(memMap.values()).sort(
    (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
  );

  const preferred = preferredSide === 'server' ? serverStory : localStory;
  const fallback = preferredSide === 'server' ? localStory : serverStory;

  return {
    ...fallback,
    ...preferred,
    messages: mergedMessages,
    characters: mergedCharacters,
    memories: mergedMemories,
    scenePanel: mergedScenePanel,
    locations: mergedLocations.length > 0 ? mergedLocations : (localStory.locations || serverStory.locations),
    chatGoldenRules: mergeGoldenRules(localStory.chatGoldenRules, serverStory.chatGoldenRules, deletedChatGoldenRuleIds),
    storyGoldenRules: mergeGoldenRules(localStory.storyGoldenRules, serverStory.storyGoldenRules, deletedStoryGoldenRuleIds),
    deletedChatGoldenRuleIds,
    deletedStoryGoldenRuleIds,
    version: serverStory.version || localStory.version || 1,
    updatedAt: Math.max(localStory.updatedAt || 0, serverStory.updatedAt || 0, Date.now()),
  };
}

/**
 * Safely merges a local Character save against a newer server Character on HTTP 409 conflict,
 * never allowing an older snapshot to silently wipe newer server fields, tags, or attachments.
 */
export function mergeCharacterConflict(localChar: Character, serverChar: Character): Character {
  const localIsNewer = (localChar.updatedAt || 0) >= (serverChar.updatedAt || 0);
  const primary = localIsNewer ? localChar : serverChar;
  const fallback = localIsNewer ? serverChar : localChar;

  const tagMap = new Map((fallback.tags || []).map((t) => [t.id, t]));
  for (const t of primary.tags || []) {
    tagMap.set(t.id, t);
  }

  const attMap = new Map((fallback.attachments || []).map((a) => [a.id, a]));
  for (const a of primary.attachments || []) {
    attMap.set(a.id, a);
  }

  return {
    ...fallback,
    ...primary,
    name: primary.name?.trim() ? primary.name : fallback.name,
    personality: primary.personality?.trim() ? primary.personality : fallback.personality,
    history: primary.history?.trim() ? primary.history : fallback.history,
    workAndCareer: primary.workAndCareer?.trim() ? primary.workAndCareer : fallback.workAndCareer,
    wealthAndAssets: primary.wealthAndAssets?.trim() ? primary.wealthAndAssets : fallback.wealthAndAssets,
    relationships: primary.relationships?.trim() ? primary.relationships : fallback.relationships,
    exclusiveInstructions: primary.exclusiveInstructions?.trim()
      ? primary.exclusiveInstructions
      : fallback.exclusiveInstructions,
    tags: Array.from(tagMap.values()),
    attachments: Array.from(attMap.values()),
    version: serverChar.version || localChar.version || 1,
    updatedAt: Math.max(localChar.updatedAt || 0, serverChar.updatedAt || 0, Date.now()),
  };
}
