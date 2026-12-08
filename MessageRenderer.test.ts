import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMessageText, parseMessageBlocks } from './MessageRenderer';

test('cleanMessageText removes narrative markup and visible quote punctuation', () => {
  assert.equal(
    cleanMessageText('*ação* “fala”'),
    'ação fala',
  );
  assert.equal(cleanMessageText('— fala sem travessão'), 'fala sem travessão');
});

test('parseMessageBlocks separates POV, thought, action and speech using character colors', () => {
  const blocks = parseMessageBlocks(
    '[POV]Jungkook[/POV]\nA sala ficou em silêncio.\n[THOUGHT]Eu não devia ter vindo.[/THOUGHT]\n[TURN:#FF0000|Jungkook][ACTION]Ele fechou a porta.[/ACTION][SPEECH]Cancela essa merda agora.[/SPEECH][/TURN]',
    [{ name: 'Jungkook', nickname: 'Kook', color: '#38BDF8' }],
    '#C084FC',
  );
  assert.deepEqual(blocks.map((block) => block.kind), ['pov', 'text', 'thought', 'turn']);
  assert.equal(blocks[3].kind, 'turn');
  if (blocks[3].kind === 'turn') {
    assert.equal(blocks[3].name, 'Jungkook');
    assert.equal(blocks[3].color, '#38BDF8');
    assert.equal(blocks[3].part.action, 'Ele fechou a porta.');
    assert.equal(blocks[3].part.speech, 'Cancela essa merda agora.');
  }
});

test('parseMessageBlocks converts legacy dialogue and dash action into a turn', () => {
  const blocks = parseMessageBlocks(
    'Jungkook:Cancela essa merda agora. — Ele bateu a porta.',
    [{ name: 'Jungkook', nickname: '', color: '#38BDF8' }],
    '#C084FC',
  );
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].kind, 'turn');
  if (blocks[0].kind === 'turn') {
    assert.equal(blocks[0].part.speech, 'Cancela essa merda agora.');
    assert.equal(blocks[0].part.action, 'Ele bateu a porta.');
  }
});
