import React, { useRef, useState } from 'react';
import {
  Check,
  FilePlus2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AttachmentItem, GeneralFileItem } from '../types/elly';
import { readFilesAsAttachments } from '../utils/fileAttachments';
import { mergeGeneralFiles } from '../utils/promptBuilder';

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface GeneralFilesPickerProps {
  title?: string;
  subtitle?: string;
  files: AttachmentItem[];
  accountFiles: GeneralFileItem[];
  onChange: (next: AttachmentItem[]) => void;
  onSaveToAccount?: (file: GeneralFileItem) => Promise<void>;
}

export const GeneralFilesPicker: React.FC<GeneralFilesPickerProps> = ({
  title = 'Arquivos gerais (antes de começar)',
  subtitle = 'Anexe arquivos de lore, cronologia, regras, mapas ou rascunhos para a IA ler desde a primeira cena.',
  files,
  accountFiles,
  onChange,
  onSaveToAccount,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteName, setNoteName] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [saveAlsoToAccount, setSaveAlsoToAccount] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    try {
      const parsed = await readFilesAsAttachments(fileList);
      if (parsed.length > 0) {
        onChange(mergeGeneralFiles(files, parsed));
        if (saveAlsoToAccount && onSaveToAccount) {
          for (const item of parsed) {
            await onSaveToAccount({
              ...item,
              defaultActive: false,
              createdAt: Date.now(),
            });
          }
        }
      }
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateTextFile = async () => {
    const cleanContent = noteContent.trim();
    if (!cleanContent) return;
    const rawTitle = noteName.trim() || `arquivo-geral-${new Date().toLocaleDateString('pt-BR')}`;
    const finalName = /\.[a-z0-9]{2,4}$/i.test(rawTitle) ? rawTitle : `${rawTitle}.txt`;
    const newItem: GeneralFileItem = {
      id: `gf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: finalName,
      mimeType: 'text/plain',
      size: new Blob([cleanContent]).size,
      textContent: cleanContent,
      defaultActive: false,
      createdAt: Date.now(),
    };
    onChange(mergeGeneralFiles(files, [newItem]));
    if (saveAlsoToAccount && onSaveToAccount) {
      await onSaveToAccount(newItem);
    }
    setNoteName('');
    setNoteContent('');
    setShowNoteForm(false);
  };

  const toggleAccountFile = (accFile: GeneralFileItem) => {
    const alreadyAdded = files.some(
      (f) => f.id === accFile.id || (f.name === accFile.name && f.size === accFile.size),
    );
    if (alreadyAdded) {
      onChange(
        files.filter(
          (f) => !(f.id === accFile.id || (f.name === accFile.name && f.size === accFile.size)),
        ),
      );
    } else {
      onChange(mergeGeneralFiles(files, [accFile]));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--elly-text)]">{title}</h3>
          <p className="text-xs text-[var(--elly-muted)] mt-0.5">{subtitle}</p>
        </div>
        <span className="font-mono-tabular text-[11px] text-purple-300">
          {files.length} {files.length === 1 ? 'arquivo' : 'arquivos'}
        </span>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-purple-500/50 bg-purple-600/15 px-3.5 py-2 text-xs font-medium text-purple-200 hover:bg-purple-600/25 disabled:opacity-50"
        >
          <Paperclip className="h-3.5 w-3.5" />
          {busy ? 'Lendo arquivo...' : 'Enviar arquivo (PDF, DOC, TXT, imagem)'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx,.txt,.md,.json,.csv,image/*"
          onChange={(e) => handleUpload(e.target.files)}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => setShowNoteForm((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3.5 py-2 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50"
        >
          <FilePlus2 className="h-3.5 w-3.5 text-purple-400" />
          Criar arquivo de texto
        </button>
      </div>

      {onSaveToAccount && (
        <label className="flex items-center gap-2 text-[11px] text-[var(--elly-muted)] cursor-pointer">
          <input
            type="checkbox"
            checked={saveAlsoToAccount}
            onChange={(e) => setSaveAlsoToAccount(e.target.checked)}
            className="h-3.5 w-3.5 accent-purple-500"
          />
          Salvar novos arquivos também na minha biblioteca geral da conta (para usar em futuras histórias)
        </label>
      )}

      {/* Inline quick text reference creator */}
      {showNoteForm && (
        <div className="rounded-xl border border-purple-500/40 bg-[var(--elly-bg)] p-3.5 space-y-2.5">
          <input
            type="text"
            value={noteName}
            onChange={(e) => setNoteName(e.target.value)}
            placeholder="Nome do arquivo (ex: Regras do Universo.txt)"
            className="w-full min-h-[40px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
          />
          <textarea
            rows={4}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Cole aqui o lore geral, cronologia, glossário, mapa de relações ou diretrizes que a história inteira deve seguir..."
            className="w-full rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNoteForm(false)}
              className="min-h-[36px] rounded-lg border border-[var(--elly-border)] px-3 text-xs text-[var(--elly-muted)]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!noteContent.trim()}
              onClick={handleCreateTextFile}
              className="elly-btn-primary min-h-[36px] rounded-lg px-4 text-xs font-semibold disabled:opacity-40"
            >
              Adicionar arquivo
            </button>
          </div>
        </div>
      )}

      {/* Account General Files Picker */}
      {accountFiles.length > 0 && (
        <div className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-3 space-y-2">
          <p className="text-[11px] font-medium text-[var(--elly-muted)]">
            Arquivos gerais salvos na sua conta (clique para incluir ou remover):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {accountFiles.map((acc) => {
              const included = files.some(
                (f) => f.id === acc.id || (f.name === acc.name && f.size === acc.size),
              );
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => toggleAccountFile(acc)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                    included
                      ? 'border-purple-500 bg-purple-600/20 text-purple-100'
                      : 'border-[var(--elly-border)] bg-[var(--elly-surface)] text-[var(--elly-muted)] hover:text-[var(--elly-text)]'
                  }`}
                >
                  {included ? <Check className="h-3 w-3 text-purple-300" /> : <Plus className="h-3 w-3" />}
                  <span className="truncate max-w-[180px]">{acc.name}</span>
                  <span className="text-[10px] opacity-70">({formatBytes(acc.size)})</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Currently Attached Story General Files */}
      {files.length > 0 && (
        <div className="space-y-2">
          {files.map((file) => (
            <div
              key={file.id}
              className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3.5 py-2.5 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {file.mimeType.startsWith('image/') ? (
                  <ImageIcon className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
                ) : (
                  <FileText className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--elly-text)] truncate">
                    {file.name}{' '}
                    <span className="font-normal text-[11px] text-[var(--elly-muted)]">
                      · {formatBytes(file.size)}
                    </span>
                  </p>
                  {file.textContent && (
                    <p className="text-[11px] text-[var(--elly-muted)] line-clamp-2 mt-0.5">
                      {file.textContent.slice(0, 180)}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label={`Remover arquivo ${file.name}`}
                onClick={() => onChange(files.filter((f) => f.id !== file.id))}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15 shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface GeneralFilesModalProps {
  files: GeneralFileItem[];
  onSaveFile: (file: GeneralFileItem) => Promise<void>;
  onDeleteFile: (id: string) => Promise<void>;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const GeneralFilesModal: React.FC<GeneralFilesModalProps> = ({
  files,
  onSaveFile,
  onDeleteFile,
  onClose,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showTextForm, setShowTextForm] = useState(false);
  const [textName, setTextName] = useState('');
  const [textBody, setTextBody] = useState('');
  const [defaultActiveOnCreate, setDefaultActiveOnCreate] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    try {
      const parsed = await readFilesAsAttachments(fileList);
      for (const att of parsed) {
        await onSaveFile({
          ...att,
          defaultActive: defaultActiveOnCreate,
          createdAt: Date.now(),
        });
      }
      if (parsed.length > 0) {
        onToast(
          parsed.length === 1
            ? `Arquivo "${parsed[0].name}" salvo nos arquivos gerais.`
            : `${parsed.length} arquivos salvos nos arquivos gerais.`,
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao salvar arquivo.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textBody.trim()) return;
    setBusy(true);
    try {
      const rawTitle = textName.trim() || `documento-geral-${Date.now()}`;
      const finalName = /\.[a-z0-9]{2,4}$/i.test(rawTitle) ? rawTitle : `${rawTitle}.txt`;
      await onSaveFile({
        id: `gf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: finalName,
        mimeType: 'text/plain',
        size: new Blob([textBody.trim()]).size,
        textContent: textBody.trim(),
        defaultActive: defaultActiveOnCreate,
        createdAt: Date.now(),
      });
      setTextName('');
      setTextBody('');
      setShowTextForm(false);
      onToast(`Arquivo "${finalName}" adicionado aos arquivos gerais.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao criar arquivo de texto.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
      <div className="elly-card w-full max-w-2xl h-full overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--elly-text)] flex items-center gap-2">
              <FolderOpen className="h-6 w-6 text-purple-400" />
              Arquivos gerais
            </h2>
            <p className="mt-1 text-xs text-[var(--elly-muted)]">
              Coloque aqui seus arquivos gerais de lore, regras do mundo, cronologias, fichas extras ou referências visuais antes de começar as histórias.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar arquivos gerais"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="elly-surface-alt rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="elly-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Paperclip className="h-4 w-4" />
              {busy ? 'Enviando...' : 'Enviar arquivos'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.txt,.md,.json,.csv,image/*"
              onChange={(e) => handleUploadFiles(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => setShowTextForm((v) => !v)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-4 py-2 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50"
            >
              <FilePlus2 className="h-4 w-4 text-purple-400" />
              Escrever arquivo de texto
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--elly-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={defaultActiveOnCreate}
              onChange={(e) => setDefaultActiveOnCreate(e.target.checked)}
              className="h-4 w-4 accent-purple-500"
            />
            Incluir automaticamente por padrão ao abrir “Nova história”
          </label>
        </div>

        {showTextForm && (
          <form
            onSubmit={handleCreateText}
            className="rounded-2xl border border-purple-500/40 bg-[var(--elly-bg)] p-4 space-y-3"
          >
            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                Nome do arquivo
              </label>
              <input
                type="text"
                value={textName}
                onChange={(e) => setTextName(e.target.value)}
                placeholder="Ex: Regras de Magia e Política.txt"
                className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                Conteúdo *
              </label>
              <textarea
                required
                rows={5}
                value={textBody}
                onChange={(e) => setTextBody(e.target.value)}
                placeholder="Escreva ou cole o conteúdo que a ELLY.ia deve consultar antes de iniciar suas histórias..."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 text-sm text-[var(--elly-text)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTextForm(false)}
                className="min-h-[38px] rounded-xl border border-[var(--elly-border)] px-3 text-xs text-[var(--elly-muted)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || !textBody.trim()}
                className="elly-btn-primary min-h-[38px] rounded-xl px-4 text-xs font-semibold"
              >
                Salvar arquivo
              </button>
            </div>
          </form>
        )}

        {files.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--elly-border)] p-8 text-center space-y-2">
            <FolderOpen className="mx-auto h-7 w-7 text-purple-400" />
            <p className="text-sm font-medium text-[var(--elly-text)]">
              Nenhum arquivo geral salvo ainda
            </p>
            <p className="text-xs text-[var(--elly-muted)] max-w-md mx-auto">
              Envie PDFs, DOCX, TXT, Markdown ou imagens com regras do universo para deixá-los prontos antes de começar qualquer história.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {files.map((file) => (
              <div
                key={file.id}
                className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {file.mimeType.startsWith('image/') ? (
                      <ImageIcon className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
                    ) : (
                      <FileText className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--elly-text)] truncate">
                        {file.name}
                      </p>
                      <p className="text-[11px] text-[var(--elly-muted)]">
                        {formatBytes(file.size)} · {file.mimeType}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Excluir arquivo geral ${file.name}`}
                    onClick={async () => {
                      await onDeleteFile(file.id);
                      onToast(`Arquivo "${file.name}" removido.`);
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15 shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {file.textContent && (
                  <p className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-2.5 text-xs text-[var(--elly-muted)] line-clamp-3">
                    {file.textContent.slice(0, 260)}
                  </p>
                )}

                <label className="inline-flex items-center gap-2 text-xs text-[var(--elly-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(file.defaultActive)}
                    onChange={(e) =>
                      onSaveFile({ ...file, defaultActive: e.target.checked })
                    }
                    className="h-3.5 w-3.5 accent-purple-500"
                  />
                  Incluir por padrão ao criar novas histórias
                </label>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
