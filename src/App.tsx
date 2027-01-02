import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud, HudCoopInfo } from './components/GameHud';
import { LandscapeGuard, tryEnterLandscape } from './components/LandscapeGuard';
import { ModalOverlays } from './components/ModalOverlays';
import {
  classifyActionFromClipName,
  loadAnimationSettings,
  loadAnimPacksMeta,
  saveAnimationSettings,
  saveAnimPacksMeta,
} from './game/animationRetarget';
import { UnderworldEngine } from './game/engine';
import {
  BalanceSettings,
  CameraPerspective,
  loadBalanceSettings,
  loadMotionSettings,
  loadWorldMood,
  MotionSettings,
  saveBalanceSettings,
  saveMotionSettings,
  saveWorldMood,
  TimeOfDayPreset,
  WorldMoodSettings,
} from './game/gameConfig';
import { loadSceneObjects, saveSceneObjects, SceneObjectRecord } from './game/sceneObjects';
import {
  deleteModelBinary,
  loadActiveHeroModelId,
  loadCustomModelsMeta,
  loadGraphicsOverrides,
  loadModFiles,
  saveActiveHeroModelId,
  saveCustomModelsMeta,
  saveGraphicsOverrides,
  saveModelBundle,
  saveModFiles,
} from './game/modStorage';
import { buildBundleFromFiles, parseModelBundle } from './game/modelPipeline';
import { disposeObject3D } from './game/gltfNormalize';
import {
  ActionState,
  AnimationSettings,
  CarColorId,
  CharacterGender,
  CustomModelRecord,
  DressCodeId,
  GraphicsOverrides,
  GunSkinId,
  HudSnapshot,
  loadRecords,
  loadStylePrefs,
  ModFileRecord,
  ModelDiagnosticsSummary,
  saveStylePrefs,
  SharedAnimPackRecord,
  WEAPONS,
} from './game/types';
import { AdminStudioPage } from './pages/AdminStudioPage';
import { AssetsPage } from './pages/AssetsPage';
import { HomePage } from './pages/HomePage';
import { LoadingPage } from './pages/LoadingPage';

type AppPage = 'loading' | 'home' | 'game' | 'assets' | 'admin' | 'exited';

const INITIAL_HUD: HudSnapshot = {
  mode: 'playing',
  health: 100,
  maxHealth: 100,
  armor: 65,
  stamina: 100,
  weapon: 'rifle',
  ammoInMag: {
    pistol: WEAPONS.pistol.magSize,
    rifle: WEAPONS.rifle.magSize,
    shotgun: WEAPONS.shotgun.magSize,
    sniper: WEAPONS.sniper.magSize,
  },
  ammoReserve: { pistol: 75, rifle: 90, shotgun: 24, sniper: 15 },
  reloading: false,
  reloadProgress: 0,
  isAds: false,
  isCrouching: false,
  isSprinting: false,
  phase: 'investigate',
  objectiveLabel: 'Locate the Supplier in the forest',
  objectiveDistance: 50,
  objectiveBearing: 0,
  enemiesAlive: 11,
  enemiesTotal: 11,
  kills: 0,
  headshots: 0,
  score: 0,
  intelCollected: 0,
  suspicion: 0,
  supplierSpotted: false,
  supplierDistance: 50,
  zoneName: 'Blackwater Creek Crossing',
  promptText: null,
  damageFlash: 0,
  hitMarker: 0,
  hitMarkerKill: false,
  crosshairSpread: 10,
  muted: false,
  gender: 'man',
  dressCode: 'tactical',
  bestScore: 0,
  bestTime: null,
  elapsedTime: 0,
  stealthBonus: true,
  playerX: -14,
  playerZ: 1.5,
  playerYaw: 0,
  minimapEntities: [],
  bannerText: null,
  cameraMode: 'fpp',
  timeOfDay: 'twilight',
  level: 1,
  coins: 0,
  levelRewardCoins: 0,
  medkits: 2,
  grenades: 3,
  boxesCollected: 0,
  boxesTotal: 3,
  inVehicle: false,
  vehicleSpeedKmh: 0,
  vehicleName: null,
  isUnderground: false,
};

/**
 * Isolated full-page game mount.
 * Cleanly creates & disposes the 3D WebGL engine when entering/leaving the Game page
 * so Assets, Admin Studio, and Mini Previews never share or fight for WebGL contexts.
 */
