import React, { useEffect, useState } from 'react';

interface LoadingPageProps {
  onComplete: () => void;
}

const BOOT_STEPS = [
  'Initializing rendering pipeline...',
  'Compiling procedural PBR textures & foliage cards...',
  'Loading Pacific-Northwest forest & Northbridge city...',
  'Calibrating weapons, audio synth & AI patrol paths...',
  'Mounting saved custom assets & studio extensions...',
  'Ready.',
];

export const LoadingPage: React.FC<LoadingPageProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const duration = 1650;
    let frame = 0;
    let done = false;
    let finishTimer = 0;

    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(finishTimer);
      onComplete();
    };

    const tick = () => {
      if (done) return;
      const elapsed = performance.now() - start;
      const pct = Math.min(100, (elapsed / duration) * 100);
      setProgress(pct);
      setStepIdx(Math.min(BOOT_STEPS.length - 1, Math.floor((pct / 100) * BOOT_STEPS.length)));
      if (pct < 100) {
        frame = requestAnimationFrame(tick);
      } else {
        finishTimer = window.setTimeout(finish, 180);
      }
    };
    frame = requestAnimationFrame(tick);
    const safetyTimer = window.setTimeout(finish, 2600);
    return () => {
      done = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(finishTimer);
      window.clearTimeout(safetyTimer);
    };
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080c12] px-6 text-slate-100">
      {/* Subtle radial atmosphere */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(226, 141, 52, 0.11) 0%, rgba(16, 26, 38, 0.45) 45%, rgba(8, 12, 18, 1) 82%)',
        }}
      />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
        <svg viewBox="0 0 420 112" className="h-auto w-[min(340px,84vw)]" role="img" aria-label="Hidden Underworld">
          <g fill="none">
            <line x1="88" y1="16" x2="132" y2="16" stroke="#e28d34" strokeWidth="2.5" />
            <text
              x="144"
              y="21"
              fill="#e28d34"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="700"
              fontSize="14"
              letterSpacing="4"
            >
              SURVIVAL ENGINE
            </text>
            <text
              x="210"
              y="66"
              textAnchor="middle"
              fill="#f4f6f8"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="800"
              fontSize="56"
              letterSpacing="3"
            >
              HIDDEN
            </text>
            <text
              x="210"
              y="106"
              textAnchor="middle"
              fill="#cbd5e1"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="700"
              fontSize="40"
              letterSpacing="4"
            >
              UNDERWORLD
            </text>
          </g>
        </svg>

        <div className="mt-10 w-full space-y-2.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#e28d34] transition-[width] duration-75"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="truncate">{BOOT_STEPS[stepIdx]}</span>
            <span className="ml-3 font-mono-num text-amber-300">{Math.round(progress)}%</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onComplete}
          className="mt-8 rounded-full border border-white/15 px-5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-amber-400/60 hover:text-white"
        >
          Skip Loading
        </button>
      </div>
    </div>
  );
};
