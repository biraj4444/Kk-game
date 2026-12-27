import React, { useRef } from 'react';
import {
  Crosshair,
  Eye,
  Footprints,
  Moon,
  Pause,
  RotateCw,
  Shield,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot, WEAPON_ORDER, WeaponId, WEAPONS } from '../game/types';
import { FreehandJoystick } from './FreehandJoystick';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  minimapRects: { x: number; z: number; w: number; d: number; kind: 'road' | 'building' | 'water' | 'trail' | 'enterable' }[];
  onJoystick: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFireHeld: (active: boolean) => void;
  onAdsChange: (active: boolean) => void;
  onJump: () => void;
  onToggleCrouch: () => void;
  onToggleSprint: () => void;
  onReload: () => void;
  onInteractOrMelee: () => void;
  onSelectWeapon: (w: WeaponId) => void;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleCameraMode: () => void;
  onCycleTimeOfDay: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  minimapRects,
  onJoystick,
  onLookDelta,
  onFireHeld,
  onAdsChange,
  onJump,
  onToggleCrouch,
  onToggleSprint,
  onReload,
  onInteractOrMelee,
  onSelectWeapon,
  onPause,
  onToggleMute,
  onToggleCameraMode,
  onCycleTimeOfDay,
}) => {
  const lookRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const activeW = WEAPONS[hud.weapon];
  const isSniperScoped = hud.isAds && activeW.hasScope;

  const bearingDeg = Math.round((hud.objectiveBearing * 180) / Math.PI);
  const compassOffset = Math.max(-90, Math.min(90, bearingDeg));

  const onTouchPadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return; // Mouse look is handled directly on canvas
    lookRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onTouchPadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lookRef.current || lookRef.current.id !== e.pointerId) return;
    onLookDelta(e.clientX - lookRef.current.x, e.clientY - lookRef.current.y);
    lookRef.current.x = e.clientX;
    lookRef.current.y = e.clientY;
  };
  const onTouchPadUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookRef.current && lookRef.current.id === e.pointerId) lookRef.current = null;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Right-half invisible touch look surface for mobile/touch users */}
      <div
        className="pointer-events-auto fixed inset-y-0 right-0 w-1/2 md:hidden"
        onPointerDown={onTouchPadDown}
        onPointerMove={onTouchPadMove}
        onPointerUp={onTouchPadUp}
        onPointerCancel={onTouchPadUp}
      />

      {/* Red damage edge flash */}
      {hud.damageFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: hud.damageFlash * 0.72,
            boxShadow: 'inset 0 0 110px 42px rgba(190, 32, 26, 0.85)',
          }}
        />
      )}

      {/* Full M24 Sniper Scope Reticle Overlay */}
      {isSniperScoped && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div
            className="h-[min(78vw,78vh)] w-[min(78vw,78vh)] rounded-full border-2 border-slate-300/60"
            style={{ boxShadow: '0 0 0 100vmax rgba(4, 7, 10, 0.94)' }}
          />
          <div className="fixed h-px w-[min(74vw,74vh)] bg-slate-200/75" />
          <div className="fixed h-[min(74vw,74vh)] w-px bg-slate-200/75" />
          <div className="fixed h-2 w-2 rounded-full bg-amber-400" />
        </div>
      )}

      {/* Center dynamic crosshair (hidden when sniper scope active) */}
      {!isSniperScoped && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="relative h-12 w-12">
            <span
              className="absolute left-1/2 top-1/2 h-2.5 w-[2px] -translate-x-1/2 bg-white/85"
              style={{ transform: `translate(-50%, calc(-100% - ${hud.crosshairSpread}px))` }}
            />
            <span
              className="absolute left-1/2 top-1/2 h-2.5 w-[2px] -translate-x-1/2 bg-white/85"
              style={{ transform: `translate(-50%, ${hud.crosshairSpread}px)` }}
            />
            <span
              className="absolute left-1/2 top-1/2 h-[2px] w-2.5 -translate-y-1/2 bg-white/85"
              style={{ transform: `translate(calc(-100% - ${hud.crosshairSpread}px), -50%)` }}
            />
            <span
              className="absolute left-1/2 top-1/2 h-[2px] w-2.5 -translate-y-1/2 bg-white/85"
              style={{ transform: `translate(${hud.crosshairSpread}px, -50%)` }}
            />
            <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400" />

            {/* Crisp Hitmarker X */}
            {hud.hitMarker > 0.05 && (
              <svg
                viewBox="0 0 32 32"
                className="absolute inset-0 h-full w-full"
                style={{ opacity: hud.hitMarker }}
              >
                <g
                  stroke={hud.hitMarkerKill ? '#ef4444' : '#f8fafc'}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                >
                  <line x1="7" y1="7" x2="12" y2="12" />
                  <line x1="25" y1="7" x2="20" y2="12" />
                  <line x1="7" y1="25" x2="12" y2="20" />
                  <line x1="25" y1="25" x2="20" y2="20" />
                </g>
              </svg>
            )}
          </div>
        </div>
      )}

      {/* TOP LEFT: Vitals & Zone */}
      <div className="fixed left-[max(1rem,env(safe-area-inset-left))] top-[max(0.75rem,env(safe-area-inset-top))] space-y-1.5 [@media(max-height:500px)]:space-y-1">
        <div
          className="w-48 rounded-lg border border-white/12 p-2.5 [@media(max-height:500px)]:w-40 [@media(max-height:500px)]:p-2"
          style={{ background: 'rgba(10, 14, 18, 0.72)' }}
        >
          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
            <span className="text-slate-200">Health</span>
            <span className="font-mono-num text-white">{hud.health}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-sm bg-black/55">
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${Math.max(0, Math.min(100, hud.health))}%`,
                backgroundColor: hud.health > 35 ? '#4ca86c' : '#d9483b',
              }}
            />
          </div>

          <div className="mt-2 flex items-center gap-2">
            <Shield className="h-3 w-3 text-sky-400" />
            <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-black/55">
              <div
                className="h-full bg-sky-400 transition-all duration-100"
                style={{ width: `${Math.max(0, Math.min(100, hud.armor))}%` }}
              />
            </div>
            <span className="font-mono-num text-[10px] text-sky-200">{hud.armor}</span>
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            <Footprints className="h-3 w-3 text-amber-300/80" />
            <div className="h-1 flex-1 overflow-hidden rounded-sm bg-black/55">
              <div
                className="h-full bg-amber-300/85"
                style={{ width: `${Math.max(0, Math.min(100, hud.stamina))}%` }}
              />
            </div>
          </div>
        </div>

        <div className="px-1 text-xs font-medium text-slate-200/90 drop-shadow">
          <span>{hud.zoneName}</span>
          {hud.isCrouching && (
            <>
              <span className="mx-1.5 text-slate-400">·</span>
              <span className="text-amber-300">Stealth</span>
            </>
          )}
        </div>
      </div>

      {/* TOP CENTER: Mission Objective Compass & Suspicion Meter */}
      <div className="fixed left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] flex -translate-x-1/2 flex-col items-center gap-1">
        <div
          className="flex items-center gap-2.5 rounded-lg border border-white/12 px-3.5 py-1.5 [@media(max-height:500px)]:px-2.5 [@media(max-height:500px)]:py-1"
          style={{ background: 'rgba(10, 14, 18, 0.72)' }}
        >
          <span
            className="h-2 w-2 rotate-45"
            style={{
              backgroundColor:
                hud.phase === 'ambush'
                  ? '#ef4444'
                  : hud.phase === 'shadow'
                    ? '#f5b142'
                    : '#7ca7cc',
            }}
          />
          <span className="whitespace-nowrap text-xs font-semibold text-slate-100">
            {hud.objectiveLabel}
          </span>
          <span className="font-mono-num text-xs text-amber-300">{hud.objectiveDistance}m</span>
        </div>

        {/* Directional Bearing Strip */}
        <div className="relative h-2.5 w-44 overflow-hidden rounded-full bg-black/45">
          <div className="absolute left-1/2 top-0 h-full w-px bg-white/30" />
          <div
            className="absolute top-0.5 h-1.5 w-2.5 -translate-x-1/2 rounded-sm bg-amber-400"
            style={{ left: `${50 + (compassOffset / 90) * 44}%` }}
          />
        </div>

        {/* Supplier Suspicion Gauge during Shadow Phase */}
        {hud.phase === 'shadow' && hud.suspicion > 0.02 && (
          <div
            className="flex w-44 items-center gap-2 rounded border border-amber-400/40 px-2 py-1"
            style={{ background: 'rgba(18, 12, 8, 0.82)' }}
          >
            <span className="text-[10px] font-semibold text-amber-300">Detected</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-black/60">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-red-500"
                style={{ width: `${Math.round(hud.suspicion * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* TOP RIGHT: Minimap, Score & Utility Buttons */}
      <div className="fixed right-[max(1rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] flex flex-col items-end gap-2">
        <div className="flex items-start gap-2.5">
          <div className="flex flex-col items-end gap-1 pt-1 text-right">
            <div className="text-xs text-slate-200/90 drop-shadow">
              <span className="text-slate-400">Hostiles</span>{' '}
              <span className="font-mono-num font-semibold text-white">{hud.enemiesAlive}</span>
            </div>
            <div className="text-xs text-slate-200/90 drop-shadow">
              <span className="text-slate-400">Score</span>{' '}
              <span className="font-mono-num font-semibold text-amber-300">{hud.score}</span>
            </div>
            <div className="pointer-events-auto mt-1 flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleCameraMode}
                aria-label="Toggle FPP/TPP camera"
                title={`View: ${hud.cameraMode.toUpperCase()} (V)`}
                className="flex h-8 items-center gap-1 rounded-full border border-white/15 bg-[#0c1218]/85 px-2.5 text-[10px] font-bold uppercase text-sky-300 hover:border-sky-400/70"
              >
                <Eye className="h-3 w-3" />
                {hud.cameraMode}
              </button>
              <button
                type="button"
                onClick={onCycleTimeOfDay}
                aria-label="Switch day or night"
                title={`Lighting: ${hud.timeOfDay} (N)`}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0c1218]/80 text-amber-300 hover:border-amber-400/70"
              >
                {hud.timeOfDay === 'day' ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : hud.timeOfDay === 'night' ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : (
                  <Sunset className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0c1218]/80 text-slate-200 hover:border-amber-400/60"
              >
                {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={onPause}
                aria-label="Pause game"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0c1218]/80 text-slate-200 hover:border-amber-400/60"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <Minimap
            rects={minimapRects}
            entities={hud.minimapEntities}
            playerX={hud.playerX}
            playerZ={hud.playerZ}
            playerYaw={hud.playerYaw}
          />
        </div>
      </div>

      {/* Transient Mission Banner */}
      {hud.bannerText && (
        <div className="pointer-events-none fixed left-1/2 top-24 -translate-x-1/2">
          <div
            className="rounded-lg border border-amber-400/35 px-4 py-2 text-center text-xs font-semibold text-amber-200"
            style={{ background: 'rgba(12, 16, 20, 0.85)' }}
          >
            {hud.bannerText}
          </div>
        </div>
      )}

      {/* Contextual Interact / Takedown Prompt */}
      {hud.promptText && (
        <div className="pointer-events-none fixed bottom-28 left-1/2 -translate-x-1/2">
          <div
            className="rounded-md border border-white/20 px-3.5 py-1.5 text-xs font-semibold text-white"
            style={{ background: 'rgba(10, 14, 18, 0.82)' }}
          >
            {hud.promptText}
          </div>
        </div>
      )}

      {/* BOTTOM LEFT: Freehand Circle-Shaped Joystick */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] flex flex-col items-center gap-1.5 [@media(max-height:500px)]:bottom-3">
        <FreehandJoystick onChange={onJoystick} />
      </div>

      {/* BOTTOM CENTER: Compact Weapon Arsenal Selector (1–4) */}
      <div className="pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-white/12 p-1 sm:gap-1.5 [@media(max-height:500px)]:bottom-3" style={{ background: 'rgba(10, 14, 18, 0.72)' }}>
        {WEAPON_ORDER.map((wid) => {
          const w = WEAPONS[wid];
          const active = hud.weapon === wid;
          return (
            <button
              key={wid}
              type="button"
              onClick={() => onSelectWeapon(wid)}
              className={`flex flex-col items-center rounded-md px-2 py-1 transition-colors whitespace-nowrap shrink-0 sm:px-3 sm:py-1.5 ${
                active
                  ? 'bg-[#e28d34] text-[#0c1014]'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="text-[10px] font-bold leading-none sm:text-[11px]">
                {w.slot}. {w.shortLabel}
              </span>
              <span className={`font-mono-num mt-0.5 hidden text-[10px] leading-none sm:block ${active ? 'text-[#1c130a]' : 'text-slate-400'}`}>
                {hud.ammoInMag[wid]}/{hud.ammoReserve[wid]}
              </span>
            </button>
          );
        })}
      </div>

      {/* BOTTOM RIGHT: Circular Combat Actions + Ammo Readout */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] flex flex-col items-end gap-1.5 [@media(max-height:500px)]:bottom-3">
        {/* Ammo / Reload Indicator */}
        <div
          className="flex items-baseline gap-1.5 rounded-lg border border-white/12 px-3 py-1"
          style={{ background: 'rgba(10, 14, 18, 0.74)' }}
        >
          <span className="font-mono-num text-xl font-bold leading-none text-white">
            {hud.ammoInMag[hud.weapon]}
          </span>
          <span className="font-mono-num text-xs text-slate-400">
            / {hud.ammoReserve[hud.weapon]}
          </span>
          <span className="ml-1.5 text-[11px] font-semibold text-amber-300">
            {hud.reloading ? `Reload ${Math.round(hud.reloadProgress * 100)}%` : activeW.shortLabel}
          </span>
        </div>

        {/* Circular action cluster */}
        <div className="pointer-events-auto flex items-end gap-2">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onToggleSprint}
              aria-label="Toggle sprint"
              className={`flex h-11 w-11 items-center justify-center rounded-full border text-[10px] font-bold transition-colors ${
                hud.isSprinting
                  ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                  : 'border-white/20 bg-[#0c1218]/78 text-slate-200'
              }`}
            >
              RUN
            </button>
            <button
              type="button"
              onClick={onToggleCrouch}
              aria-label="Toggle stealth crouch"
              className={`flex h-11 w-11 items-center justify-center rounded-full border text-[10px] font-bold transition-colors ${
                hud.isCrouching
                  ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                  : 'border-white/20 bg-[#0c1218]/78 text-slate-200'
              }`}
            >
              LOW
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onReload}
              aria-label="Reload weapon"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-[#0c1218]/78 text-slate-200 active:bg-white/20"
            >
              <RotateCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onInteractOrMelee}
              aria-label="Attack or interact"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-[#0c1218]/78 text-[10px] font-bold text-slate-200 active:bg-amber-500/30"
            >
              HIT
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onAdsChange(!hud.isAds);
              }}
              aria-label="Toggle aim scope"
              className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                hud.isAds
                  ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                  : 'border-white/20 bg-[#0c1218]/78 text-slate-100'
              }`}
            >
              <Crosshair className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onJump}
              aria-label="Jump"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-[#0c1218]/78 text-[10px] font-bold text-slate-100 active:bg-white/20"
            >
              JUMP
            </button>
          </div>

          {/* Primary Fire Button */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              onFireHeld(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onFireHeld(false);
            }}
            onPointerCancel={() => onFireHeld(false)}
            aria-label="Fire weapon"
            className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-300/80 bg-[#e28d34]/90 text-xs font-extrabold tracking-wide text-[#0c1014] shadow-lg active:scale-95 [@media(max-height:500px)]:h-14 [@media(max-height:500px)]:w-14"
          >
            FIRE
          </button>
        </div>
      </div>
    </div>
  );
};
