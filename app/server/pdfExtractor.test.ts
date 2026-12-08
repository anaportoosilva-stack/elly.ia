import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { decodeBase64PdfBytes, extractPdfTextFromBase64 } from './pdfExtractor';
import { formatAiError, isGeminiModelRetryableError } from './aiProviders';

test('decodeBase64PdfBytes strips data URL prefix and validates non-empty payload', () => {
  const sample = Buffer.from('%PDF-1.4\nhello', 'utf8').toString('base64');
  const bytes = decodeBase64PdfBytes(`data:application/pdf;base64,${sample}`);
  assert.ok(bytes.byteLength > 0);
  assert.equal(Buffer.from(bytes).toString('utf8'), '%PDF-1.4\nhello');

  assert.throws(() => decodeBase64PdfBytes(''), /vazio/i);
});

test('extractPdfTextFromBase64 extracts UTF-8 Portuguese text from real PDF file', async () => {
  const pdfPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/adendo_personagens_secundarios_e_famosos_4d591566.pdf',
  );
  assert.ok(fs.existsSync(pdfPath), 'Expected test PDF asset to exist');

  const base64 = fs.readFileSync(pdfPath).toString('base64');
  const result = await extractPdfTextFromBase64(`data:application/pdf;base64,${base64}`);

  assert.ok(result.totalPages > 0);
  assert.match(result.text, /personagens secund[aá]rios/i);
  assert.match(result.text, /ELLY\.ia/i);
});

test('isGeminiModelRetryableError identifies 504 DEADLINE_EXCEEDED and network timeouts', () => {
  assert.equal(
    isGeminiModelRetryableError(
      new Error('{"error":{"code":504,"message":"Deadline expired before operation could complete.","status":"DEADLINE_EXCEEDED"}}'),
    ),
    true,
  );
  assert.equal(isGeminiModelRetryableError(new Error('ETIMEDOUT fetch failed')), true);
  assert.equal(isGeminiModelRetryableError(new Error('401 API_KEY_INVALID')), false);

  const formatted = formatAiError(
    new Error('504 Deadline expired before operation could complete DEADLINE_EXCEEDED'),
    'gemini',
  );
  assert.equal(formatted.status, 504);
  assert.match(formatted.message, /demorou além do limite/i);
});
