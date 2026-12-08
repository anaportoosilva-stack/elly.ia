import React, { useState } from 'react';
import { ArrowLeft, Save, X } from 'lucide-react';
import { Character, CharacterNarrationMode } from '../types/elly';

interface CharacterNarrationSettingsModalProps {
  character: Character;
  onSave: (settings: CharacterNarrationSettings) => void | Promise<void>;
  onCancel: () => void;
}

export type CharacterNarrationSettings = Pick<
  Character,
  | 'narrationMode'
  | 'narrationGuidelines'
  | 'knownInformation'
  | 'unknownInformation'
  | 'undiscoveredInformation'
  | 'unknownSecrets'
  | 'communicationRestrictions'
>;

const modes: Array<{ value: CharacterNarrationMode; label: string; description: string }> = [
  { value: 'first_person', label: 'Primeira pessoa', description: 'Eu vejo, penso e narro pela perspectiva deste personagem.' },
  { value: 'third_person', label: 'Terceira pessoa', description: 'A narração acompanha este personagem de fora.' },
  { value: 'participant', label: 'Participante', description: 'Participa ativamente, sem assumir automaticamente a narração.' },
  { value: 'automatic', label: 'Automático', description: 'A IA escolhe conforme a cena e a hierarquia configurada.' },
];

const fields: Array<{
  key: Exclude<keyof CharacterNarrationSettings, 'narrationMode'>;
  label: string;
  placeholder: string;
  rows: number;
}> = [
  {
    key: 'narrationGuidelines',
    label: 'Estilo e diretrizes de narração',
    placeholder: 'Defina estilo literário, intensidade emocional, profundidade dos pensamentos, descrições, ritmo, vocabulário e características particulares da escrita.',
    rows: 5,
  },
  {
    key: 'knownInformation',
    label: 'O que este personagem sabe',
    placeholder: 'Fatos presenciados, descobertos ou que pode usar como conhecimento confirmado.',
    rows: 4,
  },
  {
    key: 'unknownInformation',
    label: 'O que este personagem não sabe',
    placeholder: 'Informações que não pode usar como fato nem tratar como certeza.',
    rows: 4,
  },
  {
    key: 'undiscoveredInformation',
    label: 'O que ainda não descobriu',
    placeholder: 'Pistas, verdades ou acontecimentos que só poderão entrar após uma descoberta justificável.',
    rows: 4,
  },
  {
    key: 'unknownSecrets',
    label: 'Segredos que desconhece',
    placeholder: 'Segredos de outros personagens ou do mundo que não devem vazar para esta perspectiva.',
    rows: 4,
  },
  {
    key: 'communicationRestrictions',
    label: 'Restrições de comunicação e sigilo',
    placeholder: 'O que não pode dizer, revelar ou mencionar; assuntos proibidos e informações que deve manter em sigilo.',
    rows: 5,
  },
];

export const CharacterNarrationSettingsModal: React.FC<CharacterNarrationSettingsModalProps> = ({
  character,
  onSave,
  onCancel,
}) => {
  const [settings, setSettings] = useState<CharacterNarrationSettings>(() => ({
    narrationMode: character.narrationMode || 'automatic',
    narrationGuidelines: character.narrationGuidelines || '',
    knownInformation: character.knownInformation || '',
    unknownInformation: character.unknownInformation || '',
    undiscoveredInformation: character.undiscoveredInformation || '',
    unknownSecrets: character.unknownSecrets || '',
    communicationRestrictions: character.communicationRestrictions || '',
  }));
  const [saving, setSaving] = useState(false);

  const update = <K extends keyof CharacterNarrationSettings>(key: K, value: CharacterNarrationSettings[K]) => {
    setSettings((previous) => ({ ...previous, [key]: value }));
  };

  const submit = async () => {
    setSaving(true);
    try {
      await onSave(settings);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-[var(--elly-bg)]/95 backdrop-blur-md">
      <div className="mx-auto min-h-full w-full max-w-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="sticky top-0 z-10 -mx-4 mb-5 flex items-center justify-between gap-3 border-b border-white/10 bg-[var(--elly-bg)]/95 px-4 py-3 backdrop-blur-md">
          <button type="button" onClick={onCancel} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-[var(--elly-muted)] hover:bg-white/5 hover:text-white">
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </button>
          <div className="min-w-0 text-center">
            <p className="truncate text-[10px] uppercase tracking-[0.16em] text-purple-300">Configuração individual</p>
            <h2 className="truncate font-editorial text-xl font-semibold" style={{ color: character.color }}>
              {character.name}
            </h2>
          </div>
          <button type="button" onClick={onCancel} aria-label="Fechar configurações" className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5">
          <section className="elly-surface-alt rounded-2xl border border-purple-500/30 p-4">
            <h3 className="mb-1 text-sm font-semibold text-[var(--elly-text)]">Modo de narração</h3>
            <p className="mb-3 text-[11px] text-[var(--elly-muted)]">Esta escolha vale somente para {character.name}; não altera os demais personagens.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {modes.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  onClick={() => update('narrationMode', mode.value)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${settings.narrationMode === mode.value ? 'border-purple-400/70 bg-purple-600/25 text-purple-100' : 'border-[var(--elly-border)] text-[var(--elly-muted)] hover:bg-white/5'}`}
                >
                  <span className="block text-xs font-semibold">{mode.label}</span>
                  <span className="mt-0.5 block text-[10px] leading-4 opacity-80">{mode.description}</span>
                </button>
              ))}
            </div>
          </section>

          {fields.map((field) => (
            <label key={field.key} className="block rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-4">
              <span className="mb-2 block text-xs font-semibold text-[var(--elly-text)]">{field.label}</span>
              <textarea
                rows={field.rows}
                value={settings[field.key]}
                onChange={(event) => update(field.key, event.target.value)}
                placeholder={field.placeholder}
                className="w-full resize-y rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-2.5 text-sm leading-6 text-[var(--elly-text)] placeholder:text-[var(--elly-muted)]/70 focus:border-purple-400 focus:outline-none"
              />
            </label>
          ))}
        </div>

        <div className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-white/10 bg-[var(--elly-bg)]/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
          <div className="mx-auto flex max-w-2xl justify-end gap-2">
            <button type="button" onClick={onCancel} className="min-h-[42px] rounded-xl px-4 text-xs text-[var(--elly-muted)] hover:bg-white/5">Cancelar</button>
            <button type="button" disabled={saving} onClick={() => void submit()} className="elly-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-xs font-semibold disabled:opacity-50">
              <Save className="h-4 w-4" />
              {saving ? 'Salvando...' : 'Salvar configurações'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
