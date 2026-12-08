import React from 'react';
import {
  ArrowRight,
  BookOpen,
  Clapperboard,
  Flame,
  FolderOpen,
  Heart,
  MessageSquare,
  Plus,
  Sparkles,
  Swords,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppTab, Character, Story, UserAccount } from '../types/elly';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeViewProps {
  user: UserAccount;
  stories: Story[];
  characters: Character[];
  generalFilesCount: number;
  onNewStory: (presetMode?: Story['writingMode']) => void;
  onOpenSimplifiedStory: () => void;
  onOpenDevelopCharacter: () => void;
  onOpenFaleComigo: () => void;
  onOpenGeneralFiles: () => void;
  onOpenStory: (story: Story) => void;
  onNavigateTab: (tab: AppTab, storiesSubTab?: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  stories,
  characters,
  generalFilesCount,
  onNewStory,
  onOpenSimplifiedStory,
  onOpenDevelopCharacter,
  onOpenFaleComigo,
  onOpenGeneralFiles,
  onOpenStory,
  onNavigateTab,
}) => {
  const firstName = (user.profile.callName || user.name || 'Autora').toUpperCase();
  const recentStories = stories.filter((s) => !s.archived && s.kind !== 'fale_comigo').slice(0, 4);
  const recentChars = characters.slice(0, 4);

  const categories = [
    { label: 'Cinema', icon: Clapperboard, action: () => onNavigateTab('historias', 'cinema') },
    { label: 'Batalha', icon: Swords, action: () => onNewStory('Batalha') },
    { label: 'Dark romance', icon: Heart, action: () => onNewStory('Dark romance') },
    { label: 'Cosmos', icon: Sparkles, action: () => onNewStory('COSMOS') },
    { label: 'Fandom', icon: BookOpen, action: () => onNewStory('Fanfic') },
    { label: 'Fale comigo', icon: Flame, action: onOpenFaleComigo },
    { label: 'Todos os modos', icon: BookOpen, action: () => onNavigateTab('historias', 'modelos') },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      {/* Hero Banner Card */}
      <section className="relative overflow-hidden rounded-3xl border border-purple-500/30 bg-[radial-gradient(circle_at_top_right,_rgba(168,85,247,0.34),_rgba(21,17,31,0.96)_60%)] p-6 sm:p-8 shadow-2xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-4">
            <p className="text-xs font-semibold tracking-[0.18em] uppercase text-purple-300">
              BEM-VINDA, {firstName}
            </p>
            <h1 className="font-editorial text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.08] text-white">
              Eu sou todas as escolhas e universos
            </h1>
            <p className="max-w-2xl text-sm sm:text-base text-[#D7CBEB] leading-relaxed">
              Ordene ou mude o caos. Escolha um universo, chame seus personagens e escreva a próxima cena comigo.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNewStory()}
                className="elly-btn-primary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Nova história
              </button>
              <button
                type="button"
                onClick={() => onNewStory('RPG')}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-purple-400/30 bg-[#0B0812]/70 px-5 py-2.5 text-sm font-medium text-white hover:border-purple-400/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Swords className="h-4 w-4 text-purple-300" />
                Novo RPG
              </button>
              <button
                type="button"
                onClick={onOpenGeneralFiles}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-purple-400/30 bg-[#0B0812]/70 px-4 py-2.5 text-sm font-medium text-purple-100 hover:border-purple-400/60 transition-colors whitespace-nowrap shrink-0"
              >
                <FolderOpen className="h-4 w-4 text-purple-300" />
                Arquivos gerais ({generalFilesCount})
              </button>
              <button
                type="button"
                onClick={onOpenFaleComigo}
                className="inline-flex min-h-[46px] items-center gap-1.5 px-3 py-2 text-sm font-medium text-purple-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span>Falar sobre enredo</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col items-start lg:items-end justify-between gap-4">
            <div className="w-full rounded-2xl border border-purple-400/20 bg-[#0B0812]/60 p-4 space-y-2">
              <p className="text-xs font-medium text-purple-300">Resumo do estúdio</p>
              <div className="grid grid-cols-2 gap-3 text-left">
                <button
                  type="button"
                  onClick={() => onNavigateTab('historias')}
                  className="rounded-xl p-2 -m-1 text-left hover:bg-purple-500/15 transition-colors focus-visible:outline-2 focus-visible:outline-purple-400"
                >
                  <p className="font-mono-tabular text-2xl font-semibold text-white">
                    {stories.filter((s) => !s.archived).length}
                  </p>
                  <p className="text-xs text-[#A79BBF]">Histórias ativas</p>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('personagens')}
                  className="rounded-xl p-2 -m-1 text-left hover:bg-purple-500/15 transition-colors focus-visible:outline-2 focus-visible:outline-purple-400"
                >
                  <p className="font-mono-tabular text-2xl font-semibold text-white">
                    {characters.length}
                  </p>
                  <p className="text-xs text-[#A79BBF]">Personagens</p>
                </button>
              </div>
            </div>
            <PWAInstallButton compact />
          </div>
        </div>
      </section>

      {/* Horizontal Category Buttons */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {categories.map((cat) => {
          const Icon = cat.icon;
          return (
            <button
              key={cat.label}
              type="button"
              onClick={cat.action}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-4 py-2 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Icon className="h-3.5 w-3.5 text-purple-400" />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Highlight Cards: História simplificada + Desenvolver personagem + Comece um novo universo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-12 rounded-2xl border border-purple-500/50 bg-[linear-gradient(135deg,rgba(168,85,247,0.24),rgba(21,17,31,0.96))] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_0_24px_rgba(168,85,247,0.16)]">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-600/30 border border-purple-400/40 text-purple-200 shrink-0">
              <Sparkles className="h-6 w-6" />
            </span>
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
                Análise automática · Fichas &amp; Tags +20
              </p>
              <h2 className="text-lg font-semibold text-white">
                História simplificada
              </h2>
              <p className="text-xs text-[#D7CBEB] leading-relaxed">
                Envie seus PDFs ou prompts em texto e deixe a IA organizar a história, separar os personagens, criar as tags e preparar o momento inicial da narrativa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSimplifiedStory}
            className="elly-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            <span>Criar história simplificada</span>
          </button>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-purple-500/45 bg-[linear-gradient(135deg,rgba(147,51,234,0.22),rgba(21,17,31,0.94))] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-600/25 border border-purple-400/30 text-purple-200 shrink-0">
              <UserPlus className="h-6 w-6" />
            </span>
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
                Referência + Criação Autoral
              </p>
              <h2 className="text-lg font-semibold text-white">
                Desenvolver personagem
              </h2>
              <p className="text-xs text-[#D7CBEB] leading-relaxed">
                Pesquise uma pessoa famosa, combine informações reais com elementos fictícios e crie um personagem único para sua história.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDevelopCharacter}
            className="elly-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <span>Começar</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onNewStory()}
          className="lg:col-span-6 elly-card rounded-2xl p-5 flex items-center justify-between gap-4 text-left hover:border-purple-500/50 transition-colors"
        >
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-400">
              Nova narrativa
            </p>
            <h2 className="text-lg font-semibold text-[var(--elly-text)]">
              Comece um novo universo
            </h2>
            <p className="text-xs text-[var(--elly-muted)]">
              Escolha o modo, o universo, tags editáveis e quem entra em cena.
            </p>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-purple-600/20 text-purple-300 shrink-0">
            <Plus className="h-5 w-5" />
          </span>
        </button>
      </div>

      {/* 4 Shortcuts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-12 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab('historias', 'cinema')}
            className="elly-card rounded-2xl p-4 text-left hover:border-purple-500/50 transition-colors space-y-2"
          >
            <Clapperboard className="h-5 w-5 text-purple-400" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--elly-text)]">Cinema ELLY.ia</h3>
              <p className="text-xs text-[var(--elly-muted)]">
                Personagens assistem e reagem sem alterar o canon.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('historias', 'conversas')}
            className="elly-card rounded-2xl p-4 text-left hover:border-purple-500/50 transition-colors space-y-2"
          >
            <MessageSquare className="h-5 w-5 text-purple-400" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--elly-text)]">Conversas</h3>
              <p className="text-xs text-[var(--elly-muted)]">
                Chats individuais e grupos com personagens.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNewStory('Fanfic')}
            className="elly-card rounded-2xl p-4 text-left hover:border-purple-500/50 transition-colors space-y-2"
          >
            <BookOpen className="h-5 w-5 text-purple-400" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--elly-text)]">Modo Fandom</h3>
              <p className="text-xs text-[var(--elly-muted)]">
                Temporadas, canon e cronologia fiel.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenFaleComigo}
            className="elly-card rounded-2xl p-4 text-left hover:border-purple-500/50 transition-colors space-y-2"
          >
            <Sparkles className="h-5 w-5 text-purple-400" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--elly-text)]">Fale Comigo</h3>
              <p className="text-xs text-[var(--elly-muted)]">
                Ideias, tags editáveis e todas as opções das histórias.
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Recent Characters & Stories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="elly-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--elly-text)]">
              Personagens recentes
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('personagens')}
              className="text-xs font-medium text-purple-400 hover:text-purple-300"
            >
              ver tudo &gt;
            </button>
          </div>
          {recentChars.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--elly-border)] p-6 text-center text-xs text-[var(--elly-muted)]">
              Sua biblioteca de personagens está vazia.
            </div>
          ) : (
            <div className="space-y-2">
              {recentChars.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onNavigateTab('personagens')}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3.5 py-2.5 text-left hover:border-purple-500/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold text-[#080610] shrink-0"
                      style={{ backgroundColor: c.color }}
                    >
                      {c.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: c.color }}>
                        {c.name}
                      </p>
                      <p className="text-xs text-[var(--elly-muted)] truncate">
                        {c.universe || c.category}
                      </p>
                    </div>
                  </div>
                  <Users className="h-4 w-4 text-[var(--elly-muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="elly-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--elly-text)]">
              Histórias e RPGs
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('historias')}
              className="text-xs font-medium text-purple-400 hover:text-purple-300"
            >
              ver tudo &gt;
            </button>
          </div>
          {recentStories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--elly-border)] p-6 text-center text-xs text-[var(--elly-muted)]">
              Nenhuma história criada ainda.
            </div>
          ) : (
            <div className="space-y-2">
              {recentStories.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onOpenStory(s)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3.5 py-2.5 text-left hover:border-purple-500/40 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--elly-text)] truncate">
                      {s.title}
                    </p>
                    <p className="text-xs text-[var(--elly-muted)] truncate">
                      {s.writingMode} · {s.universe || 'Original'} · {s.messages.length}{' '}
                      {s.messages.length === 1 ? 'mensagem' : 'mensagens'}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-purple-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
