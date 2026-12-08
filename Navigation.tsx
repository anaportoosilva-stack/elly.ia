import React from 'react';
import {
  BookOpen,
  Compass,
  Home,
  Search,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { AppTab, UserAccount } from '../types/elly';
import { EllyLogo } from './EllyLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface NavigationProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenGlobalSearch: () => void;
  user: UserAccount;
  inChat?: boolean;
  isKeyboardOpen?: boolean;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'inicio', label: 'Início', icon: Home },
  { id: 'historias', label: 'Histórias', icon: BookOpen },
  { id: 'personagens', label: 'Personagens', icon: Users },
  { id: 'fale', label: 'Fale', icon: Sparkles },
  { id: 'tutorial', label: 'Tutorial', icon: Compass },
  { id: 'perfil', label: 'Perfil', icon: User },
];

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
  onOpenGlobalSearch,
  user,
  inChat = false,
  isKeyboardOpen = false,
}) => {
  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 border-r border-[var(--elly-border)] bg-[var(--elly-surface)]/95 backdrop-blur-md z-30">
        <div className="flex items-center justify-between px-6 py-5 border-b border-[var(--elly-border)]">
          <button
            type="button"
            onClick={() => onSelectTab('inicio')}
            className="text-left focus-visible:outline-2 focus-visible:outline-purple-500 rounded-lg"
          >
            <EllyLogo size="md" />
          </button>
        </div>

        <div className="px-3 pt-4">
          <button
            type="button"
            data-testid="global-search-trigger-desktop"
            onClick={onOpenGlobalSearch}
            className="w-full min-h-[42px] flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-purple-500/35 bg-[var(--elly-bg)]/80 text-xs font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)] hover:border-purple-500/60 transition-colors"
          >
            <span className="flex items-center gap-2.5 truncate">
              <Search className="h-4 w-4 text-purple-400 shrink-0" />
              <span className="truncate">Buscar no ELLY.ia...</span>
            </span>
          </button>
        </div>

        <nav aria-label="Navegação principal" className="flex-1 px-3 py-3 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-purple-600/20 text-purple-300 border border-purple-500/40'
                    : 'text-[var(--elly-muted)] hover:text-[var(--elly-text)] hover:bg-white/5 border border-transparent'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-purple-400' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[var(--elly-border)] space-y-3">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => onSelectTab('perfil')}
            className="w-full flex items-center gap-3 rounded-xl p-2 hover:bg-white/5 transition-colors text-left"
          >
            <div className="h-9 w-9 rounded-full bg-purple-600/30 border border-purple-500/40 flex items-center justify-center text-xs font-semibold text-purple-200 shrink-0">
              {(user.profile.callName || user.name || 'A').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[var(--elly-text)] truncate">
                {user.profile.callName || user.name}
              </p>
              <p className="text-xs text-[var(--elly-muted)] truncate">{user.email}</p>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header (hidden inside chat so ChatWorkspace header sits directly under iOS status bar) */}
      {!inChat && (
        <header className="lg:hidden sticky top-0 z-30 pt-safe px-safe border-b border-[var(--elly-border)] bg-[var(--elly-bg)]/90 backdrop-blur-md">
          <div className="flex h-12 items-center justify-between px-4">
            <button
              type="button"
              onClick={() => onSelectTab('inicio')}
              className="focus-visible:outline-2 focus-visible:outline-purple-500 rounded-lg"
            >
              <EllyLogo size="sm" />
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="global-search-trigger-mobile"
                aria-label="Busca global inteligente"
                onClick={onOpenGlobalSearch}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--elly-border)] bg-[var(--elly-surface)] text-[var(--elly-text)] hover:border-purple-500/50 transition-colors"
              >
                <Search className="h-4 w-4 text-purple-300" />
              </button>
              <button
                type="button"
                aria-label="Abrir perfil"
                onClick={() => onSelectTab('perfil')}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--elly-border)] bg-[var(--elly-surface)] text-[var(--elly-text)] hover:border-purple-500/50 transition-colors"
              >
                <User className="h-4 w-4 text-purple-300" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Mobile Bottom Tab Bar — hidden during active chat or when iOS keyboard is open */}
      {!inChat && !isKeyboardOpen && (
        <nav
          aria-label="Navegação inferior"
          data-testid="mobile-bottom-nav"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--elly-border)] bg-[var(--elly-bg)]/95 backdrop-blur-lg pb-safe px-safe"
        >
          <div className="grid grid-cols-6 items-center h-14">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`flex flex-col items-center justify-center h-full min-h-[44px] px-1 whitespace-nowrap shrink-0 ${
                    active ? 'text-purple-400' : 'text-[var(--elly-muted)] hover:text-[var(--elly-text)]'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'text-purple-400 drop-shadow-[0_0_8px_rgba(168,85,247,0.7)]' : ''}`} />
                  <span className="mt-0.5 text-[10px] font-medium tracking-tight">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
};
