import zlib from 'node:zlib';
import { decodeBase64PdfBytes, extractPdfTextFromBase64 } from './pdfExtractor';

export interface DocumentExtractionResult {
  name: string;
  text: string;
  totalPages: number;
  format: 'pdf' | 'docx' | 'doc' | 'text';
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function extractDocxXmlText(xmlContent: string): string {
  const withBreaks = xmlContent
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<w:tab\b[^>]*\/>/g, '\t');
  const stripped = withBreaks.replace(/<[^>]+>/g, '');
  return decodeXmlEntities(stripped)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Pure Node ZIP reader extracting `word/document.xml` from a DOCX buffer
 * using the End of Central Directory + Central Directory records.
 */
export function extractTextFromDocxBytes(bytes: Uint8Array): string {
  const buf = Buffer.from(bytes);
  // Find End of Central Directory (PK\x05\x06) scanning backwards from the end
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65558);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Arquivo DOCX inválido (assinatura ZIP ausente).');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);

  let offset = centralDirOffset;
  const targetNames = ['word/document.xml', 'word/header1.xml', 'word/footer1.xml'];
  const collectedParts: string[] = [];

  for (let i = 0; i < totalEntries && offset + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) break;
    const compression = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);

    const fileName = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;

    if (!targetNames.includes(fileName)) continue;
    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      continue;
    }

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = buf.subarray(dataStart, dataStart + compressedSize);

    let xmlBytes: Buffer;
    if (compression === 0) {
      if (compressedSlice.byteLength > 20 * 1024 * 1024) {
        throw new Error('Conteúdo interno do DOCX excede o limite de segurança de 20 MB.');
      }
      xmlBytes = compressedSlice;
    } else if (compression === 8) {
      try {
        xmlBytes = zlib.inflateRawSync(compressedSlice, { maxOutputLength: 20 * 1024 * 1024 });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('20971520') || msg.includes('ERR_BUFFER_TOO_LARGE')) {
          throw new Error('Conteúdo interno do DOCX excede o limite de segurança de 20 MB.');
        }
        throw err;
      }
    } else {
      continue;
    }

    const text = extractDocxXmlText(xmlBytes.toString('utf8'));
    if (text) collectedParts.push(text);
  }

  if (collectedParts.length === 0) {
    throw new Error('Não foi possível localizar texto legível dentro do DOCX.');
  }

  return collectedParts.join('\n\n');
}

export async function extractDocumentFromBase64(params: {
  name: string;
  mimeType?: string;
  dataUrl: string;
}): Promise<DocumentExtractionResult> {
  const name = params.name || 'documento';
  const lowerName = name.toLowerCase();
  const mime = (params.mimeType || '').toLowerCase();

  if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    const pdf = await extractPdfTextFromBase64(params.dataUrl);
    return { name, text: pdf.text, totalPages: pdf.totalPages, format: 'pdf' };
  }

  const bytes = decodeBase64PdfBytes(params.dataUrl);

  if (
    lowerName.endsWith('.docx') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const text = extractTextFromDocxBytes(bytes);
    return { name, text, totalPages: 1, format: 'docx' };
  }

  if (lowerName.endsWith('.doc') || mime === 'application/msword') {
    const utf8 = Buffer.from(bytes).toString('utf8');
    const clean = utf8
      .replace(/[^\p{L}\p{N}\p{P}\p{Z}\n]/gu, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { name, text: clean, totalPages: 1, format: 'doc' };
  }

  const text = Buffer.from(bytes)
    .toString('utf8')
    .replace(/\r\n/g, '\n')
    .trim();
  return { name, text, totalPages: 1, format: 'text' };
}
