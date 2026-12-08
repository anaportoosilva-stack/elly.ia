import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Ocorreu um erro inesperado na interface.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ELLY.ia][ErrorBoundary]', error, info.componentStack);
  }

  handleRecover = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-[#09080D] px-4 py-8 text-[#F5F2FF]">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#15111F] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-editorial text-xl font-semibold text-white">
                  Algo inesperado aconteceu
                </h1>
                <p className="text-xs text-[#A89FC0]">
                  Seus dados salvos continuam protegidos no banco local.
                </p>
              </div>
            </div>

            {this.state.errorMessage && (
              <div className="rounded-xl border border-white/10 bg-[#0D0A14] p-3 text-xs text-rose-200/90 break-words">
                {this.state.errorMessage}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleRecover}
                className="elly-btn-primary flex-1 min-h-[44px] rounded-xl px-4 py-2.5 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="h-4 w-4" />
                Tentar recuperar
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="flex-1 min-h-[44px] rounded-xl border border-[#2D2442] bg-[#1D172B] px-4 py-2.5 text-xs font-medium text-[#E9E2FF] hover:bg-white/10 inline-flex items-center justify-center gap-2"
              >
                <RefreshCw className="h-4 w-4" />
                Recarregar aplicativo
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
