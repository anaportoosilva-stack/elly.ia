import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  Character,
  CharacterEvolutionEntry,
  GeneralFileItem,
  NarrativeMemoryItem,
  ScenePanelState,
  Story,
  UserProfile,
} from '../src/types/elly';
import {
  buildEvolutionCanonicalKey,
  clampEvolutionScore,
  getEvolutionHistory,
  normalizeEvolutionDimension,
} from '../src/utils/evolutionTimeline';
import {
  DeviceRehydrationPayload,
  RehydrateSummary,
} from '../src/utils/publishVault';
import { mergeCharacterConflict, mergeStoryConflict } from '../src/utils/storyMerge';
import { BACKUPS_DIR } from './db';
import { createVerifiedSqliteBackup, exportUserWorkspaceJson } from './backup';
import {
  reindexStoryNarrativeData,
  reindexUserCharacter,
  reindexUserStory,
} from './globalSearch';
import { saveScenePanelAndSyncStory } from './memoryExtractor';
import {
  saveCharacterSafe,
  saveGeneralFileSafe,
  saveStorySafe,
  withTransaction,
} from './storageSafety';

function storiesDifferMaterially(serverStory: Story, mergedStory: Story): boolean {
  const sMsgs = serverStory.messages || [];
  const mMsgs = mergedStory.messages || [];
  if (mMsgs.length !== sMsgs.length) return true;
  if (
    mMsgs.some((m, i) => {
      const s = sMsgs[i];
      return !s || s.id !== m.id || s.content !== m.content || (s.updatedAt || 0) !== (m.updatedAt || 0);
    })
  ) {
    return true;
  }
  if ((mergedStory.memories || []).length !== (serverStory.memories || []).length) return true;
  if ((mergedStory.characters || []).length !== (serverStory.characters || []).length) return true;
  if (mergedStory.title !== serverStory.title) return true;
  if (mergedStory.synopsis !== serverStory.synopsis) return true;
  if (mergedStory.archived !== serverStory.archived) return true;
  if (mergedStory.favorite !== serverStory.favorite) return true;
  if (
    Number(mergedStory.updatedAt || 0) > Number(serverStory.updatedAt || 0) &&
    JSON.stringify({ ...mergedStory, version: 0, updatedAt: 0 }) !==
      JSON.stringify({ ...serverStory, version: 0, updatedAt: 0 })
  ) {
    return true;
  }
  return false;
}

function charactersDifferMaterially(serverChar: Character, mergedChar: Character): boolean {
  return (
    JSON.stringify({ ...mergedChar, version: 0, updatedAt: 0 }) !==
    JSON.stringify({ ...serverChar, version: 0, updatedAt: 0 })
  );
}

/**
 * Safely reconciles and rehydrates data preserved on the user's device (IndexedDB/localStorage)
 * back into the server's SQLite database after an app republish or container restart.
 * Strictly non-destructive: merges newer/missing items without ever overwriting newer server data.
 */
