import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Car,
  Home,
  Play,
  Sliders,
  Trash2,
  Trees,
  Upload,
  User,
} from 'lucide-react';
import { MiniPreview3D, PreviewSubject } from '../components/MiniPreview3D';
import { TimeOfDayPreset } from '../game/gameConfig';
import {
  CharacterGender,
  CustomModelRecord,
  DRESS_CODE_LIST,
  DressCodeId,
  WEAPON_ORDER,
  WEAPONS,
} from '../game/types';

interface AssetsPageProps {
  gender: CharacterGender;
  dressCode: DressCodeId;
  timeOfDay: TimeOfDayPreset;
  customModels: CustomModelRecord[];
  activeHeroModelId: string | null;
  onGenderChange: (g: CharacterGender) => void;
  onDressChange: (d: DressCodeId) => void;
  onUploadHeroModel: (file: File) => Promise<{ ok: boolean; error?: string }>;
  onSelectHeroModel: (id: string | null) => Promise<void>;
  onDeleteHeroModel: (id: string) => Promise<void>;
  onUpdateHeroModelMeta: (meta: CustomModelRecord) => void;
  onBackHome: () => void;
  onOpenAdmin: () => void;
  onStartGame: () => void;
}

export const AssetsPage: React.FC<AssetsPageProps> = ({
  gender,
  dressCode,
  timeOfDay,
  customModels,
  activeHeroModelId,
  onGenderChange,
  onDressChange,
  onUploadHeroModel,
  onSelectHeroModel,
  onDeleteHeroModel,
  onUpdateHeroModelMeta,
  onBackHome,
  onOpenAdmin,
  onStartGame,
}) => {
  const [previewSubject, setPreviewSubject] = useState<PreviewSubject>('hero');
  const [previewTime, setPreviewTime] = useState<TimeOfDayPreset>(timeOfDay);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);

  const activeMeta = customModels.find((m) => m.id === activeHeroModelId) ?? null;

  const onFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setStatus({ kind: 'err', text: 'Select a valid .glb or .gltf 3D model file.' });
      return;
    }
    setStatus({ kind: 'ok', text: `Importing ${file.name}...` });
    const res = await onUploadHeroModel(file);
    if (res.ok) {
      setPreviewSubject('hero');
      setStatus({ kind: 'ok', text: `Loaded ${file.name} and assigned as active hero.` });
    } else {
      setStatus({ kind: 'err', text: res.error ?? 'Failed to load model.' });
    }
  };

  return (
    <div className="studio-interactive flex h-[100dvh] w-full flex-col overflow-y-auto bg-[#080d13] text-slate-100">
      <input ref={glbInputRef} type="file" accept=".glb,.gltf" className="hidden" onChange={(e) => void onFilePick(e)} />

      {/* Header */}
      <header className="flex items-center justify-between border-b border-white/12 bg-[#0b1118] px-6 py-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400/50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-wide text-white">Assets Library</h1>
            <p className="text-xs text-slate-400">Preview &amp; customize characters, trees, houses, vehicles, and uploaded 3D models.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAdmin}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/60"
          >
            <Sliders className="h-3.5 w-3.5 text-amber-300" />
            Admin Studio
          </button>
          <button
            type="button"
            onClick={onStartGame}
            className="flex items-center gap-1.5 rounded-lg bg-[#e28d34] px-4 py-2 text-xs font-bold text-[#0c1014] hover:bg-[#f0a04a]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Play
          </button>
        </div>
      </header>

      {status && (
        <div
          className={`px-6 py-2 text-xs ${
            status.kind === 'ok' ? 'bg-emerald-950/50 text-emerald-200' : 'bg-red-950/50 text-red-200'
          }`}
        >
          {status.text}
        </div>
      )}

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-6 p-6 lg:grid-cols-12">
        {/* Left: Interactive Asset Category Selector + Large 3D Mini Preview */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'hero', label: 'Hero', icon: User },
                  { id: 'tree', label: 'Douglas Fir', icon: Trees },
                  { id: 'house', label: 'Cabin / House', icon: Home },
                  { id: 'vehicle', label: 'Vehicle', icon: Car },
                ] as { id: PreviewSubject; label: string; icon: React.ComponentType<{ className?: string }> }[]
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreviewSubject(item.id)}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      previewSubject === item.id
                        ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                        : 'border-white/10 bg-[#0d141c] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-1 rounded-lg border border-white/10 bg-black/40 p-1">
              {(['day', 'twilight', 'night'] as TimeOfDayPreset[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPreviewTime(t)}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    previewTime === t ? 'bg-[#e28d34] text-[#0c1014]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <MiniPreview3D
            subject={previewSubject}
            gender={gender}
            dressCode={dressCode}
            customModel={previewSubject === 'hero' ? activeMeta : null}
            timeOfDay={previewTime}
            heightClass="h-[380px]"
          />

          {/* Weapon Catalog Snapshot */}
          <div className="rounded-xl border border-white/10 bg-[#0c131b] p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Arsenal Specifications (editable in src/game/types.ts)
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {WEAPON_ORDER.map((wid) => {
                const w = WEAPONS[wid];
                return (
                  <div key={wid} className="rounded-lg border border-white/10 bg-black/35 p-2.5">
                    <div className="text-xs font-semibold text-amber-200">{w.label}</div>
                    <div className="mt-1 space-y-0.5 font-mono-num text-[10px] text-slate-400">
                      <div>DMG: {w.damage}</div>
                      <div>MAG: {w.magSize}</div>
                      <div>RNG: {w.range}m</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right: Custom 3D Uploader, Wardrobe & Saved Model Library */}
        <section className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-dashed border-amber-400/45 bg-amber-500/[0.06] p-5 text-center">
            <Box className="mx-auto h-7 w-7 text-amber-300" />
            <h2 className="mt-2 text-sm font-semibold text-white">Upload Custom 3D Asset (.glb / .gltf)</h2>
            <p className="mt-1 text-xs text-slate-400">
              Automatically normalized to human height and saved locally in browser IndexedDB for long-term reuse.
            </p>
            <button
              type="button"
              onClick={() => glbInputRef.current?.click()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#e28d34] px-4 py-2 text-xs font-bold text-[#0c1014] hover:bg-[#f0a04a]"
            >
              <Upload className="h-3.5 w-3.5" />
              Import .GLB / .GLTF
            </button>
          </div>

          {activeMeta && (
            <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4">
              <div className="flex items-center justify-between">
                <span className="truncate font-mono-num text-xs font-semibold text-emerald-200">
                  Active: {activeMeta.name}
                </span>
                <button
                  type="button"
                  onClick={() => void onSelectHeroModel(null)}
                  className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-white/10"
                >
                  Revert Default
                </button>
              </div>
              <label className="block text-[11px] text-slate-300">
                <div className="flex justify-between">
                  <span>Scale</span>
                  <span className="font-mono-num">{activeMeta.scale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.4}
                  step={0.05}
                  value={activeMeta.scale}
                  onChange={(e) => onUpdateHeroModelMeta({ ...activeMeta, scale: Number(e.target.value) })}
                  className="mt-1 w-full accent-amber-400"
                />
              </label>
              <label className="block text-[11px] text-slate-300">
                <div className="flex justify-between">
                  <span>Height Offset (Y)</span>
                  <span className="font-mono-num">{activeMeta.yOffset.toFixed(2)}m</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={activeMeta.yOffset}
                  onChange={(e) => onUpdateHeroModelMeta({ ...activeMeta, yOffset: Number(e.target.value) })}
                  className="mt-1 w-full accent-amber-400"
                />
              </label>
              <label className="block text-[11px] text-slate-300">
                <div className="flex justify-between">
                  <span>Facing Rotation</span>
                  <span className="font-mono-num">{activeMeta.yawOffsetDeg}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={activeMeta.yawOffsetDeg}
                  onChange={(e) => onUpdateHeroModelMeta({ ...activeMeta, yawOffsetDeg: Number(e.target.value) })}
                  className="mt-1 w-full accent-amber-400"
                />
              </label>
            </div>
          )}

          {customModels.length > 0 && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#0c131b] p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Saved Custom Models ({customModels.length})
              </h3>
              {customModels.map((cm) => {
                const isSel = cm.id === activeHeroModelId;
                return (
                  <div
                    key={cm.id}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                      isSel ? 'border-emerald-400/50 bg-[#121d19]' : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono-num text-xs text-slate-100">{cm.name}</div>
                      <div className="font-mono-num text-[10px] text-slate-400">
                        {(cm.sizeBytes / 1024).toFixed(0)} KB
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void onSelectHeroModel(isSel ? null : cm.id)}
                        className={`rounded px-2.5 py-1 text-[10px] font-semibold ${
                          isSel ? 'bg-emerald-500/25 text-emerald-200' : 'bg-white/10 text-slate-200 hover:bg-amber-500/25'
                        }`}
                      >
                        {isSel ? 'Active' : 'Use'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteHeroModel(cm.id)}
                        className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-3 rounded-xl border border-white/10 bg-[#0c131b] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Built-In Operative Wardrobe</span>
              <div className="flex gap-1">
                {(['man', 'woman'] as CharacterGender[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      onGenderChange(g);
                      setPreviewSubject('hero');
                    }}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                      gender === g ? 'bg-[#e28d34] text-[#0c1014]' : 'bg-white/10 text-slate-300'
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
                  onClick={() => {
                    onDressChange(dc.id);
                    setPreviewSubject('hero');
                  }}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs ${
                    dressCode === dc.id
                      ? 'border-amber-400/80 bg-amber-500/15 text-white'
                      : 'border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: dc.swatch }} />
                  {dc.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
