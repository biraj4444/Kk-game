import React from 'react';
import {
  Box,
  Eye,
  LogOut,
  Moon,
  Play,
  Sliders,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MiniPreview3D } from '../components/MiniPreview3D';
import { CameraPerspective, TimeOfDayPreset } from '../game/gameConfig';
import {
  CAR_COLOR_LIST,
  CarColorId,
  CharacterGender,
  CustomModelRecord,
  DRESS_CODE_LIST,
  DressCodeId,
  GUN_SKIN_LIST,
  GunSkinId,
} from '../game/types';

interface HomePageProps {
  gender: CharacterGender;
  dressCode: DressCodeId;
  carColor: CarColorId;
  gunSkin: GunSkinId;
  activeCustomHero: CustomModelRecord | null;
  cameraMode: CameraPerspective;
  timeOfDay: TimeOfDayPreset;
  bestScore: number;
  muted: boolean;
  selectedLevel: number;
  onSelectLevel: (level: number) => void;
  onGenderChange: (g: CharacterGender) => void;
  onDressChange: (d: DressCodeId) => void;
  onCarColorChange: (c: CarColorId) => void;
  onGunSkinChange: (s: GunSkinId) => void;
  onCameraModeChange: (c: CameraPerspective) => void;
  onTimeOfDayChange: (t: TimeOfDayPreset) => void;
  onToggleMute: () => void;
  onStartGame: () => void;
  onOpenAssets: () => void;
  onOpenAdmin: () => void;
  onExit: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  gender,
  dressCode,
  carColor,
  gunSkin,
  activeCustomHero,
  cameraMode,
  timeOfDay,
  bestScore,
  muted,
  selectedLevel,
  onSelectLevel,
  onGenderChange,
  onDressChange,
  onCarColorChange,
  onGunSkinChange,
  onCameraModeChange,
  onTimeOfDayChange,
  onToggleMute,
  onStartGame,
  onOpenAssets,
  onOpenAdmin,
  onExit,
}) => {
  return (
    <div className="studio-interactive relative flex h-[100dvh] w-full flex-col justify-between overflow-x-hidden overflow-y-auto bg-[#090e14] text-slate-100">
      {/* Dramatic subtle neo-noir backdrop gradient */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            timeOfDay === 'day'
              ? 'radial-gradient(circle at 72% 40%, rgba(124, 174, 214, 0.28) 0%, rgba(17, 29, 42, 0.94) 68%)'
              : timeOfDay === 'night'
                ? 'radial-gradient(circle at 72% 40%, rgba(44, 72, 112, 0.22) 0%, rgba(6, 10, 16, 0.98) 68%)'
                : 'radial-gradient(circle at 72% 40%, rgba(226, 141, 52, 0.14) 0%, rgba(9, 14, 20, 0.96) 66%)',
        }}
      />

      {/* Header bar */}
      <header className="relative z-10 flex items-center justify-between px-6 py-5 md:px-10">
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="font-semibold tracking-wider text-amber-300 uppercase">Pacific Northwest Sector</span>
          {bestScore > 0 && (
            <>
              <span>·</span>
              <span className="font-mono-num text-slate-200">Best Score {bestScore}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/35 text-slate-200 hover:border-amber-400/60 hover:text-amber-300"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Two-Column Homepage Content */}
      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-8 px-6 py-6 md:grid-cols-12 md:px-10">
        {/* Left: Brand Lockup & Primary Navigation */}
        <section className="space-y-6 md:col-span-6">
          <div>
            <svg viewBox="0 0 420 112" className="h-auto w-[min(390px,84vw)]" role="img" aria-label="Hidden Underworld">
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
                <text x="0" y="64" fill="#f4f6f8" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="56" letterSpacing="2">
                  HIDDEN
                </text>
                <text x="0" y="106" fill="#d6dfe7" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="44" letterSpacing="3">
                  UNDERWORLD
                </text>
              </g>
            </svg>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-300/90">
              Infiltrate the timberline forest, shadow the syndicate supplier to the city depot, and build your own world bit by bit.
            </p>
          </div>

          {/* Dedicated Mission Level Selector + Action Buttons */}
          <div className="max-w-md space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              {[
                { level: 1, title: 'Level 1', name: 'Timberline Shadow' },
                { level: 2, title: 'Level 2', name: 'Red Sector Lockdown' },
              ].map((lv) => {
                const active = selectedLevel === lv.level;
                return (
                  <button
                    key={lv.level}
                    type="button"
                    onClick={() => onSelectLevel(lv.level)}
                    className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                      active
                        ? lv.level === 2
                          ? 'border-red-400/80 bg-red-500/15 text-white'
                          : 'border-amber-400/80 bg-amber-500/15 text-white'
                        : 'border-white/12 bg-black/35 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        active
                          ? lv.level === 2
                            ? 'text-red-300'
                            : 'text-amber-300'
                          : 'text-slate-400'
                      }`}
                    >
                      {lv.title}
                    </div>
                    <div className="truncate text-xs font-semibold">{lv.name}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onStartGame}
                className={`col-span-2 flex items-center justify-center gap-2.5 rounded-xl px-6 py-3.5 font-display text-xl font-bold tracking-wider transition-colors ${
                  selectedLevel === 2
                    ? 'bg-red-500 text-white hover:bg-red-400'
                    : 'bg-[#e28d34] text-[#0c1014] hover:bg-[#f0a04a]'
                }`}
              >
                <Play className="h-5 w-5 fill-current" />
                {selectedLevel === 2 ? 'Deploy Level 2' : 'Start Game'}
              </button>

            <button
              type="button"
              onClick={onOpenAssets}
              className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/60 hover:bg-amber-500/10"
            >
              <Box className="h-4 w-4 text-amber-300" />
              Assets Library
            </button>

            <button
              type="button"
              onClick={onOpenAdmin}
              className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/60 hover:bg-amber-500/10"
            >
              <Sliders className="h-4 w-4 text-amber-300" />
              Admin Studio
            </button>

            <button
              type="button"
              onClick={onExit}
              className="col-span-2 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/30 px-4 py-2.5 text-xs font-semibold text-slate-400 transition-colors hover:border-red-400/40 hover:text-red-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit Game
            </button>
          </div>
          </div>

          {/* Quick Day/Night & Camera View Controls */}
          <div className="flex max-w-md flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/40 p-1">
              {(
                [
                  { id: 'day', label: 'Day', icon: Sun },
                  { id: 'twilight', label: 'Dusk', icon: Sunset },
                  { id: 'night', label: 'Night', icon: Moon },
                ] as { id: TimeOfDayPreset; label: string; icon: React.ComponentType<{ className?: string }> }[]
              ).map((p) => {
                const Icon = p.icon;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onTimeOfDayChange(p.id)}
                    className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      timeOfDay === p.id
                        ? 'bg-[#e28d34] text-[#0c1014]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/40 p-1">
              {(['fpp', 'tpp'] as CameraPerspective[]).map((cm) => (
                <button
                  key={cm}
                  type="button"
                  onClick={() => onCameraModeChange(cm)}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase transition-colors ${
                    cameraMode === cm
                      ? 'bg-sky-500/85 text-[#081018]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  {cm}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Live 3D Operative Preview Card */}
        <section className="space-y-3 rounded-2xl border border-white/12 bg-[#0c131b]/90 p-4 md:col-span-6">
          <MiniPreview3D
            subject="hero"
            gender={gender}
            dressCode={dressCode}
            customModel={activeCustomHero}
            timeOfDay={timeOfDay}
            heightClass="h-[320px] md:h-[360px]"
          />

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-semibold text-slate-300">
              {activeCustomHero ? `Custom: ${activeCustomHero.name}` : 'Operative Rig'}
            </span>
            <div className="flex gap-1 rounded-lg bg-black/40 p-1">
              {(['man', 'woman'] as CharacterGender[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => onGenderChange(g)}
                  className={`rounded px-3 py-1 text-xs font-semibold ${
                    gender === g ? 'bg-[#e28d34] text-[#0c1014]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {g === 'man' ? 'Man' : 'Woman'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {DRESS_CODE_LIST.map((dc) => (
              <button
                key={dc.id}
                type="button"
                onClick={() => onDressChange(dc.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                  dressCode === dc.id
                    ? 'border-amber-400/80 bg-amber-500/15 text-white'
                    : 'border-white/10 bg-white/[0.02] text-slate-300 hover:border-white/25'
                }`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: dc.swatch }} />
                <span className="truncate">{dc.label.split(' ')[0]}</span>
              </button>
            ))}
          </div>

          {/* Car Colour & Gun Skin Swatches */}
          <div className="grid grid-cols-1 gap-2 border-t border-white/10 pt-2.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Car Colour</span>
                <span className="text-sky-300">
                  {CAR_COLOR_LIST.find((c) => c.id === carColor)?.label}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CAR_COLOR_LIST.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    aria-label={`Car colour ${c.label}`}
                    onClick={() => onCarColorChange(c.id)}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      carColor === c.id
                        ? 'scale-110 border-amber-300 ring-2 ring-amber-400/35'
                        : 'border-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.swatch }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Gun Skin</span>
                <span className="text-amber-300">
                  {GUN_SKIN_LIST.find((g) => g.id === gunSkin)?.label}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {GUN_SKIN_LIST.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    title={g.label}
                    aria-label={`Gun skin ${g.label}`}
                    onClick={() => onGunSkinChange(g.id)}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      gunSkin === g.id
                        ? 'scale-110 border-amber-300 ring-2 ring-amber-400/35'
                        : 'border-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: g.swatch }}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 px-6 pb-5 text-xs text-slate-500 md:px-10">
        WASD / Joystick Move · F / E Drive Car &amp; Door · W/S or GAS/BRK Drive · B Fly Car · Space / Shift Climb &amp; Descend · V FPP/TPP · N Day/Night · 1–4 Guns
      </footer>
    </div>
  );
};
