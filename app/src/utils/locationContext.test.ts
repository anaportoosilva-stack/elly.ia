import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpatialContext, canSetParent, resolveSceneLocation } from './locationContext';
import { Story, StoryLocation } from '../types/elly';

const mansion: StoryLocation = { id: 'mansion', name: 'Mansão Hidden Hills', category: 'residencia', description: 'Uma mansão ampla.', connectedLocationIds: [], links: [], knowledge: [{ id: 'k1', characterId: 'c1', knowsExists: true, hasVisited: true, knownEnvironmentIds: ['office'], knowsAccessPaths: true, hasAuthorization: true, livesOrWorksThere: true, knownSecretIds: [], neverHeardOf: false, notes: '' }], archived: false, createdAt: 1, updatedAt: 1 };
const office: StoryLocation = { id: 'office', parentLocationId: 'mansion', name: 'Escritório', category: 'ambiente_interno', description: 'Mesa, estantes e uma porta fechada.', connectedLocationIds: [], links: [], knowledge: [{ id: 'k2', characterId: 'c1', knowsExists: true, hasVisited: true, knownEnvironmentIds: ['office'], knowsAccessPaths: true, hasAuthorization: true, livesOrWorksThere: false, knownSecretIds: [], neverHeardOf: false, notes: '' }], archived: false, createdAt: 2, updatedAt: 2 };
const story = { locations: [mansion, office] } as Story;

test('impede ciclos na hierarquia de locais', () => {
  assert.equal(canSetParent([mansion, office], 'mansion', 'office'), false);
  assert.equal(canSetParent([mansion, office], 'office', 'mansion'), true);
});

test('resolve ambiente atual e respeita conhecimento individual', () => {
  const scene = { location: 'Escritório', locationId: 'mansion', environmentId: 'office', currentSceneSummary: '', previousScenes: [], presentCharacters: [], absentCharacters: [], characterStatuses: [], activeRelationships: [], pendingEvents: [], confirmedFields: {}, updatedAt: 1 };
  assert.equal(resolveSceneLocation(story, scene)?.id, 'office');
  const known = buildSpatialContext(story, scene, 'c1');
  assert.match(known, /Mesa, estantes/);
  const unknown = buildSpatialContext(story, scene, 'c2');
  assert.match(unknown, /não confirmado/);
  assert.doesNotMatch(unknown, /Mesa, estantes/);
});
