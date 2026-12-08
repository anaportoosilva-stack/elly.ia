import { api } from '../services/api';
import { AttachmentItem } from '../types/elly';

const MAX_INLINE_PDF_BYTES = 8 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function readFilesAsAttachments(
  fileList: FileList | File[] | null,
  options?: {
    signal?: AbortSignal;
    onProgress?: (info: { current: number; total: number; fileName: string }) => void;
  },
): Promise<AttachmentItem[]> {
  if (!fileList || fileList.length === 0) return [];
  const filesArr = Array.isArray(fileList) ? fileList : Array.from(fileList);
  const results: AttachmentItem[] = [];

  for (let i = 0; i < filesArr.length; i++) {
    if (options?.signal?.aborted) {
      throw new DOMException('Upload cancelado pelo usuário.', 'AbortError');
    }
    const file = filesArr[i];
    options?.onProgress?.({ current: i + 1, total: filesArr.length, fileName: file.name });

    const id = `att-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
    const mimeType = file.type || 'application/octet-stream';
    const isPdf = mimeType === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isWordDoc =
      /\.(docx|doc)$/i.test(file.name) ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mimeType === 'application/msword';

    if (mimeType.startsWith('image/')) {
      const dataUrl = await readFileAsDataUrl(file);
      results.push({
        id,
        name: file.name,
        mimeType,
        size: file.size,
        dataUrl,
      });
    } else if (isPdf) {
      const dataUrl = await readFileAsDataUrl(file);
      let extractedText = '';
      let totalPages = 0;

      try {
        const res = await api.extractPdfText(file.name, dataUrl);
        extractedText = (res.text || '').trim();
        totalPages = res.totalPages || 0;
      } catch {
        extractedText = '';
      }

      const pageNote = totalPages > 0 ? ` (${totalPages} página${totalPages > 1 ? 's' : ''})` : '';
      const textContent = extractedText
        ? `[Conteúdo extraído do PDF ${file.name}${pageNote}]:\n${extractedText}`
        : `[PDF anexado: ${file.name}${pageNote} — sem camada de texto selecionável; enviado para leitura visual direta pela IA]`;

      results.push({
        id,
        name: file.name,
        mimeType: 'application/pdf',
        size: file.size,
        textContent,
        dataUrl: file.size <= MAX_INLINE_PDF_BYTES ? dataUrl : undefined,
      });
    } else if (isWordDoc) {
      const dataUrl = await readFileAsDataUrl(file);
      let extractedText = '';
      try {
        const res = await api.extractDocumentText(file.name, mimeType, dataUrl);
        extractedText = (res.text || '').trim();
      } catch {
        extractedText = '';
      }
      results.push({
        id,
        name: file.name,
        mimeType: mimeType || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: file.size,
        textContent: extractedText
          ? `[Conteúdo extraído do documento ${file.name}]:\n${extractedText}`
          : `[Documento anexado: ${file.name} (${Math.round(file.size / 1024)} KB)]`,
      });
    } else if (
      mimeType.startsWith('text/') ||
      /\.(txt|md|markdown|json|csv|xml|log)$/i.test(file.name)
    ) {
      const textContent = await file.text();
      results.push({
        id,
        name: file.name,
        mimeType: mimeType || 'text/plain',
        size: file.size,
        textContent,
      });
    } else {
      const buffer = await file.arrayBuffer();
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buffer));
      const readableLines = decoded
        .replace(/[^\p{L}\p{N}\p{P}\p{Z}\n]/gu, ' ')
        .replace(/\s{3,}/g, ' ')
        .trim();
      results.push({
        id,
        name: file.name,
        mimeType,
        size: file.size,
        textContent:
          readableLines.length > 20
            ? readableLines
            : `[Arquivo anexado: ${file.name} (${Math.round(file.size / 1024)} KB)]`,
      });
    }
  }

  return results;
}