export function rehydrateWorkspaceFromDevice(
  database: DatabaseSync,
  userId: string,
  payload: Partial<DeviceRehydrationPayload>,
  options: { backupsDir?: string } = {},
): RehydrateSummary {
  const summary: RehydrateSummary = {
    changed: false,
    storiesMerged: 0,
    charactersMerged: 0,
    memoriesMerged: 0,
    evolutionsMerged: 0,
    scenePanelsMerged: 0,
    filesMerged: 0,
    globalMemoriesMerged: 0,
    profileMerged: false,
  };

  if (!payload || typeof payload !== 'object') {
    return summary;
  }

  const tombstones = payload.tombstones || { stories: {}, characters: {} };
  const touchedStoryIds = new Set<string>();
  let backupCreated = false;

  const ensurePreRehydrateBackup = () => {
    if (backupCreated) return;
    backupCreated = true;
    try {
      createVerifiedSqliteBackup(
        database,
        userId,
        'pre-rehydrate',
        options.backupsDir || BACKUPS_DIR,
      );
    } catch {
      // Do not block recovery if backup directory is unavailable in a test
    }
  };

  // 1. Stories (missing OR containing extra messages / newer edits)
  const incomingStories = Array.isArray(payload.stories) ? payload.stories : [];
  for (const rawStory of incomingStories) {
    if (!rawStory || !rawStory.id || !rawStory.title) continue;
    const deviceUpdated = Number(rawStory.updatedAt || rawStory.createdAt || 0);
    const localDelTs = Number(tombstones.stories?.[rawStory.id] || 0);
    if (localDelTs > deviceUpdated) continue;

    const existingRow = database
      .prepare('SELECT data_json, version, updated_at, deleted_at FROM stories WHERE id = ? AND user_id = ?')
      .get(rawStory.id, userId) as
      | { data_json: string; version: number | null; updated_at: number | null; deleted_at: number | null }
      | undefined;

    if (existingRow?.deleted_at && Number(existingRow.deleted_at) >= deviceUpdated) {
      // Respect intentional server-side deletion that happened after the device snapshot
      continue;
    }

    if (!existingRow) {
      ensurePreRehydrateBackup();
      const res = saveStorySafe(database, userId, rawStory, {
        archiveRemovedMessages: false,
        snapshotLabel: 'Restauração automática pós-publicação',
      });
      if (res.ok) {
        reindexUserStory(database, userId, res.record);
        touchedStoryIds.add(res.record.id);
        summary.storiesMerged += 1;
        summary.changed = true;
      }
      continue;
    }

    const serverStory = JSON.parse(existingRow.data_json) as Story;
    const serverIsNewer = Number(existingRow.updated_at || serverStory.updatedAt || 0) > deviceUpdated;
    // Um snapshot local antigo não pode ressuscitar regras ou instruções apagadas/editadas
    // depois. A união de mensagens/memórias/locais continua sendo feita pelo merge.
    const merged = mergeStoryConflict(rawStory, serverStory, serverIsNewer ? 'server' : 'local');
    // Keep whichever side is newer for scalar fields while preserving the union of messages & memories
    const mergedClean: Story =
      serverIsNewer
        ? {
            ...merged,
            title: serverStory.title,
            synopsis: serverStory.synopsis,
            startingPoint: serverStory.startingPoint,
            permanentInstructions: serverStory.permanentInstructions,
            essentialRules: serverStory.essentialRules,
            archived: serverStory.archived,
            favorite: serverStory.favorite,
            updatedAt: Math.max(Number(existingRow.updated_at || 0), deviceUpdated),
          }
        : {
            ...merged,
            updatedAt: Math.max(Number(existingRow.updated_at || 0), deviceUpdated),
          };

    if (storiesDifferMaterially(serverStory, mergedClean)) {
      ensurePreRehydrateBackup();
      const res = saveStorySafe(database, userId, mergedClean, {
        expectedVersion: Number(existingRow.version || 1),
        archiveRemovedMessages: false,
        snapshotLabel: 'Sincronização automática pós-publicação',
      });
      if (res.ok) {
        reindexUserStory(database, userId, res.record);
        touchedStoryIds.add(res.record.id);
        summary.storiesMerged += 1;
        summary.changed = true;
      }
    }
  }

  // 2. Characters (missing OR newer edits)
  const incomingChars = Array.isArray(payload.characters) ? payload.characters : [];
  for (const rawChar of incomingChars) {
    if (!rawChar || !rawChar.id || !rawChar.name) continue;
    const deviceUpdated = Number(rawChar.updatedAt || 0);
    const localDelTs = Number(tombstones.characters?.[rawChar.id] || 0);
    if (localDelTs > deviceUpdated) continue;

    const existingRow = database
      .prepare('SELECT data_json, version, updated_at, deleted_at FROM characters WHERE id = ? AND user_id = ?')
      .get(rawChar.id, userId) as
      | { data_json: string; version: number | null; updated_at: number | null; deleted_at: number | null }
      | undefined;

    if (existingRow?.deleted_at && Number(existingRow.deleted_at) >= deviceUpdated) {
      continue;
    }

    if (!existingRow) {
      ensurePreRehydrateBackup();
      const res = saveCharacterSafe(database, userId, rawChar, {
        snapshotLabel: 'Restauração automática pós-publicação',
      });
      if (res.ok) {
        reindexUserCharacter(database, userId, res.record);
        summary.charactersMerged += 1;
        summary.changed = true;
      }
      continue;
    }

    const serverChar = JSON.parse(existingRow.data_json) as Character;
    const merged = mergeCharacterConflict(rawChar, serverChar);
    if (charactersDifferMaterially(serverChar, merged)) {
      ensurePreRehydrateBackup();
      const res = saveCharacterSafe(database, userId, merged, {
        expectedVersion: Number(existingRow.version || 1),
        snapshotLabel: 'Sincronização automática pós-publicação',
      });
      if (res.ok) {
        reindexUserCharacter(database, userId, res.record);
        summary.charactersMerged += 1;
        summary.changed = true;
      }
    }
  }

  // 3. General files
  const incomingFiles = Array.isArray(payload.generalFiles) ? payload.generalFiles : [];
  for (const gf of incomingFiles) {
    if (!gf || !gf.id || !gf.name) continue;
    const existing = database
      .prepare('SELECT id, deleted_at FROM general_files WHERE id = ? AND user_id = ?')
      .get(gf.id, userId) as { id: string; deleted_at: number | null } | undefined;
    if (existing) continue;
    ensurePreRehydrateBackup();
    const res = saveGeneralFileSafe(database, userId, gf);
    if (res.ok) {
      summary.filesMerged += 1;
      summary.changed = true;
    }
  }

  // 4. Transactional merge for Global Memories, 4D Narrative Memories, Scene Panels, Character Evolutions (+ History) & Profile
  withTransaction(database, () => {
    const incomingGlobal = Array.isArray(payload.globalMemories) ? payload.globalMemories : [];
    for (const gm of incomingGlobal) {
      if (!gm || !gm.content?.trim()) continue;
      const gmId = gm.id || `gmem-${crypto.randomUUID()}`;
      const existing = database
        .prepare(
          `SELECT id FROM global_memories
           WHERE user_id = ? AND deleted_at IS NULL AND (id = ? OR LOWER(TRIM(content)) = LOWER(TRIM(?)))
           LIMIT 1`,
        )
        .get(userId, gmId, gm.content);
      if (!existing) {
        database
          .prepare(
            'INSERT INTO global_memories (id, user_id, content, created_at) VALUES (?, ?, ?, ?)',
          )
          .run(gmId, userId, gm.content.trim(), gm.createdAt || Date.now());
        summary.globalMemoriesMerged += 1;
        summary.changed = true;
      }
    }

    const incomingNarr = Array.isArray(payload.narrativeMemories) ? payload.narrativeMemories : [];
    for (const nm of incomingNarr) {
      if (!nm || !nm.id || !nm.storyId || !nm.content?.trim()) continue;
      const existing = database
        .prepare(
          'SELECT id, updated_at, version, deleted_at, pinned FROM narrative_memories WHERE id = ? AND user_id = ?',
        )
        .get(nm.id, userId) as
        | {
            id: string;
            updated_at: number | null;
            version: number | null;
            deleted_at: number | null;
            pinned: number | null;
          }
        | undefined;

      const devUpdated = Number(nm.updatedAt || nm.createdAt || Date.now());
      const storyDelTs = Number(tombstones.stories?.[nm.storyId] || 0);
      if (storyDelTs > devUpdated) {
        continue;
      }
      if (existing?.deleted_at && Number(existing.deleted_at) >= devUpdated) {
        continue;
      }

      if (!existing) {
        // Deduplicate by story + dimension + normalized content to avoid duplicates across rehydrations
        const sameContent = database
          .prepare(
            `SELECT id FROM narrative_memories
             WHERE user_id = ? AND story_id = ? AND dimension = ? AND deleted_at IS NULL
               AND LOWER(TRIM(content)) = LOWER(TRIM(?))
             LIMIT 1`,
          )
          .get(userId, nm.storyId, nm.dimension || 'geral', nm.content);
        if (sameContent) continue;

        database
          .prepare(
            `INSERT INTO narrative_memories (
              id, story_id, branch_id, user_id, dimension, memory_category, character_name, target_character_name,
              witnesses_json, excluded_characters_json, knowledge_polarity, knowledge_state,
              unresolved, emotional_impact,
              importance, status, pinned, in_story_date, source_message_id, content, tags_json,
              contradictions_json, version, deleted_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          )
          .run(
            nm.id,
            nm.storyId,
            nm.branchId || null,
            userId,
            nm.dimension || 'geral',
            nm.memoryCategory || null,
            nm.characterName || null,
            nm.targetCharacterName || null,
            nm.witnesses && nm.witnesses.length > 0 ? JSON.stringify(nm.witnesses) : null,
            nm.excludedCharacters && nm.excludedCharacters.length > 0
              ? JSON.stringify(nm.excludedCharacters)
              : null,
            nm.knowledgePolarity || null,
            nm.knowledgeState || null,
            nm.unresolved ? 1 : 0,
            nm.emotionalImpact ?? null,
            nm.importance || 'media',
            nm.status || 'confirmada',
            nm.pinned ? 1 : 0,
            nm.inStoryDate || null,
            nm.sourceMessageId || null,
            nm.content.trim(),
            JSON.stringify(nm.tags || []),
            JSON.stringify(nm.contradictions || []),
            nm.version || 1,
            nm.createdAt || devUpdated,
            devUpdated,
          );
        touchedStoryIds.add(nm.storyId);
        summary.memoriesMerged += 1;
        summary.changed = true;
      } else if (devUpdated > Number(existing.updated_at || 0)) {
        database
          .prepare(
            `UPDATE narrative_memories
             SET dimension = ?, memory_category = ?, character_name = ?, target_character_name = ?,
                 witnesses_json = ?, excluded_characters_json = ?, knowledge_polarity = ?, knowledge_state = ?,
                 unresolved = ?, emotional_impact = ?,
                 importance = ?, status = ?, pinned = ?, in_story_date = ?, source_message_id = ?,
                 content = ?, tags_json = ?, contradictions_json = ?, version = ?, deleted_at = NULL, updated_at = ?
             WHERE id = ? AND user_id = ?`,
          )
          .run(
            nm.dimension || 'geral',
            nm.memoryCategory || null,
            nm.characterName || null,
            nm.targetCharacterName || null,
            nm.witnesses && nm.witnesses.length > 0 ? JSON.stringify(nm.witnesses) : null,
            nm.excludedCharacters && nm.excludedCharacters.length > 0
              ? JSON.stringify(nm.excludedCharacters)
              : null,
            nm.knowledgePolarity || null,
            nm.knowledgeState || null,
            nm.unresolved ? 1 : 0,
            nm.emotionalImpact ?? null,
            nm.importance || 'media',
            nm.status || 'confirmada',
            nm.pinned || existing.pinned ? 1 : 0,
            nm.inStoryDate || null,
            nm.sourceMessageId || null,
            nm.content.trim(),
            JSON.stringify(nm.tags || []),
            JSON.stringify(nm.contradictions || []),
            Math.max(Number(existing.version || 1), Number(nm.version || 1)) + 1,
            devUpdated,
            nm.id,
            userId,
          );
        touchedStoryIds.add(nm.storyId);
        summary.memoriesMerged += 1;
        summary.changed = true;
      }
    }

    // Character evolutions (canonical single record + full chronological history merge)
    const incomingEvos = Array.isArray(payload.characterEvolutions)
      ? payload.characterEvolutions
      : [];
    for (const ev of incomingEvos) {
      if (!ev || !ev.storyId || !ev.characterName || !ev.newState) continue;
      const normDim = normalizeEvolutionDimension(ev.dimension || 'emocional');
      const canonicalKey = buildEvolutionCanonicalKey(
        ev.characterName,
        normDim,
        ev.targetCharacterName,
        ev.aspectLabel,
      );
      const existing = database
        .prepare(
          `SELECT id, updated_at, created_at FROM character_evolutions
           WHERE user_id = ? AND story_id = ? AND canonical_key = ? AND deleted_at IS NULL
           LIMIT 1`,
        )
        .get(userId, ev.storyId, canonicalKey) as
        | { id: string; updated_at: number | null; created_at: number | null }
        | undefined;

      const targetEvoId = existing?.id || ev.id || `cevo-${crypto.randomUUID()}`;
      const evoUpdatedAt = Number(ev.updatedAt || ev.createdAt || Date.now());
      const storyDelTs = Number(tombstones.stories?.[ev.storyId] || 0);
      if (storyDelTs > evoUpdatedAt) {
        continue;
      }
      const incomingHistory = getEvolutionHistory(ev);

      if (!existing) {
        database
          .prepare(
            `INSERT INTO character_evolutions (
              id, story_id, branch_id, user_id, character_id, character_name, target_character_name,
              message_id, dimension, aspect_label, previous_state, new_state, trigger_reason,
              trigger_event, scene_reference, trust_score, status, in_story_date,
              canonical_key, deleted_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          )
          .run(
            targetEvoId,
            ev.storyId,
            ev.branchId || null,
            userId,
            ev.characterId || null,
            ev.characterName.trim(),
            ev.targetCharacterName?.trim() || null,
            ev.messageId || null,
            normDim,
            ev.aspectLabel?.trim() || null,
            ev.previousState || null,
            ev.newState.trim(),
            ev.triggerReason || null,
            ev.triggerEvent || null,
            ev.sceneReference || null,
            clampEvolutionScore(ev.trustScore) ?? null,
            ev.status || 'confirmada',
            ev.inStoryDate || null,
            canonicalKey,
            ev.createdAt || evoUpdatedAt,
            evoUpdatedAt,
          );
        for (const h of incomingHistory) {
          database
            .prepare(
              `INSERT OR IGNORE INTO character_evolution_history (
                id, evolution_id, story_id, user_id, previous_value, new_value,
                previous_state, new_state, trigger_reason, trigger_event, scene_reference,
                in_story_date, message_id, source, status, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              h.id || `ceh-reh-${crypto.randomUUID()}`,
              targetEvoId,
              ev.storyId,
              userId,
              clampEvolutionScore(h.previousValue) ?? null,
              clampEvolutionScore(h.newValue) ?? null,
              h.previousState || null,
              h.newState,
              h.triggerReason || null,
              h.triggerEvent || null,
              h.sceneReference || null,
              h.inStoryDate || null,
              h.messageId || null,
              h.source || 'manual',
              h.status || 'confirmada',
              h.createdAt || evoUpdatedAt,
            );
        }
        touchedStoryIds.add(ev.storyId);
        summary.evolutionsMerged += 1;
        summary.changed = true;
      } else {
        // Merge any missing chronological history steps into the existing canonical record
        const existingSteps = database
          .prepare(
            `SELECT id, new_state, new_value, created_at FROM character_evolution_history
             WHERE user_id = ? AND evolution_id = ?`,
          )
          .all(userId, targetEvoId) as Array<{
          id: string;
          new_state: string;
          new_value: number | null;
          created_at: number;
        }>;
        const existingStepIds = new Set(existingSteps.map((s) => s.id));
        const existingStepSigs = new Set(
          existingSteps.map((s) => `${s.new_state.trim().toLowerCase()}::${s.new_value ?? ''}::${s.created_at}`),
        );
        let addedSteps = 0;

        for (const h of incomingHistory) {
          const sig = `${h.newState.trim().toLowerCase()}::${clampEvolutionScore(h.newValue) ?? ''}::${h.createdAt}`;
          if (existingStepIds.has(h.id) || existingStepSigs.has(sig)) continue;
          database
            .prepare(
              `INSERT OR IGNORE INTO character_evolution_history (
                id, evolution_id, story_id, user_id, previous_value, new_value,
                previous_state, new_state, trigger_reason, trigger_event, scene_reference,
                in_story_date, message_id, source, status, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              h.id || `ceh-reh-${crypto.randomUUID()}`,
              targetEvoId,
              ev.storyId,
              userId,
              clampEvolutionScore(h.previousValue) ?? null,
              clampEvolutionScore(h.newValue) ?? null,
              h.previousState || null,
              h.newState,
              h.triggerReason || null,
              h.triggerEvent || null,
              h.sceneReference || null,
              h.inStoryDate || null,
              h.messageId || null,
              h.source || 'manual',
              h.status || 'confirmada',
              h.createdAt || evoUpdatedAt,
            );
          addedSteps += 1;
        }

        if (addedSteps > 0 || evoUpdatedAt > Number(existing.updated_at || existing.created_at || 0)) {
          // Ensure master row matches the chronologically latest history step
          const latestHist = database
            .prepare(
              `SELECT previous_state, new_state, new_value, trigger_reason, trigger_event,
                      scene_reference, in_story_date, status, created_at
               FROM character_evolution_history
               WHERE user_id = ? AND evolution_id = ?
               ORDER BY created_at DESC, rowid DESC
               LIMIT 1`,
            )
            .get(userId, targetEvoId) as Record<string, unknown> | undefined;

          if (latestHist) {
            database
              .prepare(
                `UPDATE character_evolutions
                 SET previous_state = ?, new_state = ?, trust_score = ?, trigger_reason = ?,
                     trigger_event = ?, scene_reference = ?, in_story_date = ?, status = ?, updated_at = ?
                 WHERE id = ? AND user_id = ?`,
              )
              .run(
                latestHist.previous_state ? String(latestHist.previous_state) : null,
                String(latestHist.new_state || ev.newState),
                latestHist.new_value !== null && latestHist.new_value !== undefined
                  ? Number(latestHist.new_value)
                  : null,
                latestHist.trigger_reason ? String(latestHist.trigger_reason) : null,
                latestHist.trigger_event ? String(latestHist.trigger_event) : null,
                latestHist.scene_reference ? String(latestHist.scene_reference) : null,
                latestHist.in_story_date ? String(latestHist.in_story_date) : null,
                String(latestHist.status || 'confirmada'),
                Math.max(Number(latestHist.created_at || 0), evoUpdatedAt),
                targetEvoId,
                userId,
              );
          }
          touchedStoryIds.add(ev.storyId);
          summary.evolutionsMerged += 1;
          summary.changed = true;
        }
      }
    }

    // Profile: restore user preferences & customizations when device profile is richer than fresh default
    if (payload.profile && typeof payload.profile === 'object') {
      const userRow = database
        .prepare('SELECT profile_json FROM users WHERE id = ?')
        .get(userId) as { profile_json: string | null } | undefined;
      if (userRow) {
        const currentProfile = userRow.profile_json
          ? (JSON.parse(userRow.profile_json) as UserProfile)
          : ({} as UserProfile);
        const incoming = payload.profile;
        const currentRichness =
          (currentProfile.generalPreferences?.trim().length || 0) +
          (currentProfile.avatarUrl ? 10 : 0) +
          (currentProfile.usagePurpose?.trim().length || 0) +
          (currentProfile.aiPersonality?.trim().length || 0);
        const incomingRichness =
          (incoming.generalPreferences?.trim().length || 0) +
          (incoming.avatarUrl ? 10 : 0) +
          (incoming.usagePurpose?.trim().length || 0) +
          (incoming.aiPersonality?.trim().length || 0);
        if (incomingRichness > currentRichness) {
          const mergedProfile: UserProfile = {
            ...currentProfile,
            ...incoming,
            generalPreferences:
              (incoming.generalPreferences?.trim().length || 0) >=
              (currentProfile.generalPreferences?.trim().length || 0)
                ? incoming.generalPreferences
                : currentProfile.generalPreferences,
            avatarUrl: incoming.avatarUrl || currentProfile.avatarUrl,
            usagePurpose: incoming.usagePurpose || currentProfile.usagePurpose,
            chatTone: incoming.chatTone || currentProfile.chatTone,
            chatFormality: incoming.chatFormality || currentProfile.chatFormality,
            aiPersonality: incoming.aiPersonality || currentProfile.aiPersonality,
          };
          database
            .prepare('UPDATE users SET profile_json = ? WHERE id = ?')
            .run(JSON.stringify(mergedProfile), userId);
          summary.profileMerged = true;
          summary.changed = true;
        }
      }
    }
  });

  // 5. Scene Panels (outside outer transaction since saveScenePanelAndSyncStory runs its own transaction)
  const incomingScenes = Array.isArray(payload.scenePanels) ? payload.scenePanels : [];
  for (const sp of incomingScenes) {
    if (!sp || !sp.storyId || !sp.state) continue;
    const devTs = Number(sp.updatedAt || sp.state.updatedAt || 0);
    const storyDelTs = Number(tombstones.stories?.[sp.storyId] || 0);
    if (storyDelTs > devTs) {
      continue;
    }
    const existing = database
      .prepare('SELECT updated_at FROM scene_panels WHERE story_id = ? AND user_id = ?')
      .get(sp.storyId, userId) as { updated_at: number | null } | undefined;
    if (!existing || devTs > Number(existing.updated_at || 0)) {
      ensurePreRehydrateBackup();
      saveScenePanelAndSyncStory(database, userId, sp.storyId, sp.state);
      touchedStoryIds.add(sp.storyId);
      summary.scenePanelsMerged += 1;
      summary.changed = true;
    }
  }

  // Reindex search cleanly for every touched story
  for (const storyId of touchedStoryIds) {
    const row = database
      .prepare('SELECT data_json, archived FROM stories WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
      .get(storyId, userId) as { data_json: string; archived: number } | undefined;
    if (row?.data_json) {
      try {
        const st = JSON.parse(row.data_json) as Story;
        reindexStoryNarrativeData(database, userId, st.id, st.title, row.archived === 1);
      } catch {
        // ignore
      }
    }
  }

  return summary;
}

export function buildFullSyncSnapshot(
  database: DatabaseSync,
  userId: string,
  accountMeta?: { email: string; name: string; profile: Record<string, unknown> },
) {
  return exportUserWorkspaceJson(database, userId, accountMeta);
}
