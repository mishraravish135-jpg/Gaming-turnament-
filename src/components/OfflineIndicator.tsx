import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto z-[90] flex items-center gap-2 rounded-lg border border-amber-500/40 bg-[#0D1017]/95 px-3.5 py-2 text-xs font-semibold text-amber-300 shadow-xl backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
      <span>Offline Mode — Reconnect for live matches, room details &amp; wallet updates.</span>
    </div>
  );
};
