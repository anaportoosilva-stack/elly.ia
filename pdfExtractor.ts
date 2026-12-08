import { extractText } from 'unpdf';

export interface PdfExtractionResult {
  text: string;
  totalPages: number;
  isLikelyScanned: boolean;
}

const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB safety limit

export function decodeBase64PdfBytes(dataUrlOrBase64: string): Uint8Array {
  const trimmed = (dataUrlOrBase64 || '').trim();
  if (!trimmed) {
    throw new Error('Conteúdo do PDF vazio.');
  }

  const commaIdx = trimmed.indexOf(',');
  const base64 =
    trimmed.startsWith('data:') && commaIdx !== -1 ? trimmed.slice(commaIdx + 1).trim() : trimmed;

  if (!base64) {
    throw new Error('Dados base64 do PDF inválidos.');
  }

  const buffer = Buffer.from(base64, 'base64');
  if (buffer.byteLength === 0) {
    throw new Error('Não foi possível decodificar os bytes do PDF.');
  }
  if (buffer.byteLength > MAX_PDF_BYTES) {
    throw new Error('O arquivo excede o limite de segurança de 25 MB.');
  }
  return new Uint8Array(buffer);
}

export async function extractPdfTextFromBase64(
  dataUrlOrBase64: string,
): Promise<PdfExtractionResult> {
  const bytes = decodeBase64PdfBytes(dataUrlOrBase64);
  const headerSlice = Buffer.from(bytes.subarray(0, 1024)).toString('latin1');
  if (!headerSlice.includes('%PDF-')) {
    throw new Error('O arquivo enviado não possui cabeçalho PDF válido (%PDF-).');
  }
  const result = await extractText(bytes, { mergePages: true });

  const rawText = Array.isArray(result.text) ? result.text.join('\n\n') : String(result.text || '');
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const totalPages = Number(result.totalPages || 0);
  const isLikelyScanned = totalPages > 0 && normalized.length < Math.min(80, totalPages * 20);

  return {
    text: normalized,
    totalPages,
    isLikelyScanned,
  };
}
