import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearOfflineWorkspace,
  enqueueOfflineMutation,
  listPendingMutations,
  loadLastWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  syncPendingMutations,
} from './offlineCache';
import { DEFAULT_USER_PROFILE } from '../data/presets';
import { Story } from '../types/elly';

test('offlineCache stores workspace snapshot and deduplicates queued offline mutations until synced', async () => {
  const user = {
    id: 'user-off-1',
    email: 'ana@example.com',
    name: 'Ana',
    profile: DEFAULT_USER_PROFILE,
  };
  const story = {
    id: 'st-off-1',
    kind: 'story',
    title: 'Offline Test',
    universe: 'Original',
    messages: [],
    updatedAt: 1000,
  } as unknown as Story;

  await clearOfflineWorkspace(user.id);
  await saveWorkspaceSnapshot({
    user,
    stories: [story],
    characters: [],
    generalFiles: [],
    globalMemories: [],
    updatedAt: Date.now(),
  });

  const loaded = await loadLastWorkspaceSnapshot(user.id);
  assert.equal(loaded?.user.id, user.id);
  assert.equal(loaded?.stories[0]?.title, 'Offline Test');

  enqueueOfflineMutation(user.id, {
    kind: 'save_story',
    entityId: 'st-off-1',
    payload: { ...story, title: 'Draft 1' },
  });
  enqueueOfflineMutation(user.id, {
    kind: 'save_story',
    entityId: 'st-off-1',
    payload: { ...story, title: 'Draft 2' },
  });

  const queued = listPendingMutations(user.id);
  assert.equal(queued.length, 1);
  assert.equal((queued[0].payload as Story).title, 'Draft 2');

  let syncedTitle = '';
  const result = await syncPendingMutations(user.id, {
    saveStory: async (st) => {
      syncedTitle = st.title;
    },
    saveCharacter: async () => {},
    saveProfile: async () => {},
  });

  assert.equal(syncedTitle, 'Draft 2');
  assert.equal(result.synced, 1);
  assert.equal(result.remaining, 0);
  await clearOfflineWorkspace(user.id);
});
