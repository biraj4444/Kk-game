import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Box,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileArchive,
  Home,
  Loader2,
  Play,
  Sliders,
  Sparkles,
  Trash2,
  Trees,
  Upload,
  User,
  Wrench,
} from 'lucide-react';
import { MiniPreview3D, PreviewSubject } from '../components/MiniPreview3D';
import { SkeletonRetargetProfile } from '../game/animationRetarget';
import { TimeOfDayPreset } from '../game/gameConfig';
import { getStorageEstimate } from '../game/modStorage';
import {
  ACCEPTED_MODEL_EXTENSIONS,
  BLENDER_EXPORT_SCRIPT,
  GLTF_TRANSFORM_COMMANDS,
  THREE_LOADER_SNIPPET,
} from '../game/modelPipeline';
import {
  ACTION_STATE_LIST,
  ActionState,
  AnimationSettings,
  CAR_COLOR_LIST,
  CarColorId,
  CharacterGender,
  CustomModelRecord,
  DRESS_CODE_LIST,
  DressCodeId,
  GUN_SKIN_LIST,
  GunSkinId,
  ModelDiagnosticsSummary,
  SharedAnimPackRecord,
  WEAPON_ORDER,
  WEAPONS,
} from '../game/types';

interface UploadResult {
  ok: boolean;
  error?: string;
  advice?: string[];
  diagnostics?: ModelDiagnosticsSummary;
  modelName?: string;
}

interface AssetsPageProps {
  gender: CharacterGender;
  dressCode: DressCodeId;
  carColor: CarColorId;
  gunSkin: GunSkinId;
  timeOfDay: TimeOfDayPreset;
  customModels: CustomModelRecord[];
  activeHeroModelId: string | null;
  animSettings: AnimationSettings;
  animPacks: SharedAnimPackRecord[];
  onGenderChange: (g: CharacterGender) => void;
  onDressChange: (d: DressCodeId) => void;
  onCarColorChange: (c: CarColorId) => void;
  onGunSkinChange: (s: GunSkinId) => void;
  onUploadHeroModel: (files: File[], options?: { replaceActive?: boolean }) => Promise<UploadResult>;
  onSelectHeroModel: (id: string | null) => Promise<void>;
  onDeleteHeroModel: (id: string) => Promise<void>;
  onUpdateHeroModelMeta: (meta: CustomModelRecord) => void;
  onAnimSettingsChange: (next: AnimationSettings) => void;
  onUploadAnimPack: (files: File[]) => Promise<{ ok: boolean; error?: string; pack?: SharedAnimPackRecord }>;
  onDeleteAnimPack: (id: string) => Promise<void>;
  onBackHome: () => void;
  onOpenAdmin: () => void;
  onStartGame: () => void;
}

function CopyCodeBlock({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted clipboard WebViews
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
  };

  return (
    <div className="rounded-lg border border-white/10 bg-black/50">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
        <span className="text-[11px] font-semibold text-amber-200">{title}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-200 hover:border-amber-400/60 hover:text-amber-200"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="max-h-56 overflow-auto p-3 font-mono-num text-[10px] leading-relaxed text-slate-300">
        {code}
      </pre>
    </div>
  );
}

