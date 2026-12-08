import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  extractDocxXmlText,
  extractDocumentFromBase64,
  extractTextFromDocxBytes,
} from './docExtractor';

/** Builds a minimal valid single-entry stored/deflated ZIP buffer for testing DOCX extraction. */
function makeMinimalZip(entryName: string, content: Buffer): Buffer {
  const compressed = zlib.deflateRawSync(content);
  const nameBuf = Buffer.from(entryName, 'utf8');

  const localHeader = Buffer.alloc(30 + nameBuf.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0, 6);
  localHeader.writeUInt16LE(8, 8); // deflate
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(content.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  localHeader.writeUInt16LE(0, 28);
  nameBuf.copy(localHeader, 30);

  const centralHeader = Buffer.alloc(46 + nameBuf.length);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(8, 10);
  centralHeader.writeUInt32LE(compressed.length, 20);
  centralHeader.writeUInt32LE(content.length, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt32LE(0, 42); // localHeaderOffset = 0
  nameBuf.copy(centralHeader, 46);

  const cdOffset = localHeader.length + compressed.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralHeader.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return Buffer.concat([localHeader, compressed, centralHeader, eocd]);
}

test('extractDocxXmlText extracts paragraphs and decodes XML entities cleanly', () => {
  const xml = `
    <w:document><w:body>
      <w:p><w:r><w:t>Capítulo Um &amp; Prólogo</w:t></w:r></w:p>
      <w:p><w:r><w:t>Ela disse: &quot;Vamos embora.&quot;</w:t></w:r></w:p>
    </w:body></w:document>
  `;
  const text = extractDocxXmlText(xml);
  assert.equal(text, 'Capítulo Um & Prólogo\nEla disse: "Vamos embora."');
});

test('extractTextFromDocxBytes & extractDocumentFromBase64 read DOCX ZIP archives cleanly', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Lore secreto da ilha</w:t></w:r></w:p></w:body></w:document>';
  const docxBytes = makeMinimalZip('word/document.xml', Buffer.from(xml, 'utf8'));
  assert.equal(extractTextFromDocxBytes(docxBytes), 'Lore secreto da ilha');

  const dataUrl = `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${docxBytes.toString('base64')}`;
  const res = await extractDocumentFromBase64({
    name: 'lore.docx',
    dataUrl,
  });
  assert.equal(res.format, 'docx');
  assert.equal(res.text, 'Lore secreto da ilha');
});
