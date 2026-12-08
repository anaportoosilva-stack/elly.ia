import React from 'react';
import { Sliders } from 'lucide-react';
import { NarrativeCustomization } from '../types/elly';
import { DEFAULT_NARRATIVE_CUSTOMIZATION } from '../utils/narrativeEngine';

interface NarrativeCustomizationSectionProps {
  value?: NarrativeCustomization;
  onChange: (next: NarrativeCustomization) => void;
}

export const NarrativeCustomizationSection: React.FC<NarrativeCustomizationSectionProps> = ({
  value,
  onChange,
}) => {
  const current: NarrativeCustomization = {
    ...DEFAULT_NARRATIVE_CUSTOMIZATION,
    ...(value || {}),
  };

  const update = <K extends keyof NarrativeCustomization>(
    key: K,
    val: NarrativeCustomization[K],
  ) => {
    onChange({
      ...current,
      [key]: val,
    });
  };

  return (
    <div className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
            <Sliders className="h-3.5 w-3.5 text-purple-400" />
            <span>Personalização Narrativa Avançada</span>
          </h4>
          <p className="text-[11px] text-[var(--elly-muted)]">
            Calibra estilo, ritmo e foco — sempre subordinada às Regras Obrigatórias e Regras de Ouro.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div>
          <label className="block text-[11px] text-[var(--elly-muted)] mb-1">
            Proporção de diálogos
          </label>
          <select
            value={current.dialogueRatio}
            onChange={(e) =>
              update('dialogueRatio', e.target.value as NarrativeCustomization['dialogueRatio'])
            }
            className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
          >
            <option value="baixo">Mais descrição, menos falas</option>
            <option value="equilibrado">Equilibrado</option>
            <option value="alto">Forte presença de diálogos</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[var(--elly-muted)] mb-1">
            Detalhamento de ambiente
          </label>
          <select
            value={current.environmentDetail}
            onChange={(e) =>
              update(
                'environmentDetail',
                e.target.value as NarrativeCustomization['environmentDetail'],
              )
            }
            className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
          >
            <option value="objetivo">Objetivo e direto</option>
            <option value="equilibrado">Equilibrado</option>
            <option value="imersivo">Sensorial e imersivo</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[var(--elly-muted)] mb-1">
            Profundidade psicológica
          </label>
          <select
            value={current.psychologicalDepth}
            onChange={(e) =>
              update(
                'psychologicalDepth',
                e.target.value as NarrativeCustomization['psychologicalDepth'],
              )
            }
            className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
          >
            <option value="leve">Leve (foco em ações)</option>
            <option value="media">Média</option>
            <option value="profunda">Profunda (subtexto e emoções)</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[var(--elly-muted)] mb-1">
            Ritmo da narrativa
          </label>
          <select
            value={current.narrativePace}
            onChange={(e) =>
              update('narrativePace', e.target.value as NarrativeCustomization['narrativePace'])
            }
            className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
          >
            <option value="lento">Lento e contemplativo</option>
            <option value="equilibrado">Equilibrado</option>
            <option value="dinamico">Dinâmico e ágil</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[var(--elly-muted)] mb-1">
            Participação do narrador
          </label>
          <select
            value={current.narratorParticipation}
            onChange={(e) =>
              update(
                'narratorParticipation',
                e.target.value as NarrativeCustomization['narratorParticipation'],
              )
            }
            className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
          >
            <option value="minima">Mínima (quase invisível)</option>
            <option value="equilibrada">Equilibrada</option>
            <option value="presente">Presente e descritivo</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[var(--elly-muted)] mb-1">
            Limite de personagens ativos por cena
          </label>
          <select
            value={current.activeCharacterLimit}
            onChange={(e) => update('activeCharacterLimit', Number(e.target.value))}
            className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
          >
            <option value={0}>Sem limite</option>
            <option value={2}>Até 2 personagens</option>
            <option value={3}>Até 3 personagens</option>
            <option value={4}>Até 4 personagens</option>
            <option value={6}>Até 6 personagens</option>
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-3 space-y-2">
        <div>
          <p className="text-xs font-semibold text-purple-100">RPG e múltiplas vozes</p>
          <p className="mt-0.5 text-[11px] text-[var(--elly-muted)]">
            Organiza a cena por personagens ativos, papéis e prioridades narrativas.
          </p>
        </div>
        <label className="flex items-start gap-2 text-xs text-[var(--elly-text)] cursor-pointer">
          <input
            type="checkbox"
            checked={current.rpgMode}
            onChange={(e) => onChange({ ...current, rpgMode: e.target.checked })}
            className="mt-0.5 h-4 w-4 rounded accent-purple-500"
          />
          <span><strong>Ativar modo RPG</strong> — turnos e reações de vários personagens.</span>
        </label>
        <label className="flex items-start gap-2 text-xs text-[var(--elly-text)] cursor-pointer">
          <input
            type="checkbox"
            checked={current.hierarchicalViewpoints}
            onChange={(e) => onChange({ ...current, hierarchicalViewpoints: e.target.checked })}
            className="mt-0.5 h-4 w-4 rounded accent-purple-500"
          />
          <span><strong>Respeitar hierarquia de pontos de vista</strong> — prioridade aos papéis principais antes dos secundários.</span>
        </label>
        <label className="flex items-start gap-2 text-xs text-[var(--elly-text)] cursor-pointer">
          <input
            type="checkbox"
            checked={current.speakerFormatting}
            onChange={(e) => onChange({ ...current, speakerFormatting: e.target.checked })}
            className="mt-0.5 h-4 w-4 rounded accent-purple-500"
          />
          <span><strong>Identificar falas</strong> — nome em negrito e na cor escolhida para o personagem.</span>
        </label>
      </div>

      <div>
        <div className="flex items-center justify-between text-[11px] text-[var(--elly-muted)] mb-1">
          <span>Intensidade emocional</span>
          <span className="font-mono-tabular text-purple-200">
            Nível {current.emotionalIntensity}/4
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {([1, 2, 3, 4] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => update('emotionalIntensity', lvl)}
              className={`min-h-[34px] rounded-lg border text-xs font-semibold transition-colors ${
                current.emotionalIntensity === lvl
                  ? 'border-purple-500 bg-purple-600/35 text-white'
                  : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
