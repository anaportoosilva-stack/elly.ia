import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface OfflineIndicatorProps {
  pendingCount?: number;
  syncing?: boolean;
  onRetrySync?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  pendingCount = 0,
  syncing = false,
  onRetrySync,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && pendingCount === 0 && !syncing) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/95 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md lg:bottom-4"
    >
      {!isOnline ? (
        <>
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>
            Offline — cache local ativo
            {pendingCount > 0 ? ` (${pendingCount} pendente${pendingCount > 1 ? 's' : ''})` : ''}
          </span>
        </>
      ) : (
        <>
          <RefreshCw className={`h-3.5 w-3.5 shrink-0 text-purple-300 ${syncing ? 'animate-spin' : ''}`} />
          <span>
            {syncing
              ? 'Sincronizando alterações pendentes...'
              : `${pendingCount} alteração(ões) pendente(s)`}
          </span>
          {!syncing && onRetrySync && (
            <button
              type="button"
              onClick={onRetrySync}
              className="ml-1 rounded-md bg-purple-600/80 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-purple-500"
            >
              Sincronizar
            </button>
          )}
        </>
      )}
    </div>
  );
};
