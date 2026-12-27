import React from 'react';
import { Sliders, Volume2, VolumeX } from 'lucide-react';
import { CharacterGender, DRESS_CODE_LIST, DressCodeId } from '../game/types';

interface TitleScreenProps {
  gender: CharacterGender;
  dressCode: DressCodeId;
  bestScore: number;
  muted: boolean;
  onGenderChange: (g: CharacterGender) => void;
  onDressChange: (d: DressCodeId) => void;
  onStart: () => void;
  onToggleMute: () => void;
  onOpenAdmin: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  gender,
  dressCode,
  bestScore,
  muted,
  onGenderChange,
  onDressChange,
  onStart,
  onToggleMute,
  onOpenAdmin,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10">
      {/* Subtle left-side scrim so title lockup reads effortlessly over live 3D forest/city bridge */}
      <div
        className="pointer-events-none fixed inset-y-0 left-0 w-[min(560px,100vw)]"
        style={{
          background:
            'linear-gradient(90deg, rgba(9, 13, 18, 0.86) 0%, rgba(9, 13, 18, 0.56) 62%, rgba(9, 13, 18, 0) 100%)',
        }}
      />

      {/* Top row: subtle audio button & best record */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="text-xs font-medium tracking-wider text-slate-300/80">
          <span>Pacific Northwest Sector</span>
          {bestScore > 0 && (
            <>
              <span className="mx-2 text-slate-500">·</span>
              <span className="font-mono-num text-amber-300/90">Best {bestScore}</span>
            </>
          )}
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAdmin}
            className="flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-[#0c1218]/85 px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
          >
            <Sliders className="h-3.5 w-3.5" />
            Admin Studio
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#0c1218]/80 text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Main Title Lockup + Live Character Wardrobe */}
      <div className="relative z-10 my-auto max-w-md space-y-6">
        {/* Bespoke inline SVG Title Lockup */}
        <div>
          <svg
            viewBox="0 0 420 112"
            className="h-auto w-[min(390px,84vw)]"
            role="img"
            aria-label="Hidden Underworld"
          >
            <g fill="none">
              <line x1="2" y1="14" x2="48" y2="14" stroke="#e28d34" strokeWidth="2.5" />
              <text
                x="58"
                y="19"
                fill="#e28d34"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize="14"
                letterSpacing="4.5"
              >
                SHADOW OPERATIONS
              </text>
              <text
                x="0"
                y="64"
                fill="#f4f6f8"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="800"
                fontSize="56"
                letterSpacing="2"
              >
                HIDDEN
              </text>
              <text
                x="0"
                y="106"
                fill="#d6dfe7"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize="44"
                letterSpacing="3"
              >
                UNDERWORLD
              </text>
            </g>
          </svg>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-300/90">
            Track the syndicate supplier from the dark forest cabin to the city dealer depot and eliminate the network.
          </p>
        </div>

        {/* Operative Profile & Dress Code selector (updates 3D hero live!) */}
        <div className="pointer-events-auto space-y-3 rounded-xl border border-white/12 bg-[#0b1117]/82 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">Operative</span>
            <div className="flex gap-1 rounded-lg bg-black/40 p-1">
              {(['man', 'woman'] as CharacterGender[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => onGenderChange(g)}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    gender === g
                      ? 'bg-[#e28d34] text-[#0c1014]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {g === 'man' ? 'Man' : 'Woman'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {DRESS_CODE_LIST.map((dc) => {
              const active = dressCode === dc.id;
              return (
                <button
                  key={dc.id}
                  type="button"
                  onClick={() => onDressChange(dc.id)}
                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                    active
                      ? 'border-amber-400/80 bg-amber-500/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
                    style={{ backgroundColor: dc.swatch }}
                  />
                  <span className="truncate text-xs font-medium">{dc.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Play Action */}
        <div className="pointer-events-auto flex items-center gap-4">
          <button
            type="button"
            onClick={onStart}
            className="rounded-lg bg-[#e28d34] px-8 py-3.5 font-display text-xl font-bold tracking-wider text-[#0c1014] transition-colors hover:bg-[#f0a04a] whitespace-nowrap shrink-0"
          >
            Deploy Now
          </button>
        </div>
      </div>

      {/* Flat single-line control hint */}
      <div className="relative z-10 text-xs text-slate-300/75">
        WASD or Joystick Move · Drag Mouse Aim · Click Fire · Right-Click Scope · Space Jump · C Stealth · F Takedown / Door · 1–4 Guns
      </div>
    </div>
  );
};
