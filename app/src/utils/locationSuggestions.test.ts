import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLocationSuggestions, locationFromSuggestion, mergeLocationSuggestions } from './locationSuggestions';

test('detecta mansão nova sem cadastrar automaticamente', () => {
  const suggestions = detectLocationSuggestions('Eles chegaram à Mansão Hidden Hills antes do jantar.', []);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].name, 'Hidden Hills');
  assert.equal(suggestions[0].status, 'pendente');
  assert.equal(locationFromSuggestion(suggestions[0]).category, 'residencia');
});

test('não repete local já cadastrado ou já sugerido', () => {
  const first = detectLocationSuggestions('Entraram na boate Eclipse.', []);
  const repeated = detectLocationSuggestions('Voltaram à boate Eclipse.', [], first);
  assert.equal(first.length, 1);
  assert.equal(repeated.length, 0);
  assert.equal(mergeLocationSuggestions(first, repeated).length, 1);
});