export const AssetsPage: React.FC<AssetsPageProps> = ({
  gender,
  dressCode,
  carColor,
  gunSkin,
  timeOfDay,
  customModels,
  activeHeroModelId,
  animSettings,
  animPacks,
  onGenderChange,
  onDressChange,
  onCarColorChange,
  onGunSkinChange,
  onUploadHeroModel,
  onSelectHeroModel,
  onDeleteHeroModel,
  onUpdateHeroModelMeta,
  onAnimSettingsChange,
  onUploadAnimPack,
  onDeleteAnimPack,
  onBackHome,
  onOpenAdmin,
  onStartGame,
}) => {
  const [previewSubject, setPreviewSubject] = useState<PreviewSubject>('hero');
  const [previewTime, setPreviewTime] = useState<TimeOfDayPreset>(timeOfDay);
  const [previewAction, setPreviewAction] = useState<ActionState>('idle');
  const [retargetInfo, setRetargetInfo] = useState<{
    profile: SkeletonRetargetProfile;
    sourceByAction: Partial<Record<ActionState, 'embedded' | 'shared_pack' | 'retargeted'>>;
  } | null>(null);
  const [isImportingPack, setIsImportingPack] = useState(false);
  const [packStatus, setPackStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [replaceActive, setReplaceActive] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [storageEst, setStorageEst] = useState<{ usedMB: number; quotaMB: number } | null>(null);
  const [status, setStatus] = useState<{
    kind: 'ok' | 'err';
    text: string;
    advice?: string[];
    diagnostics?: ModelDiagnosticsSummary;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);
  const activeMeta = customModels.find((m) => m.id === activeHeroModelId) ?? null;

  useEffect(() => {
    void getStorageEstimate().then(setStorageEst);
  }, [customModels.length]);

  const handleImportFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setIsImporting(true);
    setStatus({
      kind: 'ok',
      text:
        files.length === 1
          ? `Validating & decoding ${files[0].name}...`
          : `Bundling & validating ${files.length} files...`,
    });

    const res = await onUploadHeroModel(files, { replaceActive: replaceActive && Boolean(activeHeroModelId) });
    setIsImporting(false);

    if (res.ok) {
      setPreviewSubject('hero');
      setStatus({
        kind: 'ok',
        text: `${replaceActive && activeHeroModelId ? 'Replaced active hero with' : 'Loaded'} ${res.modelName || files[0].name}.`,
        advice: res.advice,
        diagnostics: res.diagnostics,
      });
    } else {
      setStatus({
        kind: 'err',
        text: res.error ?? 'Failed to load model.',
        advice: res.advice,
      });
    }
    void getStorageEstimate().then(setStorageEst);
  };

  const onFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    await handleImportFiles(files);
  };

  const onAnimPackPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    setIsImportingPack(true);
    setPackStatus({ kind: 'ok', text: `Importing shared animation pack ${files[0].name}...` });
    const res = await onUploadAnimPack(files);
    setIsImportingPack(false);
    if (res.ok && res.pack) {
      setPreviewSubject('hero');
      setPackStatus({
        kind: 'ok',
        text: `Pack "${res.pack.name}" ready (${res.pack.clipNames.length} clips, ${Object.keys(res.pack.mappedActions).length} actions mapped). Applied to all rigged characters.`,
      });
    } else {
      setPackStatus({ kind: 'err', text: res.error ?? 'Failed to import animation pack.' });
    }
    void getStorageEstimate().then(setStorageEst);
  };

  const activeDiag = activeMeta?.diagnostics;
  const activeActionSource = retargetInfo?.sourceByAction[previewAction] ?? 'retargeted';

  return (
    <div className="studio-interactive flex h-[100dvh] w-full flex-col overflow-y-auto bg-[#080d13] text-slate-100">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_MODEL_EXTENSIONS}
        className="hidden"
        onChange={(e) => void onFilePick(e)}
      />
      <input
        ref={packInputRef}
        type="file"
        multiple
        accept=".glb,.gltf,.bin,.fbx,.dae,.zip"
        className="hidden"
        onChange={(e) => void onAnimPackPick(e)}
      />

      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 bg-[#0b1118] px-6 py-4">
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
            <p className="text-xs text-slate-400">
              Universal 3D importer (GLB, GLTF+ZIP, Draco, Meshopt, KTX2, FBX, OBJ+MTL, STL, PLY, DAE).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/60"
          >
            <Wrench className="h-3.5 w-3.5 text-amber-300" />
            Fix Guide
          </button>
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

      {/* Import Status / Error Diagnostics Banner */}
      {status && (
        <div
          className={`border-b px-6 py-3 text-xs ${
            status.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-950/45 text-emerald-100'
              : 'border-red-500/35 bg-red-950/55 text-red-100'
          }`}
        >
          <div className="mx-auto max-w-6xl space-y-1.5">
            <div className="flex items-center gap-2 font-semibold">
              {status.kind === 'ok' ? (
                isImporting ? (
                  <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                )
              ) : (
                <AlertTriangle className="h-4 w-4 text-red-300" />
              )}
              <span>{status.text}</span>
            </div>

            {status.diagnostics && (
              <div className="flex flex-wrap gap-2 font-mono-num text-[10px] text-emerald-200/90">
                <span className="rounded bg-black/40 px-2 py-0.5 uppercase">
                  Format: {status.diagnostics.format}
                </span>
                <span className="rounded bg-black/40 px-2 py-0.5">
                  Meshes: {status.diagnostics.meshCount}
                </span>
                <span className="rounded bg-black/40 px-2 py-0.5">
                  Tris: {status.diagnostics.triangleCount.toLocaleString()}
                </span>
                <span className="rounded bg-black/40 px-2 py-0.5">
                  Textures: {status.diagnostics.textureCount}
                </span>
                <span className="rounded bg-black/40 px-2 py-0.5">
                  Anims: {status.diagnostics.animationCount}
                </span>
                {status.diagnostics.decodersUsed.length > 0 && (
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-amber-200">
                    Decoders: {status.diagnostics.decodersUsed.join(', ')}
                  </span>
                )}
              </div>
            )}

            {status.advice && status.advice.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-[11px] opacity-90">
                {status.advice.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            )}

            {status.diagnostics && status.diagnostics.warnings.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-[11px] text-amber-200">
                {status.diagnostics.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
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
            previewAction={previewAction}
            animSettings={animSettings}
            onRetargetInfo={setRetargetInfo}
          />

          {/* Universal Humanoid Animation Retargeting Studio & 16-Action Live Tester */}
          <div className="space-y-4 rounded-xl border border-sky-500/30 bg-[#0b131d] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-200">
                  <Activity className="h-4 w-4 text-sky-400" />
                  Universal Animation Retargeting &amp; Action Tester
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  One shared animation system automatically maps across Mixamo, Unreal, Unity, Blender, VRM, and Ready Player Me rigs.
                </p>
              </div>
              {retargetInfo ? (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-2.5 py-1 text-right font-mono-num text-[10px] text-emerald-200">
                  <div className="font-bold uppercase">
                    {retargetInfo.profile.rigType} · {retargetInfo.profile.mappedCount}/19 bones
                  </div>
                  <div className="text-emerald-300/80">
                    Active clip: {activeActionSource.replace('_', ' ')}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-white/10 bg-black/35 px-2.5 py-1 font-mono-num text-[10px] text-slate-300">
                  Built-In Rig · 16 actions ready
                </div>
              )}
            </div>

            {/* 16 Action Preview Buttons Grouped by Category */}
            {(['locomotion', 'combat', 'activity'] as const).map((group) => {
              const items = ACTION_STATE_LIST.filter((a) => a.group === group);
              return (
                <div key={group} className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {group}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {items.map((act) => {
                      const isActive = previewAction === act.id;
                      const src = retargetInfo?.sourceByAction[act.id];
                      const dotColor =
                        src === 'shared_pack'
                          ? 'bg-sky-400'
                          : src === 'embedded'
                            ? 'bg-emerald-400'
                            : 'bg-amber-400/80';
                      return (
                        <button
                          key={act.id}
                          type="button"
                          onClick={() => {
                            setPreviewSubject('hero');
                            setPreviewAction(act.id);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            isActive
                              ? 'border-sky-400 bg-sky-500/20 text-white'
                              : 'border-white/10 bg-black/30 text-slate-300 hover:border-white/30 hover:text-white'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                          {act.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="flex flex-wrap gap-3 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400/80" /> Retargeted shared
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" /> Shared pack
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Character embedded
              </span>
            </div>

            {/* Retargeting Controls */}
            <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
              <div className="space-y-2 text-[11px] text-slate-200">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={animSettings.enableRetargeting}
                    onChange={(e) =>
                      onAnimSettingsChange({ ...animSettings, enableRetargeting: e.target.checked })
                    }
                    className="accent-sky-400"
                  />
                  Enable automatic bone retargeting
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={animSettings.preferUploadedClips}
                    onChange={(e) =>
                      onAnimSettingsChange({ ...animSettings, preferUploadedClips: e.target.checked })
                    }
                    className="accent-sky-400"
                  />
                  Prefer character&apos;s own embedded clips
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={animSettings.stripRootMotion}
                    onChange={(e) =>
                      onAnimSettingsChange({ ...animSettings, stripRootMotion: e.target.checked })
                    }
                    className="accent-sky-400"
                  />
                  Strip root motion (keeps movement accurate)
                </label>
              </div>

              <div className="space-y-2.5 text-[11px] text-slate-300">
                <label className="block">
                  <div className="flex justify-between">
                    <span>Playback Speed</span>
                    <span className="font-mono-num text-sky-200">{animSettings.playbackSpeed.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.0}
                    step={0.05}
                    value={animSettings.playbackSpeed}
                    onChange={(e) =>
                      onAnimSettingsChange({ ...animSettings, playbackSpeed: Number(e.target.value) })
                    }
                    className="mt-1 w-full accent-sky-400"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between">
                    <span>Crossfade Blend Time</span>
                    <span className="font-mono-num text-sky-200">{animSettings.blendDuration.toFixed(2)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0.04}
                    max={0.5}
                    step={0.02}
                    value={animSettings.blendDuration}
                    onChange={(e) =>
                      onAnimSettingsChange({ ...animSettings, blendDuration: Number(e.target.value) })
                    }
                    className="mt-1 w-full accent-sky-400"
                  />
                </label>
              </div>
            </div>

            {/* Shared Animation Pack Uploader */}
            <div className="space-y-2.5 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                    Shared Animation Pack (Applies to All Characters)
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Upload one Mixamo/Blender .GLB, .FBX, .DAE, or .ZIP pack containing animations.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isImportingPack}
                  onClick={() => packInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/55 bg-sky-500/20 px-3 py-1.5 text-[11px] font-bold text-sky-100 hover:bg-sky-500/30 disabled:opacity-60"
                >
                  {isImportingPack ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  {isImportingPack ? 'Scanning...' : 'Upload Anim Pack'}
                </button>
              </div>

              {packStatus && (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] ${
                    packStatus.kind === 'ok'
                      ? 'border-sky-500/35 bg-sky-950/35 text-sky-100'
                      : 'border-red-500/35 bg-red-950/40 text-red-100'
                  }`}
                >
                  {packStatus.text}
                </div>
              )}

              {animPacks.length > 0 && (
                <div className="space-y-1.5">
                  {animPacks.map((pack) => {
                    const isSel = animSettings.activePackId === pack.id;
                    const mappedCount = Object.keys(pack.mappedActions).length;
                    return (
                      <div
                        key={pack.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                          isSel ? 'border-sky-400/60 bg-sky-950/30' : 'border-white/10 bg-black/30'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono-num text-xs text-slate-100">{pack.name}</div>
                          <div className="font-mono-num text-[10px] text-slate-400">
                            {pack.clipNames.length} clips · {mappedCount} actions mapped · {(pack.sizeBytes / 1024).toFixed(0)} KB
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onAnimSettingsChange({
                                ...animSettings,
                                activePackId: isSel ? null : pack.id,
                              })
                            }
                            className={`rounded px-2.5 py-1 text-[10px] font-semibold ${
                              isSel ? 'bg-sky-500/30 text-sky-100' : 'bg-white/10 text-slate-200 hover:bg-sky-500/25'
                            }`}
                          >
                            {isSel ? 'Active' : 'Use'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteAnimPack(pack.id)}
                            aria-label={`Delete animation pack ${pack.name}`}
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
            </div>
          </div>

          {/* Collapsible Format Guide & Direct Fix Code */}
          <div className="rounded-xl border border-white/10 bg-[#0c131b]">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-amber-200"
            >
              <span className="flex items-center gap-2">
                <Wrench className="h-3.5 w-3.5" />
                3D Model Format Guide &amp; Direct Fix Code
              </span>
              {showGuide ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showGuide && (
              <div className="space-y-4 border-t border-white/10 p-4 text-xs text-slate-300">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/20 p-3">
                    <div className="font-semibold text-emerald-200">Now Supported Automatically</div>
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-300">
                      <li><strong>.GLB</strong> (best — original &amp; optimized)</li>
                      <li><strong>Draco</strong> (offline WASM + JS fallback)</li>
                      <li><strong>Meshopt</strong> &amp; <strong>KTX2 / Basis</strong> textures</li>
                      <li><strong>.GLTF + .bin + textures</strong> (multi-file or .ZIP)</li>
                      <li><strong>.FBX</strong> (binary &amp; ASCII)</li>
                      <li><strong>.OBJ + .MTL</strong>, <strong>.STL</strong>, <strong>.PLY</strong>, <strong>.DAE</strong></li>
                    </ul>
                  </div>
                  <div className="rounded-lg border border-amber-500/25 bg-amber-950/20 p-3">
                    <div className="font-semibold text-amber-200">Right Steps Before Uploading</div>
                    <ol className="mt-1.5 list-decimal space-y-0.5 pl-4 text-[11px] text-slate-300">
                      <li>Prefer a single <strong>.glb</strong> with embedded PNG/JPG textures.</li>
                      <li>Keep textures <strong>≤ 1024×1024</strong> and tris <strong>5k–35k</strong> for mobile FPS.</li>
                      <li>Face character toward <strong>+Z</strong>, origin at feet, <strong>Y-up</strong>.</li>
                      <li>Name animations <code>Idle</code>, <code>Walk</code>, or <code>Run</code> (auto-matched).</li>
                      <li>If you have split files, select them all together or upload the <strong>.zip</strong>.</li>
                    </ol>
                  </div>
                </div>

                <CopyCodeBlock title="1. Blender Python Export Script (Guaranteed Game-Ready .GLB)" code={BLENDER_EXPORT_SCRIPT} />
                <CopyCodeBlock title="2. Fix Broken / Compressed GLB (gltf-transform CLI)" code={GLTF_TRANSFORM_COMMANDS} />
                <CopyCodeBlock title="3. Direct Three.js Loader Code (Offline Decoders)" code={THREE_LOADER_SNIPPET} />
              </div>
            )}
          </div>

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

        {/* Right: Universal Custom 3D Uploader, Diagnostics, Wardrobe & Saved Library */}
        <section className="space-y-4 lg:col-span-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleImportFiles(e.dataTransfer.files);
            }}
            className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
              isDragging
                ? 'border-emerald-400 bg-emerald-500/15'
                : 'border-amber-400/45 bg-amber-500/[0.06]'
            }`}
          >
            {isImporting ? (
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-amber-300" />
            ) : isDragging ? (
              <FileArchive className="mx-auto h-7 w-7 text-emerald-300" />
            ) : (
              <Box className="mx-auto h-7 w-7 text-amber-300" />
            )}
            <h2 className="mt-2 text-sm font-semibold text-white">
              Import 3D Model (Single, Multi-File, or .ZIP)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Supports GLB, GLTF+BIN, Draco, Meshopt, KTX2, FBX, OBJ+MTL, STL, PLY, and Collada (.DAE). Pre-validated before saving.
            </p>

            {activeHeroModelId && (
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-200">
                <input
                  type="checkbox"
                  checked={replaceActive}
                  onChange={(e) => setReplaceActive(e.target.checked)}
                  className="accent-amber-400"
                />
                Replace currently active model cleanly
              </label>
            )}

            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#e28d34] px-4 py-2 text-xs font-bold text-[#0c1014] hover:bg-[#f0a04a] disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" />
                {isImporting ? 'Validating...' : 'Choose Model / ZIP'}
              </button>
            </div>

            {storageEst && (
              <div className="mt-2.5 font-mono-num text-[10px] text-slate-400">
                Device cache: {storageEst.usedMB.toFixed(1)} MB / {Math.max(1, Math.round(storageEst.quotaMB))} MB
              </div>
            )}
          </div>

          {activeMeta && (
            <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-mono-num text-xs font-semibold text-emerald-200">
                    Active: {activeMeta.name}
                  </div>
                  <div className="font-mono-num text-[10px] text-emerald-300/75">
                    {(activeMeta.format || 'glb').toUpperCase()} · {(activeMeta.sizeBytes / 1024).toFixed(0)} KB
                    {activeMeta.companionFiles && activeMeta.companionFiles.length > 0
                      ? ` · +${activeMeta.companionFiles.length} companion files`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onSelectHeroModel(null)}
                  className="shrink-0 rounded border border-white/15 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-white/10"
                >
                  Revert Default
                </button>
              </div>

              {activeDiag && (
                <div className="rounded-lg border border-white/10 bg-black/35 p-2.5 font-mono-num text-[10px] text-slate-300">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                    <span>Meshes: {activeDiag.meshCount}</span>
                    <span>Tris: {activeDiag.triangleCount.toLocaleString()}</span>
                    <span>Materials: {activeDiag.materialCount}</span>
                    <span>Textures: {activeDiag.textureCount}</span>
                    <span>Anims: {activeDiag.animationCount}</span>
                    <span>
                      Size: {activeDiag.originalDimensions[0].toFixed(1)}×{activeDiag.originalDimensions[1].toFixed(1)}×{activeDiag.originalDimensions[2].toFixed(1)}
                    </span>
                  </div>
                  {activeDiag.decodersUsed.length > 0 && (
                    <div className="mt-1 text-amber-200">
                      Decoders: {activeDiag.decodersUsed.join(', ')}
                    </div>
                  )}
                  {activeDiag.animationNames.length > 0 && (
                    <div className="mt-1 truncate text-slate-400">
                      Clips: {activeDiag.animationNames.join(', ')}
                    </div>
                  )}
                </div>
              )}

              <label className="block text-[11px] text-slate-300">
                <div className="flex justify-between">
                  <span>Scale</span>
                  <span className="font-mono-num">{activeMeta.scale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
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
                  min={-1.5}
                  max={1.5}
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
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                      isSel ? 'border-emerald-400/50 bg-[#121d19]' : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono-num text-xs text-slate-100">{cm.name}</div>
                      <div className="font-mono-num text-[10px] text-slate-400">
                        {(cm.format || 'glb').toUpperCase()} · {(cm.sizeBytes / 1024).toFixed(0)} KB
                        {cm.diagnostics ? ` · ${cm.diagnostics.triangleCount.toLocaleString()} tris` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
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
                        aria-label={`Delete ${cm.name}`}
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
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: dc.swatch }} />
                  <span className="truncate">{dc.label}</span>
                </button>
              ))}
            </div>

            <div className="space-y-3 border-t border-white/10 pt-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                  <span>Car Paint Colour</span>
                  <span className="text-sky-300">
                    {CAR_COLOR_LIST.find((c) => c.id === carColor)?.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {CAR_COLOR_LIST.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onCarColorChange(c.id);
                        setPreviewSubject('vehicle');
                      }}
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10px] font-medium ${
                        carColor === c.id
                          ? 'border-sky-400/80 bg-sky-500/15 text-white'
                          : 'border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="h-3 w-3 shrink-0 rounded-full border border-white/20" style={{ backgroundColor: c.swatch }} />
                      <span className="truncate">{c.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                  <span>Weapon Skin</span>
                  <span className="text-amber-300">
                    {GUN_SKIN_LIST.find((g) => g.id === gunSkin)?.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {GUN_SKIN_LIST.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        onGunSkinChange(g.id);
                        setPreviewSubject('hero');
                      }}
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10px] font-medium ${
                        gunSkin === g.id
                          ? 'border-amber-400/80 bg-amber-500/15 text-white'
                          : 'border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="h-3 w-3 shrink-0 rounded-full border border-white/20" style={{ backgroundColor: g.swatch }} />
                      <span className="truncate">{g.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
