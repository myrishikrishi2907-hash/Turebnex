import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-10 left-4 z-50 flex items-center gap-2 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-3 py-1.5 text-xs font-medium text-[var(--tn-text)] shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-400" />
      <span>Offline mode active — local projects remain available</span>
    </div>
  );
};
