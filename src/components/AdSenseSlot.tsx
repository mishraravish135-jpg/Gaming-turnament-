import { useEffect } from 'react';
import { Eye, ShieldCheck } from 'lucide-react';
import type { AdSenseSettings, AdSenseUnitConfig } from '../types';

interface AdSenseSlotProps {
  placement: AdSenseUnitConfig['placement'];
  adsenseSettings?: AdSenseSettings;
  currentView: 'home' | 'tournaments' | 'other';
  className?: string;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const ALLOWED_PUBLIC_VIEWS = new Set<'home' | 'tournaments'>(['home', 'tournaments']);

export function AdSenseSlot({
  placement,
  adsenseSettings,
  currentView,
  className = '',
}: AdSenseSlotProps) {
  const isAllowedPublicView = ALLOWED_PUBLIC_VIEWS.has(currentView as 'home' | 'tournaments');
  const unit = adsenseSettings?.adUnits?.find(
    (u) => u.placement === placement && u.enabled
  );

  const shouldRender = Boolean(
    isAllowedPublicView &&
      adsenseSettings &&
      adsenseSettings.enabled &&
      adsenseSettings.disallowOnSensitiveViews !== false &&
      unit &&
      /^ca-pub-\d{10,20}$/.test(adsenseSettings.publisherId || '')
  );

  const isSandbox = Boolean(adsenseSettings?.sandboxMode);
  const publisherId = adsenseSettings?.publisherId || '';

  useEffect(() => {
    if (!shouldRender || isSandbox || !publisherId) return;
    if (typeof document === 'undefined') return;

    const scriptId = 'booyah-adsense-sdk';
    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
        publisherId
      )}`;
      document.head.appendChild(script);
    }

    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // AdSense script initialization may be blocked by browser ad-blockers; fail silently
    }
  }, [shouldRender, isSandbox, publisherId, placement]);

  if (!shouldRender || !unit) {
    return null;
  }

  const deviceVisibilityClass =
    unit.deviceTarget === 'desktop_only'
      ? 'hidden md:block'
      : unit.deviceTarget === 'mobile_only'
      ? 'block md:hidden'
      : 'block';

  if (isSandbox) {
    return (
      <div
        className={`${deviceVisibilityClass} rounded-xl border border-dashed border-amber-500/30 bg-[#0A0D14] px-4 py-3 ${className}`}
        data-adsense-placement={placement}
        data-adsense-mode="sandbox"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 shrink-0">
              <Eye className="h-3 w-3" />
              ADSENSE SANDBOX
            </span>
            <span className="font-medium text-slate-200 truncate">
              {unit.name} ({unit.format})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400">
            <span>Pub: {publisherId}</span>
            <span>Slot: {unit.slotId || 'Pending'}</span>
            <span className="inline-flex items-center gap-1 text-emerald-400 font-sans">
              <ShieldCheck className="h-3 w-3" />
              Safe Public Placement
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${deviceVisibilityClass} rounded-xl border border-white/[0.06] bg-[#0A0D14] p-2 overflow-hidden ${className}`}
      data-adsense-placement={placement}
      data-adsense-mode="live"
    >
      <ins
        className="adsbygoogle block w-full"
        data-ad-client={publisherId}
        data-ad-slot={unit.slotId}
        data-ad-format={unit.format}
        data-full-width-responsive={unit.responsive ? 'true' : 'false'}
      />
    </div>
  );
}
