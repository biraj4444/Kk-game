import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bomb,
  Car,
  Coins,
  Crosshair,
  Eye,
  Footprints,
  HeartPulse,
  LogOut,
  Megaphone,
  Moon,
  Package,
  Pause,
  Plane,
  RotateCw,
  Send,
  Shield,
  Sun,
  Sunset,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CoopChatMessage,
  CoopPlayerInfo,
  CoopRoomSummary,
  fetchOpenCoopRooms,
} from '../game/coopClient';
import { HudSnapshot, WEAPON_ORDER, WeaponId, WEAPONS } from '../game/types';
import { FreehandJoystick } from './FreehandJoystick';
import { Minimap } from './Minimap';

export interface HudCoopInfo {
  status: 'connecting' | 'connected' | 'offline';
  room: string;
  playerName: string;
  selfId: string | null;
  onlinePlayers: CoopPlayerInfo[];
  chat: CoopChatMessage[];
  latencyMs: number;
}

interface GameHudProps {
  hud: HudSnapshot;
  minimapRects: { x: number; z: number; w: number; d: number; kind: 'road' | 'building' | 'water' | 'trail' | 'enterable' | 'underground' }[];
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
  onUseMedkit: () => void;
  onThrowGrenade: () => void;
  onVehicleGas: (active: boolean) => void;
  onVehicleBrake: (active: boolean) => void;
  onVehicleHandbrake: (active: boolean) => void;
  onVehicleSteer?: (dir: -1 | 0 | 1) => void;
  onVehicleHorn: () => void;
  onExitVehicle: () => void;
  onToggleVehicleFly?: () => void;
  onVehicleClimb?: (active: boolean) => void;
  onVehicleDescend?: (active: boolean) => void;
  coopInfo?: HudCoopInfo;
  onJoinCoopRoom?: (room: string, playerName: string) => void;
  onSendCoopChat?: (text: string, kind?: 'chat' | 'ping') => void;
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
  onUseMedkit,
  onThrowGrenade,
  onVehicleGas,
  onVehicleBrake,
  onVehicleHandbrake,
  onVehicleSteer,
  onVehicleHorn,
  onExitVehicle,
  onToggleVehicleFly,
  onVehicleClimb,
  onVehicleDescend,
  coopInfo,
  onJoinCoopRoom,
  onSendCoopChat,
}) => {
  const [squadOpen, setSquadOpen] = useState(false);
  const [roomDraft, setRoomDraft] = useState(coopInfo?.room ?? hud.coopRoom ?? 'sector-04');
  const [nameDraft, setNameDraft] = useState(coopInfo?.playerName ?? 'Agent');
  const [chatDraft, setChatDraft] = useState('');
  const [openRooms, setOpenRooms] = useState<CoopRoomSummary[]>([]);

  useEffect(() => {
    if (!squadOpen) return;
    setRoomDraft(coopInfo?.room ?? hud.coopRoom ?? 'sector-04');
    setNameDraft(coopInfo?.playerName ?? 'Agent');
    let active = true;
    void fetchOpenCoopRooms().then((rooms) => {
      if (active) setOpenRooms(rooms);
    });
    const timer = window.setInterval(() => {
      void fetchOpenCoopRooms().then((rooms) => {
        if (active) setOpenRooms(rooms);
      });
    }, 6000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [squadOpen, coopInfo?.room, coopInfo?.playerName, hud.coopRoom]);

  const activeW = WEAPONS[hud.weapon];
  const activeSight = hud.isAds && !hud.inVehicle ? activeW.sightType : null;
  const coopStatus = coopInfo?.status ?? hud.coopStatus ?? 'offline';
  const coopOnlineCount = coopInfo
    ? coopInfo.onlinePlayers.length + (coopInfo.status === 'connected' ? 1 : 0)
    : hud.coopOnlineCount ?? 0;

  const bearingDeg = Math.round((hud.objectiveBearing * 180) / Math.PI);
  const compassOffset = Math.max(-90, Math.min(90, bearingDeg));

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">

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

      {/* Authentic Weapon-Specific Optical Sights / Scopes on ADS */}
      {activeSight === 'sniper' && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div
            className="relative h-[min(86vw,86vh)] w-[min(86vw,86vh)] rounded-full border-[6px] border-[#0a0d11]"
            style={{
              boxShadow:
                '0 0 0 100vmax rgba(3, 5, 8, 0.96), inset 0 0 42px 10px rgba(0, 0, 0, 0.85), inset 0 0 6px 2px rgba(130, 175, 210, 0.22)',
              background:
                'radial-gradient(circle at 38% 34%, rgba(165, 205, 235, 0.06) 0%, rgba(10, 16, 22, 0.01) 52%, rgba(2, 4, 8, 0.42) 100%)',
            }}
          >
            {/* Outer beveled optic ring */}
            <div className="absolute inset-0 rounded-full border border-slate-400/25" />

            {/* Precision Mil-Dot Duplex SVG Reticle */}
            <svg viewBox="0 0 400 400" className="h-full w-full">
              {/* Heavy outer duplex posts */}
              <line x1="0" y1="200" x2="96" y2="200" stroke="#080b0f" strokeWidth="6.5" />
              <line x1="304" y1="200" x2="400" y2="200" stroke="#080b0f" strokeWidth="6.5" />
              <line x1="200" y1="0" x2="200" y2="96" stroke="#080b0f" strokeWidth="6.5" />
              <line x1="200" y1="304" x2="200" y2="400" stroke="#080b0f" strokeWidth="6.5" />

              {/* Inner fine etched crosshairs */}
              <line x1="96" y1="200" x2="304" y2="200" stroke="rgba(12,16,22,0.88)" strokeWidth="1.25" />
              <line x1="200" y1="96" x2="200" y2="304" stroke="rgba(12,16,22,0.88)" strokeWidth="1.25" />
              <line x1="96" y1="200" x2="304" y2="200" stroke="rgba(226,232,240,0.42)" strokeWidth="0.6" />
              <line x1="200" y1="96" x2="200" y2="304" stroke="rgba(226,232,240,0.42)" strokeWidth="0.6" />

              {/* Horizontal windage mil-dots & ticks */}
              {[120, 140, 160, 180, 220, 240, 260, 280].map((x) => (
                <g key={x}>
                  <line x1={x} y1="194" x2={x} y2="206" stroke="rgba(226,232,240,0.65)" strokeWidth="1.1" />
                  <circle cx={x} cy="200" r="1.4" fill="rgba(241,245,249,0.75)" />
                </g>
              ))}

              {/* Vertical elevation/BDC drop stadia ticks */}
              {[140, 160, 180, 220, 240, 260, 280].map((y, idx) => {
                const w = y > 200 ? 6 + (idx - 2) * 3.5 : 5;
                return (
                  <g key={y}>
                    <line
                      x1={200 - w}
                      y1={y}
                      x2={200 + w}
                      y2={y}
                      stroke="rgba(226,232,240,0.7)"
                      strokeWidth="1.2"
                    />
                    <circle cx="200" cy={y} r="1.4" fill="rgba(241,245,249,0.78)" />
                  </g>
                );
              })}

              {/* Rangefinder drop labels */}
              <text x="215" y="223" fill="rgba(226,232,240,0.62)" fontSize="8" fontFamily="monospace">2</text>
              <text x="219" y="243" fill="rgba(226,232,240,0.62)" fontSize="8" fontFamily="monospace">4</text>
              <text x="223" y="263" fill="rgba(226,232,240,0.62)" fontSize="8" fontFamily="monospace">6</text>
              <text x="226" y="283" fill="rgba(226,232,240,0.62)" fontSize="8" fontFamily="monospace">8</text>

              {/* Subtle inner hold ring */}
              <circle cx="200" cy="200" r="16" fill="none" stroke="rgba(239,68,68,0.35)" strokeWidth="1" />
              {/* Illuminated red center dot */}
              <circle cx="200" cy="200" r="2.6" fill="#ef4444" />
              <circle cx="200" cy="200" r="1.1" fill="#fecaca" />
            </svg>

            {/* Optic Magnification Stamp */}
            <div className="absolute bottom-[9%] left-1/2 -translate-x-1/2 rounded bg-black/55 px-2.5 py-0.5 font-mono-num text-[10px] font-bold tracking-widest text-slate-300/85">
              8× · M24
            </div>
          </div>
        </div>
      )}

      {activeSight === 'reflex' && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="relative h-[min(28vh,188px)] w-[min(40vw,268px)]">
            {/* Hooded holographic aluminum housing */}
            <div
              className="absolute inset-0 rounded-xl border-[5px] border-[#181e26]/95"
              style={{
                boxShadow:
                  'inset 0 0 0 2px rgba(148,163,184,0.22), inset 0 0 28px rgba(16, 26, 36, 0.42), 0 0 0 1px rgba(0,0,0,0.9)',
                background: 'linear-gradient(155deg, rgba(160,210,240,0.06) 0%, rgba(15,23,32,0.01) 60%)',
              }}
            />
            {/* Top hood notch & mounting ears */}
            <div className="absolute -bottom-2.5 left-1/2 h-3 w-24 -translate-x-1/2 rounded-b bg-[#12171d] border border-slate-700/40" />
            <div className="absolute -left-1.5 top-1/2 h-14 w-2 -translate-y-1/2 rounded-l bg-[#141920]" />
            <div className="absolute -right-1.5 top-1/2 h-14 w-2 -translate-y-1/2 rounded-r bg-[#141920]" />
            {/* Crisp red EOTech holographic ring + dot */}
            <svg viewBox="0 0 120 120" className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2">
              <circle cx="60" cy="60" r="22" fill="none" stroke="rgba(239,68,68,0.88)" strokeWidth="1.9" />
              <line x1="60" y1="33" x2="60" y2="41" stroke="#ef4444" strokeWidth="1.8" />
              <line x1="60" y1="79" x2="60" y2="87" stroke="#ef4444" strokeWidth="1.8" />
              <line x1="33" y1="60" x2="41" y2="60" stroke="#ef4444" strokeWidth="1.8" />
              <line x1="79" y1="60" x2="87" y2="60" stroke="#ef4444" strokeWidth="1.8" />
              <circle cx="60" cy="60" r="2.3" fill="#ff3b30" />
              <circle cx="60" cy="60" r="0.9" fill="#ffe4e6" />
              <circle cx="60" cy="67.5" r="1.1" fill="rgba(239,68,68,0.75)" />
            </svg>
          </div>
        </div>
      )}

      {activeSight === 'ghost' && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="relative h-44 w-44">
            {/* Ghost-ring machined rear aperture */}
            <div
              className="absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-[10px] border-[#15191f]/90"
              style={{
                boxShadow: 'inset 0 0 0 1px rgba(148,163,184,0.28), 0 0 0 1px rgba(0,0,0,0.85)',
              }}
            />
            {/* Side protective wing posts */}
            <div className="absolute left-2 top-1/2 h-2.5 w-6 -translate-y-1/2 rounded-sm bg-[#15191f]/92 border border-slate-600/30" />
            <div className="absolute right-2 top-1/2 h-2.5 w-6 -translate-y-1/2 rounded-sm bg-[#15191f]/92 border border-slate-600/30" />
            <span className="absolute left-3.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-emerald-400/90" />
            <span className="absolute right-3.5 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-emerald-400/90" />
            {/* Front iron blade + bright fiber-optic bead */}
            <div className="absolute bottom-6 left-1/2 h-14 w-2 -translate-x-1/2 rounded-t bg-[#111419]/95" />
            <span className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 ring-2 ring-amber-200/45" />
          </div>
        </div>
      )}

      {activeSight === 'iron' && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="relative h-28 w-44">
            {/* Rear notched pistol iron sight */}
            <div className="absolute bottom-5 left-7 h-9 w-10 rounded-t bg-[#14181e]/92 border-t border-slate-500/30" />
            <div className="absolute bottom-5 right-7 h-9 w-10 rounded-t bg-[#14181e]/92 border-t border-slate-500/30" />
            <span className="absolute bottom-8 left-[43px] h-2 w-2 rounded-full bg-emerald-400/90" />
            <span className="absolute bottom-8 right-[43px] h-2 w-2 rounded-full bg-emerald-400/90" />
            {/* Center front post & crisp tritium dot */}
            <div className="absolute bottom-5 left-1/2 h-11 w-2.5 -translate-x-1/2 rounded-t-sm bg-[#101318]/95 border-t border-slate-400/35" />
            <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300 ring-1 ring-amber-100/60" />
          </div>
        </div>
      )}

      {/* Center dynamic crosshair (hip-fire only — hidden during ADS sights/scopes and driving) */}
      {!hud.isAds && !hud.inVehicle && (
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
          </div>
        </div>
      )}

      {/* Always-available Crisp Hitmarker X (visible in hip-fire and inside ADS sights/scope) */}
      {hud.hitMarker > 0.05 && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <svg
            viewBox="0 0 32 32"
            className="h-11 w-11"
            style={{ opacity: hud.hitMarker }}
          >
            <g
              stroke={hud.hitMarkerKill ? '#ef4444' : '#f8fafc'}
              strokeWidth="2.4"
              strokeLinecap="round"
            >
              <line x1="6" y1="6" x2="12" y2="12" />
              <line x1="26" y1="6" x2="20" y2="12" />
              <line x1="6" y1="26" x2="12" y2="20" />
              <line x1="26" y1="26" x2="20" y2="20" />
            </g>
          </svg>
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

        <div className="px-1 text-xs font-medium text-slate-200/90 drop-shadow [@media(max-height:500px)]:text-[10px]">
          <span>{hud.zoneName}</span>
          {hud.isCrouching && (
            <>
              <span className="mx-1.5 text-slate-400">·</span>
              <span className="text-amber-300">Stealth</span>
            </>
          )}
        </div>

        {/* Compact Level, Coins & Protected Boxes strip */}
        <div className="flex items-center gap-1.5 text-[10px] font-bold">
          <span
            title={hud.levelName ? `Level ${hud.level}: ${hud.levelName}` : `Level ${hud.level}`}
            className={`rounded border px-1.5 py-0.5 font-mono-num ${
              hud.level >= 2
                ? 'border-red-400/55 text-red-200'
                : 'border-sky-400/35 text-sky-200'
            }`}
            style={{ background: hud.level >= 2 ? 'rgba(32, 10, 12, 0.84)' : 'rgba(10, 14, 18, 0.72)' }}
          >
            L{hud.level}
          </span>
          <span
            className="flex items-center gap-1 rounded border border-amber-400/35 px-1.5 py-0.5 font-mono-num text-amber-200"
            style={{ background: 'rgba(10, 14, 18, 0.72)' }}
          >
            <Coins className="h-3 w-3 text-amber-400" />
            {hud.coins}
          </span>
          <span
            className="flex items-center gap-1 rounded border border-emerald-400/35 px-1.5 py-0.5 font-mono-num text-emerald-200"
            style={{ background: 'rgba(10, 14, 18, 0.72)' }}
          >
            <Package className="h-3 w-3 text-emerald-400" />
            {hud.boxesCollected}/{hud.boxesTotal}
          </span>
          {hud.isUnderground && (
            <span
              className="rounded border border-amber-400/55 px-1.5 py-0.5 tracking-wider text-amber-300"
              style={{ background: 'rgba(24, 18, 8, 0.85)' }}
            >
              UNDERGROUND
            </span>
          )}
          <button
            type="button"
            onClick={() => setSquadOpen((v) => !v)}
            className="pointer-events-auto flex items-center gap-1 rounded border border-cyan-400/40 px-1.5 py-0.5 font-mono-num text-cyan-200 hover:border-cyan-300"
            style={{ background: 'rgba(8, 18, 26, 0.84)' }}
            title="Online Co-op Squad"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                coopStatus === 'connected'
                  ? 'bg-emerald-400'
                  : coopStatus === 'connecting'
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
              }`}
            />
            <Users className="h-3 w-3 text-cyan-300" />
            <span>{coopStatus === 'connected' ? coopOnlineCount : 'OFF'}</span>
          </button>
        </div>

        {/* Toggleable Online Co-op Squad Room, Pings & Chat Drawer */}
        {squadOpen && (
          <div
            className="pointer-events-auto mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-2 rounded-lg border border-cyan-400/35 p-2.5 text-[11px] text-slate-100 shadow-xl"
            style={{ background: 'rgba(8, 13, 20, 0.94)' }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-cyan-200">
                <Users className="h-3.5 w-3.5 text-cyan-300" />
                <span>Squad Co-op</span>
                <span className="font-mono-num text-[9px] text-slate-400">
                  {coopStatus === 'connected'
                    ? `${coopInfo?.latencyMs ?? 0}ms`
                    : coopStatus}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSquadOpen(false)}
                aria-label="Close squad panel"
                className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Room / Callsign Join */}
            <form
              className="grid grid-cols-2 gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                onJoinCoopRoom?.(roomDraft, nameDraft);
              }}
            >
              <input
                type="text"
                value={nameDraft}
                maxLength={20}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Callsign"
                className="rounded border border-white/15 bg-black/45 px-2 py-1 text-[10px] text-white outline-none focus:border-cyan-400"
              />
              <input
                type="text"
                value={roomDraft}
                maxLength={24}
                onChange={(e) => setRoomDraft(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Room code"
                className="rounded border border-white/15 bg-black/45 px-2 py-1 font-mono-num text-[10px] text-white outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="col-span-2 rounded bg-cyan-500/85 px-2 py-1 text-[10px] font-bold text-[#041219] hover:bg-cyan-400"
              >
                Join / Switch Room
              </button>
            </form>

            {/* Open Rooms Quick Join */}
            {openRooms.length > 0 && (
              <div className="space-y-1">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  Active Rooms
                </div>
                <div className="flex flex-wrap gap-1">
                  {openRooms.slice(0, 6).map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => {
                        setRoomDraft(r.code);
                        onJoinCoopRoom?.(r.code, nameDraft);
                      }}
                      className={`rounded border px-1.5 py-0.5 font-mono-num text-[9px] ${
                        r.code === (coopInfo?.room ?? hud.coopRoom)
                          ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                          : 'border-white/15 bg-black/35 text-slate-300 hover:border-cyan-400/50'
                      }`}
                    >
                      {r.code} ({r.playerCount}/{r.maxPlayers})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Squad Players */}
            <div className="max-h-24 space-y-1 overflow-y-auto border-t border-white/10 pt-1.5">
              <div className="flex items-center justify-between text-[10px] text-slate-200">
                <span className="truncate font-semibold">
                  {coopInfo?.playerName ?? nameDraft} <span className="text-slate-400">(you)</span>
                </span>
                <span className="font-mono-num text-[9px] text-emerald-300">
                  {hud.health}HP · {hud.activeAction ?? 'idle'}
                </span>
              </div>
              {coopInfo?.onlinePlayers.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="truncate text-slate-200">{p.name}</span>
                  </span>
                  <span className="shrink-0 font-mono-num text-[9px] text-slate-400">
                    {p.hp}HP · {p.action} · {p.boxesCollected}B
                  </span>
                </div>
              ))}
              {(!coopInfo || coopInfo.onlinePlayers.length === 0) && (
                <div className="text-[9px] text-slate-500">
                  Share room code &ldquo;{coopInfo?.room ?? hud.coopRoom ?? 'sector-04'}&rdquo; so friends join this map.
                </div>
              )}
            </div>

            {/* Quick Pings */}
            <div className="flex gap-1 border-t border-white/10 pt-1.5">
              {['Regroup!', 'Box here!', 'Enemy!'].map((msg) => (
                <button
                  key={msg}
                  type="button"
                  onClick={() => onSendCoopChat?.(msg, 'ping')}
                  className="flex-1 rounded border border-amber-400/35 bg-amber-500/15 py-0.5 text-[9px] font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  {msg}
                </button>
              ))}
            </div>

            {/* Compact Chat Feed & Input */}
            <div className="space-y-1">
              <div className="max-h-20 space-y-0.5 overflow-y-auto rounded bg-black/40 p-1.5 text-[9px]">
                {coopInfo && coopInfo.chat.length > 0 ? (
                  coopInfo.chat.slice(-10).map((m) => (
                    <div key={m.id} className="leading-snug">
                      <span
                        className="font-semibold"
                        style={{ color: m.kind === 'system' ? '#94a3b8' : m.color }}
                      >
                        {m.kind === 'system' ? 'SYS' : m.name}:
                      </span>{' '}
                      <span className={m.kind === 'ping' ? 'font-bold text-amber-200' : 'text-slate-200'}>
                        {m.text}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-slate-500">No squad messages yet.</div>
                )}
              </div>
              <form
                className="flex gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  const msg = chatDraft.trim();
                  if (!msg) return;
                  onSendCoopChat?.(msg, 'chat');
                  setChatDraft('');
                }}
              >
                <input
                  type="text"
                  value={chatDraft}
                  maxLength={140}
                  onChange={(e) => setChatDraft(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Message squad..."
                  className="min-w-0 flex-1 rounded border border-white/15 bg-black/45 px-2 py-1 text-[10px] text-white outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  aria-label="Send squad message"
                  className="flex items-center justify-center rounded bg-cyan-500/80 px-2 text-[#041219] hover:bg-cyan-400"
                >
                  <Send className="h-3 w-3" />
                </button>
              </form>
            </div>
          </div>
        )}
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

      {/* Transient Mission Banner (hidden while driving so front view stays clear) */}
      {hud.bannerText && !hud.inVehicle && (
        <div className="pointer-events-none fixed left-1/2 top-24 -translate-x-1/2">
          <div
            className="rounded-lg border border-amber-400/35 px-4 py-2 text-center text-xs font-semibold text-amber-200"
            style={{ background: 'rgba(12, 16, 20, 0.85)' }}
          >
            {hud.bannerText}
          </div>
        </div>
      )}

      {/* Contextual Tappable Interact / Drive / Takedown Prompt */}
      {hud.promptText && (
        <div className="pointer-events-auto fixed bottom-28 left-1/2 -translate-x-1/2">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onInteractOrMelee}
            className={`flex items-center gap-1.5 rounded-lg border px-4 py-1.5 text-xs font-bold shadow-lg active:scale-95 ${
              hud.promptText.includes('Drive')
                ? 'border-sky-300/80 bg-sky-600/90 text-[#04121b]'
                : hud.promptText.includes('Exit')
                  ? 'border-amber-300/75 bg-[#2a1812]/90 text-amber-200'
                  : hud.promptText.includes('Collect')
                    ? 'border-emerald-300/80 bg-emerald-600/90 text-[#041309]'
                    : 'border-white/25 bg-[#0a0e12]/88 text-white'
            }`}
          >
            {hud.promptText.includes('Drive') && <Car className="h-3.5 w-3.5" />}
            <span>{hud.promptText}</span>
          </button>
        </div>
      )}

      {/* BOTTOM LEFT: Freehand Joystick (+ dedicated Left/Right steering buttons when driving!) */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] flex items-end gap-2 [@media(max-height:500px)]:bottom-3">
        {hud.inVehicle ? (
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onVehicleSteer?.(-1);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onVehicleSteer?.(0);
              }}
              onPointerCancel={() => onVehicleSteer?.(0)}
              aria-label="Steer left"
              className="flex h-16 w-16 items-center justify-center rounded-xl border-2 border-sky-300/70 bg-[#0b1620]/85 text-2xl font-extrabold text-sky-200 shadow-lg active:scale-95 active:bg-sky-500/40 sm:h-[72px] sm:w-[72px]"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onVehicleSteer?.(1);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onVehicleSteer?.(0);
              }}
              onPointerCancel={() => onVehicleSteer?.(0)}
              aria-label="Steer right"
              className="flex h-16 w-16 items-center justify-center rounded-xl border-2 border-sky-300/70 bg-[#0b1620]/85 text-2xl font-extrabold text-sky-200 shadow-lg active:scale-95 active:bg-sky-500/40 sm:h-[72px] sm:w-[72px]"
            >
              ▶
            </button>
            <div className="hidden sm:block">
              <FreehandJoystick onChange={onJoystick} mode="drive" />
            </div>
          </div>
        ) : (
          <FreehandJoystick onChange={onJoystick} mode="move" />
        )}
      </div>

      {/* BOTTOM CENTER: Weapon Arsenal (on foot) OR Speedometer Pill (in vehicle) */}
      {hud.inVehicle ? (
        <div
          className={`pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-lg border px-4 py-1.5 [@media(max-height:500px)]:bottom-3 ${
            hud.vehicleFlying ? 'border-cyan-400/75 shadow-lg shadow-cyan-500/20' : 'border-sky-400/40'
          }`}
          style={{ background: hud.vehicleFlying ? 'rgba(6, 20, 30, 0.88)' : 'rgba(10, 14, 18, 0.82)' }}
        >
          {hud.vehicleFlying ? (
            <Plane className="h-4 w-4 shrink-0 text-cyan-300" />
          ) : (
            <Car className="h-4 w-4 shrink-0 text-sky-400" />
          )}
          <div className="flex items-baseline gap-1">
            <span className="font-mono-num text-2xl font-extrabold leading-none text-white">
              {hud.vehicleSpeedKmh}
            </span>
            <span className="text-[10px] font-bold tracking-wider text-sky-300">KM/H</span>
          </div>
          {hud.vehicleFlying && (
            <>
              <span className="h-4 w-px bg-cyan-400/30" />
              <div className="flex items-baseline gap-1">
                <span className="text-[9px] font-bold uppercase tracking-wider text-cyan-300">ALT</span>
                <span className="font-mono-num text-base font-extrabold leading-none text-cyan-200">
                  {hud.vehicleAltitude ?? 0}m
                </span>
              </div>
            </>
          )}
          <span className="h-4 w-px bg-white/15" />
          <span className="max-w-[140px] truncate text-xs font-semibold text-slate-200">
            {hud.vehicleName ?? 'Vehicle'}
          </span>
        </div>
      ) : (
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
      )}

      {/* BOTTOM RIGHT: Driving Controls (in vehicle) OR Combat Actions (on foot) */}
      {hud.inVehicle ? (
        <div className="pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] flex items-end gap-2 [@media(max-height:500px)]:bottom-3">
          <div className="flex flex-col gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onExitVehicle}
              aria-label="Exit vehicle"
              title="Exit Vehicle (F / E)"
              className="flex h-11 w-11 flex-col items-center justify-center rounded-full border border-amber-400/60 bg-[#2a1812]/88 text-[9px] font-bold text-amber-200 active:bg-amber-500/35 sm:h-12 sm:w-12"
            >
              <LogOut className="h-4 w-4" />
              <span className="leading-none">EXIT</span>
            </button>
            <button
              type="button"
              onClick={onVehicleHorn}
              aria-label="Honk horn"
              title="Horn (H)"
              className="flex h-11 w-11 flex-col items-center justify-center rounded-full border border-white/20 bg-[#0c1218]/85 text-[9px] font-bold text-slate-200 active:bg-sky-500/30 sm:h-12 sm:w-12"
            >
              <Megaphone className="h-4 w-4" />
              <span className="leading-none">HORN</span>
            </button>
          </div>

          <div className="flex flex-col gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onToggleVehicleFly}
              aria-label={hud.vehicleFlying ? 'Disable fly mode' : 'Enable fly mode'}
              title="Toggle Fly Mode (B)"
              className={`flex h-11 w-11 flex-col items-center justify-center rounded-full border-2 text-[9px] font-extrabold tracking-wide transition-colors active:scale-95 sm:h-12 sm:w-12 ${
                hud.vehicleFlying
                  ? 'border-cyan-300 bg-cyan-500/90 text-[#04141c] shadow-lg shadow-cyan-400/35'
                  : 'border-cyan-400/60 bg-cyan-950/85 text-cyan-200 hover:bg-cyan-900/80'
              }`}
            >
              <Plane className="h-4 w-4" />
              <span className="leading-none">{hud.vehicleFlying ? 'LAND' : 'FLY'}</span>
            </button>
          </div>

          {hud.vehicleFlying ? (
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onVehicleClimb?.(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onVehicleClimb?.(false);
                }}
                onPointerCancel={() => onVehicleClimb?.(false)}
                aria-label="Fly higher"
                title="Climb (Space)"
                className="flex h-10 w-12 items-center justify-center gap-0.5 rounded-lg border border-cyan-300/80 bg-cyan-600/80 text-[10px] font-extrabold text-[#04131a] active:scale-95 active:bg-cyan-400 sm:h-11 sm:w-14"
              >
                <ArrowUp className="h-3.5 w-3.5" />
                UP
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onVehicleDescend?.(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onVehicleDescend?.(false);
                }}
                onPointerCancel={() => onVehicleDescend?.(false)}
                aria-label="Fly lower"
                title="Descend (Shift)"
                className="flex h-10 w-12 items-center justify-center gap-0.5 rounded-lg border border-sky-300/70 bg-sky-950/85 text-[10px] font-extrabold text-sky-200 active:scale-95 active:bg-sky-500/40 sm:h-11 sm:w-14"
              >
                <ArrowDown className="h-3.5 w-3.5" />
                DN
              </button>
            </div>
          ) : (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onVehicleHandbrake(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onVehicleHandbrake(false);
              }}
              onPointerCancel={() => onVehicleHandbrake(false)}
              aria-label="Handbrake drift"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-sky-400/65 bg-sky-950/80 text-[10px] font-extrabold text-sky-200 active:scale-95 active:bg-sky-500/40 sm:h-14 sm:w-14"
            >
              DRIFT
            </button>
          )}

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              onVehicleBrake(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onVehicleBrake(false);
            }}
            onPointerCancel={() => onVehicleBrake(false)}
            aria-label="Brake or reverse"
            className="flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 border-red-400/75 bg-red-950/82 text-[11px] font-extrabold tracking-wide text-red-200 active:scale-95 active:bg-red-600/50 sm:h-16 sm:w-16"
          >
            <span>BRK</span>
            <span className="text-[9px] font-semibold text-red-300/80">REV</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              onVehicleGas(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onVehicleGas(false);
            }}
            onPointerCancel={() => onVehicleGas(false)}
            aria-label="Accelerate gas pedal"
            className="flex h-16 w-16 flex-col items-center justify-center rounded-xl border-2 border-emerald-300/85 bg-emerald-600/90 text-xs font-extrabold tracking-wider text-[#06120a] shadow-lg active:scale-95 active:bg-emerald-400 sm:h-[72px] sm:w-[72px]"
          >
            GAS
          </button>
        </div>
      ) : (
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
          <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2">
            <div className="flex flex-col gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={onUseMedkit}
                disabled={hud.medkits <= 0 || (hud.health >= hud.maxHealth && hud.armor >= 100)}
                aria-label="Use medkit to heal"
                title="Medkit (Q / H)"
                className={`relative flex h-10 w-10 flex-col items-center justify-center rounded-full border text-[9px] font-bold transition-colors sm:h-11 sm:w-11 ${
                  hud.medkits > 0
                    ? 'border-emerald-400/75 bg-emerald-500/22 text-emerald-200 active:bg-emerald-500/40'
                    : 'border-white/10 bg-[#0c1218]/65 text-slate-500'
                }`}
              >
                <HeartPulse className="h-3.5 w-3.5" />
                <span className="leading-none">MED</span>
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 font-mono-num text-[9px] font-extrabold text-[#06110a]">
                  {hud.medkits}
                </span>
              </button>
              <button
                type="button"
                onClick={onThrowGrenade}
                disabled={hud.grenades <= 0}
                aria-label="Throw frag grenade"
                title="Grenade (G)"
                className={`relative flex h-10 w-10 flex-col items-center justify-center rounded-full border text-[9px] font-bold transition-colors sm:h-11 sm:w-11 ${
                  hud.grenades > 0
                    ? 'border-orange-400/75 bg-orange-500/22 text-orange-200 active:bg-orange-500/40'
                    : 'border-white/10 bg-[#0c1218]/65 text-slate-500'
                }`}
              >
                <Bomb className="h-3.5 w-3.5" />
                <span className="leading-none">GREN</span>
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 font-mono-num text-[9px] font-extrabold text-[#160b04]">
                  {hud.grenades}
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={onToggleSprint}
                aria-label="Toggle sprint"
                className={`flex h-10 w-10 items-center justify-center rounded-full border text-[10px] font-bold transition-colors sm:h-11 sm:w-11 ${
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
                className={`flex h-10 w-10 items-center justify-center rounded-full border text-[10px] font-bold transition-colors sm:h-11 sm:w-11 ${
                  hud.isCrouching
                    ? 'border-amber-400 bg-amber-500/30 text-amber-200'
                    : 'border-white/20 bg-[#0c1218]/78 text-slate-200'
                }`}
              >
                LOW
              </button>
            </div>

            <div className="flex flex-col gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={onReload}
                aria-label="Reload weapon"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[#0c1218]/78 text-slate-200 active:bg-white/20 sm:h-11 sm:w-11"
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onInteractOrMelee}
                aria-label={hud.promptText?.includes('Drive') ? 'Drive vehicle' : 'Attack or interact'}
                className={`flex h-10 w-10 flex-col items-center justify-center rounded-full border text-[9px] font-bold transition-colors sm:h-11 sm:w-11 ${
                  hud.promptText?.includes('Drive')
                    ? 'border-sky-300 bg-sky-500/85 text-[#04121b]'
                    : hud.promptText?.includes('Collect')
                      ? 'border-emerald-300 bg-emerald-500/85 text-[#041309]'
                      : hud.promptText?.includes('Door')
                        ? 'border-amber-300 bg-amber-500/35 text-amber-100'
                        : 'border-white/20 bg-[#0c1218]/78 text-slate-200 active:bg-amber-500/30'
                }`}
              >
                {hud.promptText?.includes('Drive') ? (
                  <>
                    <Car className="h-3.5 w-3.5" />
                    <span className="leading-none">CAR</span>
                  </>
                ) : hud.promptText?.includes('Collect') ? (
                  'GET'
                ) : hud.promptText?.includes('Door') ? (
                  'DOOR'
                ) : (
                  'HIT'
                )}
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
      )}
    </div>
  );
};
