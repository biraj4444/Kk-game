import React from 'react';
import { CharacterGender, DRESS_CODE_LIST, DressCodeId, HudSnapshot } from '../game/types';

interface ModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onNextLevel: () => void;
  onJumpLevel?: (level: number) => void;
  onExitToHome: () => void;
  onGenderChange: (g: CharacterGender) => void;
  onDressChange: (d: DressCodeId) => void;
}

function formatTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ModalOverlays: React.FC<ModalProps> = ({
  hud,
  onResume,
  onRestart,
  onNextLevel,
  onJumpLevel,
  onExitToHome,
  onGenderChange,
  onDressChange,
}) => {
  if (hud.mode === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#070a0e]/75 p-4">
        <div className="w-full max-w-md space-y-5 rounded-xl border border-white/15 bg-[#0e141b] p-6 shadow-2xl">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-wide text-white">Paused</h2>
            <p className="mt-1 text-xs text-slate-400">
              Level {hud.level}{hud.levelName ? ` · ${hud.levelName}` : ''} — {hud.zoneName} · {hud.enemiesAlive} hostiles left
            </p>
          </div>

          {/* Live Operative Wardrobe Switch inside Pause */}
          <div className="space-y-2.5 border-y border-white/10 py-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Operative</span>
              <div className="flex gap-1 rounded-lg bg-black/45 p-1">
                {(['man', 'woman'] as CharacterGender[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onGenderChange(g)}
                    className={`rounded px-3 py-1 text-xs font-semibold ${
                      hud.gender === g ? 'bg-[#e28d34] text-[#0c1014]' : 'text-slate-300'
                    }`}
                  >
                    {g === 'man' ? 'Man' : 'Woman'}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DRESS_CODE_LIST.map((dc) => (
                <button
                  key={dc.id}
                  type="button"
                  onClick={() => onDressChange(dc.id)}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                    hud.dressCode === dc.id
                      ? 'border-amber-400 bg-amber-500/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-slate-300'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-white/30"
                    style={{ backgroundColor: dc.swatch }}
                  />
                  {dc.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onResume}
                className="flex-1 rounded-lg bg-[#e28d34] py-2.5 text-sm font-bold text-[#0c1014] hover:bg-[#f0a04a]"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="flex-1 rounded-lg border border-white/15 bg-white/5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
              >
                Restart
              </button>
            </div>
            {onJumpLevel && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onJumpLevel(1)}
                  className={`rounded-lg border py-1.5 text-[11px] font-semibold ${
                    hud.level === 1
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                      : 'border-white/12 bg-black/30 text-slate-300 hover:border-amber-400/50'
                  }`}
                >
                  Level 1 · Timberline
                </button>
                <button
                  type="button"
                  onClick={() => onJumpLevel(2)}
                  className={`rounded-lg border py-1.5 text-[11px] font-semibold ${
                    hud.level === 2
                      ? 'border-red-400/60 bg-red-500/15 text-red-200'
                      : 'border-white/12 bg-black/30 text-slate-300 hover:border-red-400/50'
                  }`}
                >
                  Level 2 · Red Sector
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onExitToHome}
              className="w-full rounded-lg border border-white/10 bg-black/35 py-2 text-xs font-semibold text-slate-300 hover:border-red-400/40 hover:text-red-200"
            >
              Exit to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.mode === 'victory' || hud.mode === 'gameover') {
    const won = hud.mode === 'victory';
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#070a0e]/82 p-4">
        <div className="w-full max-w-md space-y-5 rounded-xl border border-white/15 bg-[#0e141b] p-7 text-center shadow-2xl">
          <div>
            <div className={`text-xs font-semibold tracking-wider ${won ? 'text-emerald-400' : 'text-red-400'}`}>
              {won
                ? `Level ${hud.level}${hud.levelName ? ` · ${hud.levelName}` : ''} Cleared`
                : `Operative Down · Level ${hud.level}${hud.levelName ? ` · ${hud.levelName}` : ''}`}
            </div>
            <h2 className="mt-1 font-display text-4xl font-extrabold tracking-wide text-white">
              {won ? 'Mission Complete' : 'Operation Failed'}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 border-y border-white/10 py-4 text-left">
            <div>
              <div className="text-[11px] text-slate-400">
                {won ? 'Coins Reward' : 'Total Coins'}
              </div>
              <div className="font-mono-num text-xl font-bold text-amber-300">
                {won ? `+${hud.levelRewardCoins}` : hud.coins}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">
                {won ? 'Total Coins' : 'Best Score'}
              </div>
              <div className="font-mono-num text-xl font-bold text-white">
                {won ? hud.coins : hud.bestScore}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Boxes Secured</div>
              <div className="font-mono-num text-lg font-semibold text-emerald-300">
                {hud.boxesCollected}/{hud.boxesTotal}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Eliminations</div>
              <div className="font-mono-num text-lg font-semibold text-white">
                {hud.kills} ({hud.headshots} HS)
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Score</div>
              <div className="font-mono-num text-base font-semibold text-slate-200">{hud.score}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Time</div>
              <div className="font-mono-num text-base font-semibold text-slate-200">
                {formatTime(hud.elapsedTime)}
              </div>
            </div>
          </div>

          {won && hud.stealthBonus && (
            <div className="text-xs font-medium text-emerald-300">
              Stealth tracking bonus awarded (+400 score · +100 coins)
            </div>
          )}

          <div className="flex flex-col gap-2">
            {won ? (
              <>
                <button
                  type="button"
                  onClick={onNextLevel}
                  className="w-full rounded-lg bg-emerald-500 py-3 font-display text-lg font-bold tracking-wider text-[#06110a] hover:bg-emerald-400"
                >
                  {hud.level === 1 ? 'Next Level: Red Sector (L2)' : `Next Level (${hud.level + 1})`}
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  className="w-full rounded-lg border border-amber-400/40 bg-amber-500/15 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  Replay Level
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onRestart}
                className="w-full rounded-lg bg-[#e28d34] py-3 font-display text-lg font-bold tracking-wider text-[#0c1014] hover:bg-[#f0a04a]"
              >
                Deploy Again
              </button>
            )}
            <button
              type="button"
              onClick={onExitToHome}
              className="w-full rounded-lg border border-white/15 bg-white/5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              Return to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
