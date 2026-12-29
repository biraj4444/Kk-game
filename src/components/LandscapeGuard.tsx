import React, { useEffect, useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';

/**
 * Safely requests fullscreen + landscape lock on supported mobile/tablet browsers.
 * Never throws or blocks if the device/iframe restricts orientation lock.
 */
export async function tryEnterLandscape(): Promise<void> {
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const isCoarse = window.matchMedia?.('(pointer: coarse)').matches;
    if (isCoarse && !document.fullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen().catch(() => undefined);
      } else if (docEl.webkitRequestFullscreen) {
        await Promise.resolve(docEl.webkitRequestFullscreen());
      }
    }
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: 'landscape' | 'landscape-primary') => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock('landscape').catch(() => undefined);
    }
  } catch {
    // Orientation lock is unsupported in some desktop/iOS browsers; ignore cleanly.
  }
}

interface LandscapeGuardProps {
  /** Allow bypassing the prompt on narrow split-screen desktop windows */
  allowBypass?: boolean;
}

export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ allowBypass = false }) => {
  const [isPortrait, setIsPortrait] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 1024;
      setIsPortrait(portrait);
      if (!portrait) setDismissed(false);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isPortrait || (allowBypass && dismissed)) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070b10] px-6 text-center text-slate-100">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/10">
        <Smartphone className="h-10 w-10 rotate-90 text-amber-300 transition-transform" />
      </div>
      <h2 className="font-display text-3xl font-bold tracking-wide text-white">
        Rotate to Horizontal Screen
      </h2>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-400">
        Hidden Underworld is designed for widescreen landscape play so your joystick, weapon controls, and 3D view have full room.
      </p>

      <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => void tryEnterLandscape()}
          className="flex items-center gap-2 rounded-xl bg-[#e28d34] px-6 py-3 font-display text-lg font-bold tracking-wider text-[#0c1014] hover:bg-[#f0a04a]"
        >
          <Maximize2 className="h-4 w-4" />
          Rotate &amp; Fullscreen
        </button>
        {allowBypass && (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-medium text-slate-300 hover:border-white/30 hover:text-white"
          >
            Continue Anyway
          </button>
        )}
      </div>
    </div>
  );
};
