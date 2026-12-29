import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { LandscapeGuard, tryEnterLandscape } from './components/LandscapeGuard';
import { ModalOverlays } from './components/ModalOverlays';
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
  saveModelBinary,
  saveModFiles,
} from './game/modStorage';
import {
  CharacterGender,
  CustomModelRecord,
  DressCodeId,
  GraphicsOverrides,
  HudSnapshot,
  loadRecords,
  ModFileRecord,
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
  motionSettings,
  worldMood,
  balanceSettings,
  sceneObjects,
  onMotionSettingsUpdate,
  onWorldMoodUpdate,
  onGenderChange,
  onDressChange,
  onExitToHome,
}: {
  gender: CharacterGender;
  dressCode: DressCodeId;
  motionSettings: MotionSettings;
  worldMood: WorldMoodSettings;
  balanceSettings: BalanceSettings;
  sceneObjects: SceneObjectRecord[];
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
        engine.applyMotionSettings(motionSettings);
        engine.applyWorldMood(worldMood);
        engine.applyBalanceSettings(balanceSettings);
        engine.syncSceneObjects(sceneObjects);
        engine.setMinimapRectsListener((rects) => setMinimapRects(rects));
        setMinimapRects(engine.getMinimapRects());
        engine.startGame();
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
          onVehicleHorn={() => engineRef.current?.triggerHorn()}
          onExitVehicle={() => engineRef.current?.exitVehicle()}
        />
      )}

      {bootState === 'ready' && (
        <ModalOverlays
          hud={hud}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.restartGame()}
          onNextLevel={() => engineRef.current?.nextLevel()}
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

  const handleUploadHeroModel = async (file: File): Promise<{ ok: boolean; error?: string }> => {
    try {
      const buffer = await file.arrayBuffer();
      const id = `hero_${Date.now()}`;
      await saveModelBinary(id, buffer);
      const meta: CustomModelRecord = {
        id,
        name: file.name,
        sizeBytes: file.size,
        scale: 1,
        yOffset: 0,
        yawOffsetDeg: 0,
        uploadedAt: Date.now(),
        target: 'hero',
      };
      const nextList = [meta, ...customModels];
      setCustomModels(nextList);
      saveCustomModelsMeta(nextList);
      setActiveHeroModelId(id);
      saveActiveHeroModelId(id);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to store 3D model.' };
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
        activeCustomHero={activeCustomHero}
        cameraMode={motionSettings.cameraMode}
        timeOfDay={worldMood.timeOfDay}
        bestScore={bestScore}
        muted={muted}
        onGenderChange={setGender}
        onDressChange={setDressCode}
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
        timeOfDay={worldMood.timeOfDay}
        customModels={customModels}
        activeHeroModelId={activeHeroModelId}
        onGenderChange={setGender}
        onDressChange={setDressCode}
        onUploadHeroModel={handleUploadHeroModel}
        onSelectHeroModel={handleSelectHeroModel}
        onDeleteHeroModel={handleDeleteHeroModel}
        onUpdateHeroModelMeta={handleUpdateHeroModelMeta}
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
      motionSettings={motionSettings}
      worldMood={worldMood}
      balanceSettings={balanceSettings}
      sceneObjects={sceneObjects}
      onMotionSettingsUpdate={handleMotionChange}
      onWorldMoodUpdate={handleWorldMoodChange}
      onGenderChange={setGender}
      onDressChange={setDressCode}
      onExitToHome={goHome}
    />
  );
}
