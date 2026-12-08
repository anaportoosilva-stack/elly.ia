import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../services/api';
import { UserAccount } from '../types/elly';
import { EllyLogo } from './EllyLogo';

interface AuthScreenProps {
  onAuthenticated: (user: UserAccount) => void;
}

const LAST_EMAIL_KEY = 'elly_last_email';

function readSavedEmail(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(LAST_EMAIL_KEY) || '';
    }
  } catch {
    // ignore storage access issues
  }
  return '';
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [email, setEmail] = useState<string>(() => readSavedEmail());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lockSeconds, setLockSeconds] = useState(0);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockSeconds((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockSeconds > 0) return;
    setError('');
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res = await api.login(cleanEmail, password);
      try {
        if (typeof window !== 'undefined' && window.localStorage && cleanEmail) {
          window.localStorage.setItem(LAST_EMAIL_KEY, cleanEmail);
        }
      } catch {
        // ignore storage quota errors
      }
      onAuthenticated(res.user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const retry = Number(err.data?.retryAfterSeconds || 60);
        setLockSeconds(retry);
      }
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] pt-safe pb-safe px-4 py-10 overflow-x-hidden flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.22),_transparent_60%)]">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <EllyLogo size="lg" />
          </div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--elly-text)]">
            Eu sou todas as escolhas e universos
          </h1>
          <p className="text-sm text-[var(--elly-muted)]">
            Histórias interativas, RPGs multipersonagem e continuidade com memória própria.
          </p>
        </div>

        <div className="elly-card rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--elly-border)] pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--elly-text)]">
              <ShieldCheck className="h-4 w-4 text-purple-400" />
              <span>Acesso privado da conta</span>
            </div>
            <span className="text-[11px] font-medium text-purple-300 bg-purple-950/50 border border-purple-500/30 rounded-md px-2 py-0.5">
              Sessão persistente
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[var(--elly-muted)] mb-1.5"
              >
                E-mail autorizado
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--elly-muted)]" />
                <input
                  id="auth-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@gmail.com"
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] pl-10 pr-3 text-base sm:text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[var(--elly-muted)] mb-1.5"
              >
                Senha
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--elly-muted)]" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha de acesso"
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] pl-10 pr-11 text-base sm:text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[var(--elly-muted)] hover:text-[var(--elly-text)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {error}
                {lockSeconds > 0 && (
                  <p className="mt-1 font-mono-tabular text-[11px] text-rose-300">
                    Desbloqueio automático em {lockSeconds}s
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || lockSeconds > 0}
              className="elly-btn-primary w-full min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Conectando...'
                  : lockSeconds > 0
                    ? `Aguarde ${lockSeconds}s...`
                    : 'Entrar no universo'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="text-center text-xs text-[var(--elly-muted)]">
            Acesso privado exclusivo. Suas histórias, personagens, memórias e chaves de IA ficam isoladas e criptografadas no servidor.
          </p>
        </div>
      </div>
    </div>
  );
};
