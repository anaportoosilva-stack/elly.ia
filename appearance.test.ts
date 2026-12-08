import test from 'node:test';
import assert from 'node:assert/strict';
import { getAppearanceConfig } from './appearance';

test('getAppearanceConfig maps menuSize, titleSize, compactInterface and lineSpacing into distinct CSS vars', () => {
  const smallCompact = getAppearanceConfig({
    menuSize: 'pequeno',
    titleSize: 'pequeno',
    compactInterface: true,
    reduceMotion: true,
    lineSpacing: 'compacto',
  });
  const largeSpacious = getAppearanceConfig({
    menuSize: 'grande',
    titleSize: 'grande',
    compactInterface: false,
    reduceMotion: false,
    lineSpacing: 'amplo',
  });
  const veryLarge = getAppearanceConfig({
    menuSize: 'muito-grande',
    titleSize: 'muito-grande',
    compactInterface: false,
    reduceMotion: false,
    lineSpacing: 'muito-amplo',
  });

  assert.equal(smallCompact.menuSize, 'pequeno');
  assert.equal(smallCompact.compact, true);
  assert.equal(smallCompact.reduceMotion, true);
  assert.equal((smallCompact.cssVars as Record<string, string>)['--elly-menu-scale'], '0.88');
  assert.equal((largeSpacious.cssVars as Record<string, string>)['--elly-title-scale'], '1.16');
  assert.equal((largeSpacious.cssVars as Record<string, string>)['--elly-line-height'], '1.78');
  assert.equal((veryLarge.cssVars as Record<string, string>)['--elly-menu-scale'], '1.16');
  assert.equal((veryLarge.cssVars as Record<string, string>)['--elly-title-scale'], '1.26');
  assert.equal((veryLarge.cssVars as Record<string, string>)['--elly-line-height'], '1.98');
});