function GameView({
  gender,
  dressCode,
  carColor,
  gunSkin,
  motionSettings,
  worldMood,
  balanceSettings,
  sceneObjects,
  animSettings,
  startLevel,
  onMotionSettingsUpdate,
  onWorldMoodUpdate,
  onGenderChange,
  onDressChange,
  onExitToHome,
}: {
  gender: CharacterGender;
  dressCode: DressCodeId;
  carColor: CarColorId;
  gunSkin: GunSkinId;
  motionSettings: MotionSettings;
  worldMood: WorldMoodSettings;
  balanceSettings: BalanceSettings;
  sceneObjects: SceneObjectRecord[];
  animSettings: AnimationSettings;
  startLevel: number;
  onMotionSettingsUpdate: (m: MotionSettings) => void;
  onWorldMoodUpdate: (w: WorldMoodSettings) => void;
  onGenderChange: (g: CharacterGender) => void;
  onDressChange: (d: DressCodeId) => void;
  onExitToHome: () => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UnderworldEngine | null>(null);
  const [bootState, setBootState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);
  const [coopInfo, setCoopInfo] = useState<HudCoopInfo>({
    status: 'connecting',
    room: 'sector-04',
    playerName: 'Agent',
    selfId: null,
    onlinePlayers: [],
    chat: [],
    latencyMs: 0,
  });
  const [hud, setHud] = useState<HudSnapshot>({
    ...INITIAL_HUD,
    gender,
    dressCode,
    cameraMode: motionSettings.cameraMode,
    timeOfDay: worldMood.timeOfDay,
  });
  const [minimapRects, setMinimapRects] = useState<
    { x: number; z: number; w: number; d: number; kind: 'road' | 'building' | 'water' | 'trail' | 'enterable' | 'underground' }[]
  >([]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let cancelled = false;
    let engine: UnderworldEngine | null = null;
    setBootState('loading');
    setBootError(null);

    // Paint the loading screen first before compiling textures/world so Start Game responds immediately
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      try {
        engine = new UnderworldEngine(el, (snap) => setHud(snap));
        engineRef.current = engine;
        engine.setAppearance(gender, dressCode);
        engine.applyCarColor(carColor);
        engine.applyGunSkin(gunSkin);
        engine.applyMotionSettings(motionSettings);
        engine.applyWorldMood(worldMood);
        engine.applyBalanceSettings(balanceSettings);
        engine.setAnimationSettings(animSettings);
        engine.syncSceneObjects(sceneObjects);
        engine.setCoopListener((info) => setCoopInfo(info));
        engine.setMinimapRectsListener((rects) => setMinimapRects(rects));
        setMinimapRects(engine.getMinimapRects());
        engine.startGame(startLevel);
        setBootState('ready');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start the 3D WebGL engine.';
        setBootError(msg);
        setBootState('error');
        try {
          engine?.dispose();
        } catch {
          // ignore cleanup failure
        }
        engineRef.current = null;
      }
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (engine) {
        try {
          engine.dispose();
        } catch {
          // ignore cleanup failure
        }
      }
      engineRef.current = null;
    };
    // Mount once per Game session (or retry) — live changes update via dedicated callbacks below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootAttempt]);

  const handleToggleCamera = () => {
    const next = engineRef.current?.toggleCameraMode();
    if (next) {
      onMotionSettingsUpdate({ ...motionSettings, cameraMode: next });
    }
  };

  const handleCycleTime = () => {
    const next = engineRef.current?.cycleTimeOfDay();
    if (next) {
      onWorldMoodUpdate({ ...worldMood, timeOfDay: next });
    }
  };

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#090d11]">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      <LandscapeGuard allowBypass={false} />

      {bootState === 'loading' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#090d11] px-6 text-center text-slate-100">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-amber-400/25 border-t-amber-400" />
          <p className="mt-4 font-display text-2xl font-bold tracking-wider text-white">
            Loading World &amp; Vehicles
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Building city streets, forest trails, and Sub-Level 04 bunker...
          </p>
        </div>
      )}

      {bootState === 'error' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#090d11] px-6 text-center text-slate-100">
          <h2 className="font-display text-3xl font-bold tracking-wide text-amber-300">
            Game Could Not Start
          </h2>
          <p className="mt-2 max-w-md text-sm text-slate-300">
            {bootError ?? 'Your browser or device failed to initialize the 3D WebGL view.'}
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setBootAttempt((a) => a + 1)}
              className="rounded-xl bg-[#e28d34] px-6 py-2.5 font-display text-lg font-bold tracking-wider text-[#0c1014] hover:bg-[#f0a04a]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onExitToHome}
              className="rounded-xl border border-white/20 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:border-white/40"
            >
              Back to Home
            </button>
          </div>
        </div>
      )}

      {bootState === 'ready' && hud.mode === 'playing' && (
        <GameHud
          hud={hud}
          minimapRects={minimapRects}
          onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)}
          onLookDelta={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
          onFireHeld={(active) => engineRef.current?.setFireHeld(active)}
          onAdsChange={(active) => engineRef.current?.setAds(active)}
          onJump={() => engineRef.current?.triggerJump()}
          onToggleCrouch={() => engineRef.current?.toggleCrouch()}
          onToggleSprint={() => engineRef.current?.setSprintToggle()}
          onReload={() => engineRef.current?.triggerReload()}
          onInteractOrMelee={() => engineRef.current?.triggerInteractOrMelee()}
          onSelectWeapon={(w) => engineRef.current?.selectWeapon(w)}
          onPause={() => engineRef.current?.togglePause()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onToggleCameraMode={handleToggleCamera}
          onCycleTimeOfDay={handleCycleTime}
          onUseMedkit={() => engineRef.current?.useMedkit()}
          onThrowGrenade={() => engineRef.current?.throwGrenade()}
          onVehicleGas={(a) => engineRef.current?.setVehicleThrottle(a)}
          onVehicleBrake={(a) => engineRef.current?.setVehicleBrake(a)}
          onVehicleHandbrake={(a) => engineRef.current?.setVehicleHandbrake(a)}
          onVehicleSteer={(dir) => engineRef.current?.setVehicleSteer(dir)}
          onVehicleHorn={() => engineRef.current?.triggerHorn()}
          onExitVehicle={() => engineRef.current?.exitVehicle()}
          onToggleVehicleFly={() => engineRef.current?.toggleVehicleFly()}
          onVehicleClimb={(a) => engineRef.current?.setVehicleClimb(a)}
          onVehicleDescend={(a) => engineRef.current?.setVehicleDescend(a)}
          coopInfo={coopInfo}
          onJoinCoopRoom={(room, playerName) => engineRef.current?.joinCoopRoom(room, playerName)}
          onSendCoopChat={(text, kind) => engineRef.current?.sendCoopChat(text, kind)}
        />
      )}

      {bootState === 'ready' && (
        <ModalOverlays
          hud={hud}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.restartGame()}
          onNextLevel={() => engineRef.current?.nextLevel()}
          onJumpLevel={(lv) => engineRef.current?.jumpToLevel(lv)}
          onExitToHome={onExitToHome}
          onGenderChange={(g) => {
            onGenderChange(g);
            engineRef.current?.setAppearance(g, dressCode);
          }}
          onDressChange={(d) => {
            onDressChange(d);
            engineRef.current?.setAppearance(gender, d);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState<AppPage>('loading');

  // Shared persisted player & studio configuration
  const [gender, setGender] = useState<CharacterGender>('man');
  const [dressCode, setDressCode] = useState<DressCodeId>('tactical');
  const [stylePrefs, setStylePrefs] = useState<{ carColor: CarColorId; gunSkin: GunSkinId }>(() =>
    loadStylePrefs()
  );
  const carColor = stylePrefs.carColor;
  const gunSkin = stylePrefs.gunSkin;
  const handleCarColorChange = (nextColor: CarColorId) => {
    setStylePrefs((prev) => {
      const next = { ...prev, carColor: nextColor };
      saveStylePrefs(next);
      return next;
    });
  };
  const handleGunSkinChange = (nextSkin: GunSkinId) => {
    setStylePrefs((prev) => {
      const next = { ...prev, gunSkin: nextSkin };
      saveStylePrefs(next);
      return next;
    });
  };
  const [muted, setMuted] = useState(false);
  const [bestScore, setBestScore] = useState(() => loadRecords().bestScore);
  const [motionSettings, setMotionSettings] = useState<MotionSettings>(() => loadMotionSettings());
  const [worldMood, setWorldMood] = useState<WorldMoodSettings>(() => loadWorldMood());
  const [balanceSettings, setBalanceSettings] = useState<BalanceSettings>(() => loadBalanceSettings());
  const [sceneObjects, setSceneObjects] = useState<SceneObjectRecord[]>(() => loadSceneObjects());
  const [graphics, setGraphics] = useState<GraphicsOverrides>(() => loadGraphicsOverrides());
  const [mods, setMods] = useState<ModFileRecord[]>(() => loadModFiles());
  const [customModels, setCustomModels] = useState<CustomModelRecord[]>(() => loadCustomModelsMeta());
  const [activeHeroModelId, setActiveHeroModelId] = useState<string | null>(() => loadActiveHeroModelId());
  const [animSettings, setAnimSettings] = useState<AnimationSettings>(() => loadAnimationSettings());
  const [animPacks, setAnimPacks] = useState<SharedAnimPackRecord[]>(() => loadAnimPacksMeta());
  const [selectedLevel, setSelectedLevel] = useState<number>(1);

  const activeCustomHero = customModels.find((m) => m.id === activeHeroModelId) ?? null;

  const handleLoadingDone = useCallback(() => {
    setPage('home');
  }, []);

  const handleMotionChange = (m: MotionSettings) => {
    setMotionSettings(m);
    saveMotionSettings(m);
  };

  const handleWorldMoodChange = (w: WorldMoodSettings) => {
    setWorldMood(w);
    saveWorldMood(w);
  };

  const handleBalanceChange = (b: BalanceSettings) => {
    setBalanceSettings(b);
    saveBalanceSettings(b);
  };

  const handleSceneObjectsChange = (next: SceneObjectRecord[]) => {
    setSceneObjects(next);
    saveSceneObjects(next);
  };

  const handleGraphicsChange = (g: GraphicsOverrides) => {
    setGraphics(g);
    saveGraphicsOverrides(g);
  };

  const handleImportAllMods = (next: ModFileRecord[]) => {
    setMods(next);
    saveModFiles(next);
  };

  const handleSaveMod = (mod: ModFileRecord) => {
    const idx = mods.findIndex((m) => m.id === mod.id);
    const next = idx >= 0 ? mods.map((m) => (m.id === mod.id ? mod : m)) : [...mods, mod];
    setMods(next);
    saveModFiles(next);
  };

  const handleToggleMod = (id: string) => {
    const next = mods.map((m) => (m.id === id ? { ...m, enabled: !m.enabled, updatedAt: Date.now() } : m));
    setMods(next);
    saveModFiles(next);
  };

  const handleDeleteMod = (id: string) => {
    const next = mods.filter((m) => m.id !== id);
    setMods(next);
    saveModFiles(next);
  };

  const handleUploadHeroModel = async (
    files: File[],
    options: { replaceActive?: boolean } = {}
  ): Promise<{
    ok: boolean;
    error?: string;
    advice?: string[];
    diagnostics?: ModelDiagnosticsSummary;
    modelName?: string;
  }> => {
    try {
      // 1) Build unified bundle from 1 file, multi-file selection, or .zip archive
      const built = await buildBundleFromFiles(files);
      if (!built.ok || !built.bundle) {
        return { ok: false, error: built.error || 'Could not prepare model files.', advice: built.advice };
      }

      const bundle = built.bundle;
      // 2) Pre-validate & decode BEFORE touching saved library or replacing active hero!
      const parsed = await parseModelBundle(bundle, {
        targetHeight: gender === 'woman' ? 1.68 : 1.8,
        castShadow: false,
        maxAnisotropy: 1,
      });
      if (parsed.root) {
        disposeObject3D(parsed.root);
      }
      if (!parsed.ok || !parsed.diagnostics) {
        return {
          ok: false,
          error: parsed.error || 'Could not parse 3D model.',
          advice: parsed.advice,
        };
      }

      // 3) Save verified bundle into IndexedDB
      const totalSize =
        bundle.main.byteLength +
        Object.values(bundle.companions).reduce((acc, b) => acc + b.byteLength, 0);
      const now = Date.now();
      const replaceId = options.replaceActive && activeHeroModelId ? activeHeroModelId : null;
      const id = `hero_${now}_${Math.random().toString(36).slice(2, 7)}`;

      await saveModelBundle(id, bundle);

      const meta: CustomModelRecord = {
        id,
        name: files.length === 1 ? files[0].name : bundle.mainFileName,
        mainFileName: bundle.mainFileName,
        format: parsed.diagnostics.format,
        sizeBytes: totalSize,
        scale: 1,
        yOffset: 0,
        yawOffsetDeg: 0,
        uploadedAt: now,
        revision: now,
        target: 'hero',
        companionFiles: Object.keys(bundle.companions),
        diagnostics: parsed.diagnostics,
      };

      const nextList = replaceId
        ? [meta, ...customModels.filter((m) => m.id !== replaceId)]
        : [meta, ...customModels];

      const savedMeta = saveCustomModelsMeta(nextList);
      if (!savedMeta.ok) {
        await deleteModelBinary(id);
        return {
          ok: false,
          error: savedMeta.error || 'Failed to save model metadata.',
        };
      }

      if (replaceId) {
        await deleteModelBinary(replaceId);
      }

      setCustomModels(nextList);
      setActiveHeroModelId(id);
      saveActiveHeroModelId(id);

      return {
        ok: true,
        diagnostics: parsed.diagnostics,
        advice: built.advice,
        modelName: meta.name,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to import 3D model.',
        advice: ['Check device storage space, avoid incognito mode, and try exporting as an uncompressed .glb.'],
      };
    }
  };

  const handleSelectHeroModel = async (id: string | null) => {
    setActiveHeroModelId(id);
    saveActiveHeroModelId(id);
  };

  const handleDeleteHeroModel = async (id: string) => {
    if (activeHeroModelId === id) {
      setActiveHeroModelId(null);
      saveActiveHeroModelId(null);
    }
    await deleteModelBinary(id);
    const nextList = customModels.filter((m) => m.id !== id);
    setCustomModels(nextList);
    saveCustomModelsMeta(nextList);
  };

  const handleUpdateHeroModelMeta = (meta: CustomModelRecord) => {
    const nextList = customModels.map((m) => (m.id === meta.id ? meta : m));
    setCustomModels(nextList);
    saveCustomModelsMeta(nextList);
  };

  const handleAnimSettingsChange = (next: AnimationSettings) => {
    setAnimSettings(next);
    saveAnimationSettings(next);
  };

  const handleUploadAnimPack = async (
    files: File[]
  ): Promise<{ ok: boolean; error?: string; pack?: SharedAnimPackRecord }> => {
    try {
      const built = await buildBundleFromFiles(files);
      if (!built.ok || !built.bundle) {
        return { ok: false, error: built.error || 'Could not prepare animation pack files.' };
      }
      const parsed = await parseModelBundle(built.bundle, {
        targetHeight: 1.8,
        castShadow: false,
        maxAnisotropy: 1,
      });
      if (parsed.root) {
        disposeObject3D(parsed.root);
      }
      if (!parsed.ok) {
        return { ok: false, error: parsed.error || 'Could not parse animation pack.' };
      }
      const clipNames = (parsed.animations ?? []).map((c) => c.name || 'Unnamed');
      if (clipNames.length === 0) {
        return {
          ok: false,
          error: 'No animation clips were found in this file. Export with animations/actions enabled.',
        };
      }
      const mappedActions: Partial<Record<ActionState, string>> = {};
      for (const name of clipNames) {
        const action = classifyActionFromClipName(name);
        if (action && !mappedActions[action]) {
          mappedActions[action] = name;
        }
      }
      const totalSize =
        built.bundle.main.byteLength +
        Object.values(built.bundle.companions).reduce((acc, b) => acc + b.byteLength, 0);
      const id = `anim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await saveModelBundle(id, built.bundle);

      const pack: SharedAnimPackRecord = {
        id,
        name: files.length === 1 ? files[0].name : built.bundle.mainFileName,
        sizeBytes: totalSize,
        clipNames,
        mappedActions,
        uploadedAt: Date.now(),
      };
      const nextPacks = [pack, ...animPacks];
      setAnimPacks(nextPacks);
      saveAnimPacksMeta(nextPacks);

      const nextSettings: AnimationSettings = { ...animSettings, activePackId: id };
      setAnimSettings(nextSettings);
      saveAnimationSettings(nextSettings);
      return { ok: true, pack };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to import animation pack.',
      };
    }
  };

  const handleDeleteAnimPack = async (id: string) => {
    await deleteModelBinary(id);
    const nextPacks = animPacks.filter((p) => p.id !== id);
    setAnimPacks(nextPacks);
    saveAnimPacksMeta(nextPacks);
    if (animSettings.activePackId === id) {
      const nextSettings: AnimationSettings = { ...animSettings, activePackId: null };
      setAnimSettings(nextSettings);
      saveAnimationSettings(nextSettings);
    }
  };

  const goHome = () => {
    setBestScore(loadRecords().bestScore);
    setPage('home');
  };

  if (page === 'loading') {
    return <LoadingPage onComplete={handleLoadingDone} />;
  }

  if (page === 'exited') {
    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center bg-[#070b10] px-6 text-center text-slate-100">
        <h1 className="font-display text-4xl font-bold tracking-wide text-white">Session Ended</h1>
        <p className="mt-2 max-w-sm text-sm text-slate-400">
          Your custom models, extensions, settings, and progress are safely saved locally. You can close this tab or launch again anytime.
        </p>
        <button
          type="button"
          onClick={() => setPage('loading')}
          className="mt-6 rounded-xl bg-[#e28d34] px-7 py-3 font-display text-lg font-bold tracking-wider text-[#0c1014] hover:bg-[#f0a04a]"
        >
          Re-Open Hidden Underworld
        </button>
      </div>
    );
  }

  if (page === 'home') {
    return (
      <>
        <LandscapeGuard allowBypass={false} />
        <HomePage
        gender={gender}
        dressCode={dressCode}
        carColor={carColor}
        gunSkin={gunSkin}
        activeCustomHero={activeCustomHero}
        cameraMode={motionSettings.cameraMode}
        timeOfDay={worldMood.timeOfDay}
        bestScore={bestScore}
        muted={muted}
        selectedLevel={selectedLevel}
        onSelectLevel={setSelectedLevel}
        onGenderChange={setGender}
        onDressChange={setDressCode}
        onCarColorChange={handleCarColorChange}
        onGunSkinChange={handleGunSkinChange}
        onCameraModeChange={(cameraMode: CameraPerspective) =>
          handleMotionChange({ ...motionSettings, cameraMode })
        }
        onTimeOfDayChange={(timeOfDay: TimeOfDayPreset) =>
          handleWorldMoodChange({ ...worldMood, timeOfDay })
        }
        onToggleMute={() => setMuted((m) => !m)}
        onStartGame={() => {
          void tryEnterLandscape();
          setPage('game');
        }}
        onOpenAssets={() => setPage('assets')}
        onOpenAdmin={() => setPage('admin')}
        onExit={() => setPage('exited')}
      />
      </>
    );
  }

  if (page === 'assets') {
    return (
      <AssetsPage
        gender={gender}
        dressCode={dressCode}
        carColor={carColor}
        gunSkin={gunSkin}
        timeOfDay={worldMood.timeOfDay}
        customModels={customModels}
        activeHeroModelId={activeHeroModelId}
        animSettings={animSettings}
        animPacks={animPacks}
        onGenderChange={setGender}
        onDressChange={setDressCode}
        onCarColorChange={handleCarColorChange}
        onGunSkinChange={handleGunSkinChange}
        onUploadHeroModel={handleUploadHeroModel}
        onSelectHeroModel={handleSelectHeroModel}
        onDeleteHeroModel={handleDeleteHeroModel}
        onUpdateHeroModelMeta={handleUpdateHeroModelMeta}
        onAnimSettingsChange={handleAnimSettingsChange}
        onUploadAnimPack={handleUploadAnimPack}
        onDeleteAnimPack={handleDeleteAnimPack}
        onBackHome={goHome}
        onOpenAdmin={() => setPage('admin')}
        onStartGame={() => {
          void tryEnterLandscape();
          setPage('game');
        }}
      />
    );
  }

  if (page === 'admin') {
    return (
      <AdminStudioPage
        gender={gender}
        dressCode={dressCode}
        activeCustomHero={activeCustomHero}
        mods={mods}
        onSaveMod={handleSaveMod}
        onToggleMod={handleToggleMod}
        onDeleteMod={handleDeleteMod}
        onReplaceMods={handleImportAllMods}
        sceneObjects={sceneObjects}
        onSceneObjectsChange={handleSceneObjectsChange}
        balanceSettings={balanceSettings}
        onBalanceChange={handleBalanceChange}
        motionSettings={motionSettings}
        onMotionChange={handleMotionChange}
        worldMood={worldMood}
        onWorldMoodChange={handleWorldMoodChange}
        graphics={graphics}
        onGraphicsChange={handleGraphicsChange}
        onBackHome={goHome}
        onOpenAssets={() => setPage('assets')}
        onStartGame={() => setPage('game')}
      />
    );
  }

  return (
    <GameView
      gender={gender}
      dressCode={dressCode}
      carColor={carColor}
      gunSkin={gunSkin}
      motionSettings={motionSettings}
      worldMood={worldMood}
      balanceSettings={balanceSettings}
      sceneObjects={sceneObjects}
      animSettings={animSettings}
      startLevel={selectedLevel}
      onMotionSettingsUpdate={handleMotionChange}
      onWorldMoodUpdate={handleWorldMoodChange}
      onGenderChange={setGender}
      onDressChange={setDressCode}
      onExitToHome={goHome}
    />
  );
}
