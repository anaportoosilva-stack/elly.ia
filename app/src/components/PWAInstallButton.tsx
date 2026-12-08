import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return compact ? null : (
      <div className="rounded-xl border border-purple-500/30 bg-purple-950/20 px-4 py-3 text-xs text-purple-200">
        ELLY.ia já está rodando no modo App sem barra de navegador.
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="elly-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4" />
        {compact ? 'Instalar App' : 'Instalar ELLY.ia no celular'}
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#2B2242] bg-[#15111F] px-4 py-2 text-sm font-medium text-[#E9D5FF] hover:border-purple-500/60 transition-colors whitespace-nowrap shrink-0"
      >
        <Smartphone className="h-4 w-4 text-purple-400" />
        {compact ? 'Usar como App' : 'Instalar como App (sem navegador)'}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-editorial text-2xl font-semibold text-white">
                  Instalar ELLY.ia como Aplicativo
                </h3>
                <p className="mt-1 text-xs text-[#A79BBF]">
                  Abre em tela cheia sem barras do navegador.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar guia de instalação"
                onClick={() => setShowGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#A79BBF] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-[#E2D9F3]">
              {isIOS ? (
                <>
                  <p>
                    1. No Safari, toque no botão <strong>Compartilhar</strong> (ícone de quadrado com seta para cima).
                  </p>
                  <p>
                    2. Role a lista e toque em <strong>Adicionar à Tela de Início</strong>.
                  </p>
                  <p>
                    3. Abra o ícone <strong>ELLY.ia</strong> na sua tela inicial para usar em tela cheia como app nativo.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong>Android (Chrome / Edge):</strong> toque no menu <strong>⋮</strong> do navegador e escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.
                  </p>
                  <p>
                    <strong>iPhone / iPad (Safari):</strong> toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="elly-btn-primary mt-6 w-full min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-medium"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
