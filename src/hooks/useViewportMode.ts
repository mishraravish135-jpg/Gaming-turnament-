import { useEffect, useState } from 'react';

export type ViewportMode = 'mobile' | 'tablet' | 'pc';

export interface ViewportState {
  mode: ViewportMode;
  isMobile: boolean;
  isTablet: boolean;
  isPC: boolean;
  width: number;
}

function readViewportState(): ViewportState {
  if (typeof window === 'undefined') {
    return {
      mode: 'pc',
      isMobile: false,
      isTablet: false,
      isPC: true,
      width: 1280,
    };
  }
  const width = window.innerWidth || document.documentElement?.clientWidth || 1280;
  if (width < 768) {
    return { mode: 'mobile', isMobile: true, isTablet: false, isPC: false, width };
  }
  if (width < 1024) {
    return { mode: 'tablet', isMobile: false, isTablet: true, isPC: false, width };
  }
  return { mode: 'pc', isMobile: false, isTablet: false, isPC: true, width };
}

export function useViewportMode(): ViewportState {
  const [state, setState] = useState<ViewportState>(() => readViewportState());

  useEffect(() => {
    const update = () => setState(readViewportState());
    update();
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('orientationchange', update, { passive: true });
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return state;
}
