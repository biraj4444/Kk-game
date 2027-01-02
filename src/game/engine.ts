import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { ProceduralAudio } from './audio';
import { AnimalRig, animateHumanRig, createAnimalRig, createHumanRig, HumanRig } from './characters';
import { UnderworldModRuntime } from './modRuntime';
import {
  loadActiveHeroModelId,
  loadCustomModelsMeta,
  loadGraphicsOverrides,
  loadModelBundle,
  loadModFiles,
} from './modStorage';
import { applySettledGltfTransform, disposeObject3D, SettledGltfInfo } from './gltfNormalize';
import { parseModelBundle } from './modelPipeline';
import {
  createRetargetedAnimationController,
  loadAnimationSettings,
  RetargetedAnimationBundle,
  setRetargetedAction,
} from './animationRetarget';
import {
  CoopChatMessage,
  CoopClient,
  CoopPlayerInfo,
  loadCoopConfig,
  saveCoopConfig,
} from './coopClient';
import {
  BalanceSettings,
  CameraPerspective,
  loadBalanceSettings,
  loadMotionSettings,
  loadWorldMood,
  MotionSettings,
  TIME_OF_DAY_PRESETS,
  TimeOfDayPreset,
  WorldMoodSettings,
} from './gameConfig';
import { buildSceneObjectMesh, loadSceneObjects, SceneObjectRecord } from './sceneObjects';
import { createProceduralTextures, ProceduralTexturePack } from './textures';
import {
  ActionState,
  AnimationSettings,
  CAR_COLOR_LIST,
  CarColorId,
  CharacterGender,
  CustomModelRecord,
  DEFAULT_GRAPHICS_OVERRIDES,
  DressCodeId,
  GameMode,
  GraphicsOverrides,
  GUN_SKIN_LIST,
  GunSkinId,
  HudSnapshot,
  loadRecords,
  loadStylePrefs,
  MinimapEntity,
  MissionPhase,
  ModFileRecord,
  ModRuntimeStatus,
  saveRecords,
  WEAPON_ORDER,
  WeaponId,
  WEAPONS,
} from './types';
import { getLevelConfig } from './levelData';
import { VfxPool } from './vfx';
import { buildWorld, BuiltWorld, BUNKER_BOUNDS, ColliderBox, DrivableVehicle, WORLD_PLAY_RADIUS } from './world';

// Module-scope reusable scratch math (zero GC in loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _right = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const _ray = new THREE.Ray();
const _box = new THREE.Box3();
const _hitPt = new THREE.Vector3();
const _colOut = { x: 0, z: 0 };

type EnemyState = 'patrol' | 'suspicious' | 'combat' | 'dead';

interface EnemyEntity {
  id: number;
  rig: HumanRig;
  pos: THREE.Vector3;
  velY: number;
  yaw: number;
  hp: number;
  maxHp: number;
  role: 'supplier' | 'guard' | 'dealer' | 'heavy';
  zone: 'forest' | 'city' | 'warehouse' | 'underground';
  state: EnemyState;
  patrol: THREE.Vector3[];
  patrolIdx: number;
  supplierPathIdx: number;
  fireCooldown: number;
  aimWindup: number;
  animPhase: number;
  hitFlash: number;
  deadProgress: number;
  alertTimer: number;
  strafeDir: number;
  strafeTimer: number;
  lastKnownPlayerPos: THREE.Vector3;
  markerMesh: THREE.Mesh;
  markerMat: THREE.MeshBasicMaterial;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  weaponId: WeaponId;
}

interface CivilianEntity {
  rig: HumanRig;
  pos: THREE.Vector3;
  yaw: number;
  loop: THREE.Vector3[];
  idx: number;
  panicking: boolean;
  panicTimer: number;
  fleeDir: THREE.Vector3;
  animPhase: number;
}

interface AnimalEntity {
  rig: AnimalRig;
  pos: THREE.Vector3;
  home: THREE.Vector3;
  yaw: number;
  target: THREE.Vector3;
  speed: number;
  animPhase: number;
  orbitAngle: number;
  fleeTimer: number;
}

interface LootEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  kind: 'medkit' | 'ammo' | 'intel' | 'grenade';
  collected: boolean;
  phase: number;
}

interface ProtectedBoxEntity {
  mesh: THREE.Group;
  halo: THREE.Mesh;
  pos: THREE.Vector3;
  label: string;
  collected: boolean;
  phase: number;
}

interface GrenadeEntity {
  mesh: THREE.Group;
  tipMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
}

export class UnderworldEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private skyDomeMat: THREE.ShaderMaterial | null = null;
  private motionSettings: MotionSettings = loadMotionSettings();
  private worldMood: WorldMoodSettings = loadWorldMood();
  private balanceSettings: BalanceSettings = loadBalanceSettings();
  private recoilRecoverPitch = 0;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private world: BuiltWorld;
  private modRuntime: UnderworldModRuntime;
  private sceneObjectsGroup = new THREE.Group();
  private sceneObjectColliders: ColliderBox[] = [];
  private sceneObjectMinimapRects: BuiltWorld['minimapRects'] = [];
  private vfx: VfxPool;
  public audio: ProceduralAudio;
  private isSoftwareGl: boolean;
  private isMobileTier: boolean;
  private useComposer = false;
  private basePixelRatio = 1;
  private renderScale = 1.0;
  private avgFrameMs = 16.6;
  private perfSampleFrames = 0;
  private perfAdjustCooldown = 0;
  private shadowFrameCounter = 0;
  private forceShadowRefresh = true;
  private pageHidden = false;
  private readonly spatialCellSize = 16;
  private colliderGrid = new Map<number, number[]>();
  private colliderStamp = new Int32Array(0);
  private queryStamp = 0;
  private aliveEnemiesBuf: EnemyEntity[] = [];
  private minimapEntitiesBuf: MinimapEntity[] = [];
  private graphicsOverrides: GraphicsOverrides = { ...DEFAULT_GRAPHICS_OVERRIDES };
  private onMinimapRectsChanged?: (rects: ReturnType<UnderworldEngine['getMinimapRects']>) => void;
  private customHeroWrapper: THREE.Group | null = null;
  private customHeroRetarget: RetargetedAnimationBundle | null = null;
  private customHeroEmbeddedClips: THREE.AnimationClip[] = [];
  private animSettings: AnimationSettings = loadAnimationSettings();
  private heroHealAnimTimer = 0;
  private heroThrowAnimTimer = 0;
  private heroInteractAnimTimer = 0;
  private heroShootAnimTimer = 0;
  private currentHeroAction: ActionState = 'idle';
  private customHeroMeta: CustomModelRecord | null = null;
  private customHeroSettled: SettledGltfInfo | null = null;
  private customHeroLoadToken = 0;

  // Online Co-op Squad State
  private coopClient: CoopClient | null = null;
  private coopConfig = loadCoopConfig();
  private coopStatus: 'connecting' | 'connected' | 'offline' = 'offline';
  private coopEnemiesDefeated = 0;
  private coopSendTimer = 0;
  private coopChatLog: CoopChatMessage[] = [];
  private onCoopChange?: (info: {
    status: 'connecting' | 'connected' | 'offline';
    room: string;
    playerName: string;
    selfId: string | null;
    onlinePlayers: CoopPlayerInfo[];
    chat: CoopChatMessage[];
    latencyMs: number;
  }) => void;
  private remotePlayers = new Map<
    string,
    {
      info: CoopPlayerInfo;
      rig: HumanRig;
      label: THREE.Sprite;
      ring: THREE.Mesh;
      hpBar: THREE.Mesh;
      pos: THREE.Vector3;
      targetPos: THREE.Vector3;
      yaw: number;
      targetYaw: number;
      animPhase: number;
      actionTime: number;
      lastAction: ActionState;
    }
  >();

  private heroRig!: HumanRig;
  private heroPos = new THREE.Vector3(-4, 0, 2); // Start near scenic bridge edge overlooking forest & city!
  private heroVel = new THREE.Vector3();
  private heroYaw = Math.PI * 0.48; // Face toward dark forest / bridge
  private heroFacingYaw = Math.PI * 0.48;
  private heroPitch = 0.14;
  private heroGrounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private heroAnimPhase = 0;
  private heroRecoil = 0;
  private heroMeleeTimer = 0;
  private heroStepTimer = 0;

  private camPos = new THREE.Vector3(6, 5, 10);
  private camLook = new THREE.Vector3(-12, 1.5, 0);
  private camShake = 0;
  private hitstopTimer = 0;

  // Game & player state
  private mode: GameMode = 'title';
  private gender: CharacterGender = 'man';
  private dressCode: DressCodeId = 'tactical';
  private health = 100;
  private maxHealth = 100;
  private armor = 65;
  private stamina = 100;
  private activeWeapon: WeaponId = 'rifle';
  private ammoInMag: Record<WeaponId, number> = {
    pistol: WEAPONS.pistol.magSize,
    rifle: WEAPONS.rifle.magSize,
    shotgun: WEAPONS.shotgun.magSize,
    sniper: WEAPONS.sniper.magSize,
  };
  private ammoReserve: Record<WeaponId, number> = {
    pistol: 75,
    rifle: 90,
    shotgun: 24,
    sniper: 15,
  };
  private reloading = false;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private fireTriggerHeld = false;
  private justFiredSemi = false;
  private isAds = false;
  private isCrouching = false;
  private sprintToggle = false;
  private sprintHeld = false;

  // Mission state
  private phase: MissionPhase = 'investigate';
  private supplier!: EnemyEntity;
  private supplierSpotted = false;
  private suspicion = 0;
  private stealthBonus = true;
  private enemies: EnemyEntity[] = [];
  private civilians: CivilianEntity[] = [];
  private animals: AnimalEntity[] = [];
  private loots: LootEntity[] = [];
  private boxes: ProtectedBoxEntity[] = [];
  private grenadesLive: GrenadeEntity[] = [];
  private medkits = 2;
  private grenadesCount = 3;
  private activeVehicle: DrivableVehicle | null = null;
  private vehGasHeld = false;
  private vehBrakeHeld = false;
  private vehHandbrakeHeld = false;
  private vehSteerDir = 0;
  private vehicleFlying = false;
  private vehFlyUpHeld = false;
  private vehFlyDownHeld = false;
  private vehVerticalVel = 0;
  private vehThrusterPhase = 0;
  private carColor: CarColorId = loadStylePrefs().carColor;
  private gunSkin: GunSkinId = loadStylePrefs().gunSkin;
  private vehCamYawOffset = 0;
  private headlightSpot: THREE.SpotLight | null = null;
  private rainPoints: THREE.Points | null = null;
  private rainPosAttr: THREE.BufferAttribute | null = null;
  private vehicleColliderSet = new Set<ColliderBox>();
  private baseColliderCount = 0;
  private levelPropsGroup = new THREE.Group();
  private levelBarrels: {
    mesh: THREE.Group;
    pos: THREE.Vector3;
    collider: ColliderBox;
    exploded: boolean;
  }[] = [];
  private levelBeacons: {
    mat: THREE.MeshBasicMaterial;
    light: THREE.PointLight | null;
    phase: number;
  }[] = [];
  private level = 1;
  private coins = loadRecords().coins;
  private levelRewardCoins = 0;
  private kills = 0;
  private headshots = 0;
  private intelCollected = 0;
  private score = 0;
  private elapsedTime = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;
  private damageFlash = 0;
  private hitMarker = 0;
  private hitMarkerKill = false;
  private wolfHowlTimer = 18;
  private records = loadRecords();

  // Inputs
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private dragLookActive = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private touchLookId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private hudTimer = 0;
  private clockTime = 0;
  private lastFrameMs = 0;
  private frameId = 0;
  private disposed = false;

  // Listeners bound references
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onVisibilityChangeBound: () => void;

  private sunLight!: THREE.DirectionalLight;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.audio = new ProceduralAudio();

    // Hardware performance profile (used strictly for render cost — zero content/UI change)
    this.isMobileTier = (() => {
      try {
        return (
          window.matchMedia('(pointer: coarse)').matches ||
          window.matchMedia('(hover: none)').matches ||
          Math.min(window.screen.width, window.screen.height) <= 560
        );
      } catch {
        return false;
      }
    })();

    // Single WebGLRenderer creation (never create a separate throwaway probe context that can exhaust mobile WebView context limits!)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobileTier,
      powerPreference: 'high-performance',
      stencil: false,
    });

    // GPU renderer string check directly on the active context (software WebGL guard — never user agent)
    this.isSoftwareGl = (() => {
      try {
        const gl = this.renderer.getContext();
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    this.basePixelRatio = this.isSoftwareGl
      ? 1
      : this.isMobileTier
        ? Math.min(window.devicePixelRatio || 1, 1.15)
        : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderScale = 1.0;

    const w = Math.max(1, container.clientWidth || window.innerWidth || 1280);
    const h = Math.max(1, container.clientHeight || window.innerHeight || 720);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.basePixelRatio * this.renderScale);
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    container.appendChild(this.renderer.domElement);

    // WebGL context safety
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    const skyColor = 0x16222e;
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.FogExp2(skyColor, 0.0078);

    // Studio environment map for PBR reflections (guarded for restricted mobile GPUs)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      // Fall back cleanly to direct lights if PMREM fails
    }

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 420);

    // Atmospheric Pacific-Northwest Twilight Sky Dome + Moon
    this.buildSkyDome();

    // Balanced warm/cool 3-point outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x6c8eb3, 0x26291e, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcb91, 1.45);
    this.sunLight.position.set(-45, 68, 42);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const shadowSize = this.isMobileTier ? 1024 : 1024;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 175;
    const sd = this.isMobileTier ? 34 : 42;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x6f9ed1, 0.55);
    this.rimLight.position.set(55, 28, -48);
    this.scene.add(this.rimLight);

    // Build textures, world & VFX pool
    const maxAniso = Math.min(
      this.isMobileTier ? 4 : 8,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.textures = createProceduralTextures(maxAniso);
    this.world = buildWorld(this.textures, this.isSoftwareGl, this.isMobileTier);
    this.scene.add(this.world.group);
    for (const v of this.world.vehicles) this.vehicleColliderSet.add(v.collider);
    this.applyCarColor(this.carColor);
    this.baseColliderCount = this.world.colliders.length;
    this.levelPropsGroup.name = 'level_dynamic_props';
    this.scene.add(this.levelPropsGroup);
    this.buildSpatialColliderGrid();

    // Single pooled dynamic vehicle headlight SpotLight (active ONLY when driving, skipped on software GL!)
    if (!this.isSoftwareGl) {
      this.headlightSpot = new THREE.SpotLight(0xffe7b8, 0, 56, Math.PI * 0.24, 0.55, 1.35);
      this.headlightSpot.castShadow = false;
      this.headlightSpot.visible = false;
      this.scene.add(this.headlightSpot);
      this.scene.add(this.headlightSpot.target);
    }

    // Lightweight GPU-friendly rain streak particles (single draw call)
    if (!this.isSoftwareGl) {
      const rCount = this.isMobileTier ? 240 : 520;
      const rArr = new Float32Array(rCount * 3);
      for (let i = 0; i < rCount; i++) {
        rArr[i * 3] = (Math.random() - 0.5) * 68;
        rArr[i * 3 + 1] = Math.random() * 26;
        rArr[i * 3 + 2] = (Math.random() - 0.5) * 68;
      }
      const rGeo = new THREE.BufferGeometry();
      this.rainPosAttr = new THREE.BufferAttribute(rArr, 3);
      rGeo.setAttribute('position', this.rainPosAttr);
      const rMat = new THREE.PointsMaterial({
        color: 0xaec8e0,
        size: 0.14,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      this.rainPoints = new THREE.Points(rGeo, rMat);
      this.rainPoints.frustumCulled = false;
      this.scene.add(this.rainPoints);
    }

    this.modRuntime = new UnderworldModRuntime({
      groundHeightAt: (x, z) => this.world.groundHeightAt(x, z),
      teleportPlayer: (x, z) => this.teleportHero(x, z),
      onWorldChanged: () => {
        this.onMinimapRectsChanged?.(this.getMinimapRects());
      },
    });
    this.scene.add(this.modRuntime.root);
    this.sceneObjectsGroup.name = 'studio_scene_objects';
    this.scene.add(this.sceneObjectsGroup);

    this.vfx = new VfxPool(this.isSoftwareGl);
    this.scene.add(this.vfx.group);

    // Build hero, enemies, civilians, wildlife
    this.rebuildHero();
    this.spawnWorldActors();
    this.resetHeroPosition();

    // Pre-warm shaders only on desktop GPUs (skip blocking compile on mobile/software GL so first frame paints fast!)
    if (!this.isSoftwareGl && !this.isMobileTier) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Non-fatal; shaders will compile on first render
      }
    }
    if (!this.isSoftwareGl && !this.isMobileTier) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.34, // crisp cinematic glow without washout
        0.45,
        0.82
      );
      this.bloomPass = bloom;
      this.composer.addPass(bloom);

      const gradeShader = {
        uniforms: {
          tDiffuse: { value: null },
          uTime: { value: 0 },
          uGrain: { value: 0.022 },
          uVignette: { value: 0.34 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uTime;
          uniform float uGrain;
          uniform float uVignette;
          varying vec2 vUv;
          float rand(vec2 co) {
            return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
          }
          void main() {
            vec4 tex = texture2D(tDiffuse, vUv);
            vec3 col = tex.rgb;
            float luma = dot(col, vec3(0.299, 0.587, 0.114));
            vec3 shadowTint = vec3(-0.015, 0.004, 0.028);
            vec3 highTint = vec3(0.024, 0.008, -0.016);
            col += mix(shadowTint, highTint, smoothstep(0.12, 0.78, luma));
            vec2 centered = vUv - 0.5;
            float vig = 1.0 - smoothstep(0.32, 0.88, dot(centered, centered) * 2.1) * uVignette;
            col *= vig;
            float g = (rand(vUv * 512.0 + fract(uTime * 13.7)) - 0.5) * uGrain;
            col += g;
            gl_FragColor = vec4(max(col, 0.0), tex.a);
          }
        `,
      };
      this.gradePass = new ShaderPass(gradeShader);
      this.composer.addPass(this.gradePass);
      this.useComposer = true;
    }

    // Apply persisted non-destructive Admin Studio overrides, extensions & custom hero model
    this.applyGraphicsOverrides(loadGraphicsOverrides());
    this.applyTimeOfDay(this.worldMood.timeOfDay);
    this.modRuntime.syncMods(loadModFiles());
    this.syncSceneObjects(loadSceneObjects());
    void this.restoreSavedHeroModel();
    if (this.coopConfig.enabled) {
      this.initCoopClient();
    }

    // Bind events
    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onBlurBound = () => this.clearHeldInputs();
    this.onMouseMoveBound = (e) => this.handleMouseMove(e);
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onMouseUpBound = (e) => this.handleMouseUp(e);
    this.onPointerDownBound = (e) => this.handleCanvasPointerDown(e);
    this.onPointerMoveBound = (e) => this.handleCanvasPointerMove(e);
    this.onPointerUpBound = (e) => this.handleCanvasPointerUp(e);
    this.onContextMenuBound = (e) => {
      if (this.mode === 'playing') e.preventDefault();
    };
    this.onVisibilityChangeBound = () => {
      this.pageHidden = document.hidden;
      if (!this.pageHidden) {
        this.lastFrameMs = performance.now();
        this.forceShadowRefresh = true;
      } else {
        this.clearHeldInputs();
      }
    };

    this.renderer.domElement.style.touchAction = 'none';
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);

    this.lastFrameMs = performance.now();
    this.pushHud();
    this.startLoop();
  }

  private buildSkyDome() {
    const geo = new THREE.SphereGeometry(310, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x0b131d) },
        midColor: { value: new THREE.Color(0x1b2c3d) },
        horizonColor: { value: new THREE.Color(0x3a3234) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = mix(horizonColor, midColor, smoothstep(-0.05, 0.28, h));
          col = mix(col, topColor, smoothstep(0.25, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDomeMat = mat;
    this.scene.add(new THREE.Mesh(geo, mat));

    // Glowing moon disc over the dark forest horizon
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(10, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xe6e0c8, fog: false })
    );
    moon.position.set(-140, 118, -110);
    this.scene.add(moon);
  }

  private rebuildHero() {
    if (this.heroRig) {
      this.scene.remove(this.heroRig.root);
    }
    this.heroRig = createHumanRig({
      gender: this.gender,
      dressCode: this.dressCode,
      shadowTexture: this.textures.contactShadow,
      fabricBump: this.textures.fabricBump,
      skinBump: this.textures.skinBump,
      includeAllWeapons: true,
    });
    this.heroRig.root.position.copy(this.heroPos);
    this.heroRig.root.rotation.y = this.heroFacingYaw;
    this.scene.add(this.heroRig.root);
    this.syncHeroWeaponVisibility();
    this.applyGunSkin(this.gunSkin);
    // Re-attach custom GLB hero wrapper if active
    if (this.customHeroWrapper) {
      this.attachCustomHeroVisibility(true);
      this.heroRig.root.add(this.customHeroWrapper);
    }
  }

  public applyCarColor(id: CarColorId) {
    this.carColor = id;
    const spec = CAR_COLOR_LIST.find((c) => c.id === id) ?? CAR_COLOR_LIST[0];
    if (!this.world) return;
    for (const v of this.world.vehicles) {
      if (spec.hex === null) {
        v.bodyMat.color.setHex(v.originalBodyColor);
        v.bodyMat.metalness = 0.82;
        v.bodyMat.roughness = 0.2;
      } else {
        v.bodyMat.color.setHex(spec.hex);
        v.bodyMat.metalness = spec.metalness ?? 0.82;
        v.bodyMat.roughness = spec.roughness ?? 0.2;
      }
      v.bodyMat.needsUpdate = true;
    }
  }

  public applyGunSkin(id: GunSkinId) {
    this.gunSkin = id;
    const spec = GUN_SKIN_LIST.find((g) => g.id === id) ?? GUN_SKIN_LIST[0];
    if (!this.heroRig) return;
    for (const wid of WEAPON_ORDER) {
      const grp = this.heroRig.weaponMeshes[wid];
      if (!grp) continue;
      grp.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshStandardMaterial)) continue;
          if (m.userData.__origColor === undefined) {
            m.userData.__origColor = m.color.getHex();
            m.userData.__origMetal = m.metalness;
            m.userData.__origRough = m.roughness;
            m.userData.__origEmissive = m.emissive.getHex();
            m.userData.__origEmissiveInt = m.emissiveIntensity;
          }
          if (spec.color === null) {
            m.color.setHex(m.userData.__origColor as number);
            m.metalness = m.userData.__origMetal as number;
            m.roughness = m.userData.__origRough as number;
            m.emissive.setHex(m.userData.__origEmissive as number);
            m.emissiveIntensity = m.userData.__origEmissiveInt as number;
          } else {
            m.color.setHex(spec.color);
            m.metalness = spec.metalness ?? 0.72;
            m.roughness = spec.roughness ?? 0.28;
            if (spec.emissive !== undefined) {
              m.emissive.setHex(spec.emissive);
              m.emissiveIntensity = spec.emissiveIntensity ?? 0.4;
            } else {
              m.emissive.setHex(0x000000);
              m.emissiveIntensity = 0;
            }
          }
          m.needsUpdate = true;
        }
      });
    }
  }

  private syncHeroWeaponVisibility() {
    for (const wid of WEAPON_ORDER) {
      const m = this.heroRig.weaponMeshes[wid];
      if (m) m.visible = wid === this.activeWeapon;
    }
    const spec = WEAPONS[this.activeWeapon];
    this.heroRig.muzzlePoint.position.set(0, 0.035, spec.muzzleLength);
  }

  private clearDynamicActors() {
    for (const e of this.enemies) this.scene.remove(e.rig.root);
    for (const c of this.civilians) this.scene.remove(c.rig.root);
    for (const a of this.animals) this.scene.remove(a.rig.root);
    for (const l of this.loots) this.scene.remove(l.mesh);
    for (const bx of this.boxes) this.scene.remove(bx.mesh);
    for (const g of this.grenadesLive) this.scene.remove(g.mesh);
    this.enemies = [];
    this.civilians = [];
    this.animals = [];
    this.loots = [];
    this.boxes = [];
    this.grenadesLive = [];
    this.clearLevelProps();
  }

  private clearLevelProps() {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.levelPropsGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry) geometries.add(obj.geometry);
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => materials.add(m));
        } else if (obj.material) {
          materials.add(obj.material);
        }
      }
    });
    while (this.levelPropsGroup.children.length > 0) {
      this.levelPropsGroup.remove(this.levelPropsGroup.children[0]);
    }
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    this.levelBarrels = [];
    this.levelBeacons = [];
    if (this.baseColliderCount > 0 && this.world.colliders.length > this.baseColliderCount) {
      this.world.colliders.length = this.baseColliderCount;
      this.buildSpatialColliderGrid();
    }
  }

  private buildLevelSetPieces() {
    this.clearLevelProps();
    const cfg = getLevelConfig(this.level);
    if (cfg.barriers.length === 0 && cfg.beacons.length === 0 && cfg.barrels.length === 0) return;

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x5c6268, roughness: 0.92, metalness: 0.05 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe6a117, roughness: 0.6, metalness: 0.1 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.7, metalness: 0.55 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.45 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5, metalness: 0.35 });

    // Concrete Jersey barricades with real cover colliders
    for (const b of cfg.barriers) {
      const y = b.y !== undefined ? b.y : this.world.groundHeightAt(b.x, b.z);
      const w = b.width ?? 3.6;
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.52, 0.86), concreteMat);
      base.position.y = 0.26;
      base.castShadow = !this.isSoftwareGl;
      base.receiveShadow = true;
      g.add(base);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.66, 0.5), concreteMat);
      top.position.y = 0.82;
      top.castShadow = !this.isSoftwareGl;
      top.receiveShadow = true;
      g.add(top);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.14, 0.53), stripeMat);
      stripe.position.y = 0.98;
      g.add(stripe);
      g.position.set(b.x, y, b.z);
      g.rotation.y = b.rotY;
      this.levelPropsGroup.add(g);

      const cos = Math.abs(Math.cos(b.rotY));
      const sin = Math.abs(Math.sin(b.rotY));
      const hx = (w * 0.5) * cos + 0.45 * sin;
      const hz = (w * 0.5) * sin + 0.45 * cos;
      const col: ColliderBox = {
        minX: b.x - hx,
        maxX: b.x + hx,
        minZ: b.z - hz,
        maxZ: b.z + hz,
        maxY: y + 1.18,
        minY: y,
        isWall: true,
        isCover: true,
      };
      this.world.colliders.push(col);
    }

    // Pulsing security lockdown beacon towers
    for (let i = 0; i < cfg.beacons.length; i++) {
      const bc = cfg.beacons[i];
      const y = bc.y !== undefined ? bc.y : this.world.groundHeightAt(bc.x, bc.z);
      const g = new THREE.Group();
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.45, 8), concreteMat);
      plinth.position.y = 0.22;
      g.add(plinth);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 3.8, 8), poleMat);
      pole.position.y = 2.1;
      g.add(pole);
      const mat = new THREE.MeshBasicMaterial({ color: bc.color });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mat);
      bulb.position.y = 4.15;
      g.add(bulb);
      const light = !this.isSoftwareGl && !this.isMobileTier
        ? new THREE.PointLight(bc.color, 2.6, 18, 1.8)
        : null;
      if (light) {
        light.position.y = 4.1;
        g.add(light);
      }
      g.position.set(bc.x, y, bc.z);
      this.levelPropsGroup.add(g);
      this.levelBeacons.push({ mat, light, phase: i * 1.35 });
    }

    // Shootable explosive red fuel drums (chain blast!)
    for (const br of cfg.barrels) {
      const y = br.y !== undefined ? br.y : this.world.groundHeightAt(br.x, br.z);
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.05, 12), barrelMat);
      body.position.y = 0.525;
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = true;
      g.add(body);
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.395, 0.395, 0.12, 12), bandMat);
      b1.position.y = 0.72;
      g.add(b1);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.08, 12), poleMat);
      cap.position.y = 1.05;
      g.add(cap);
      g.position.set(br.x, y, br.z);
      this.levelPropsGroup.add(g);

      const col: ColliderBox = {
        minX: br.x - 0.42,
        maxX: br.x + 0.42,
        minZ: br.z - 0.42,
        maxZ: br.z + 0.42,
        maxY: y + 1.08,
        minY: y,
        isCover: true,
      };
      this.world.colliders.push(col);
      this.levelBarrels.push({
        mesh: g,
        pos: new THREE.Vector3(br.x, y + 0.5, br.z),
        collider: col,
        exploded: false,
      });
    }

    this.buildSpatialColliderGrid();
  }

  private spawnWorldActors() {
    this.clearDynamicActors();
    this.buildLevelSetPieces();

    // 1. Spawn Supplier (Crimson overcoat + fedora + silver briefcase)
    const supRig = createHumanRig({
      gender: 'man',
      dressCode: 'formal',
      shadowTexture: this.textures.contactShadow,
      fabricBump: this.textures.fabricBump,
      skinBump: this.textures.skinBump,
      overrideColors: {
        jacket: 0x6b1d1c,
        shirt: 0x16181c,
        pants: 0x16181d,
        hasBriefcase: true,
        roleTag: 'supplier',
      },
    });
    this.supplier = this.createEnemyEntity(99, supRig, this.world.supplierSpawn.clone(), 'supplier', 'forest', []);
    const cfg = getLevelConfig(this.level);
    const levelHpScale = cfg.enemyHpScale;
    const eh = this.balanceSettings.enemyHealthMult * levelHpScale;
    this.supplier.hp = Math.round(180 * eh);
    this.supplier.maxHp = Math.round(180 * eh);
    this.supplier.weaponId = 'pistol';
    this.enemies.push(this.supplier);

    // 2. Spawn Armed Syndicate Criminals (scales slightly harder each level!)
    this.world.enemySpawns.forEach((sp, i) => {
      const isHeavy = sp.role === 'heavy';
      const isDealer = sp.role === 'dealer';
      const rig = createHumanRig({
        gender: i % 5 === 3 ? 'woman' : 'man',
        dressCode: isHeavy ? 'tactical' : 'urban',
        shadowTexture: this.textures.contactShadow,
        fabricBump: this.textures.fabricBump,
        skinBump: this.textures.skinBump,
        overrideColors: {
          jacket: isHeavy ? 0x1e2226 : isDealer ? 0x2b2530 : 0x2e2622,
          shirt: 0x181a1e,
          pants: 0x1a1e22,
          vest: isHeavy ? 0x3b2320 : undefined,
          hasBandana: sp.zone === 'forest',
          hasCap: sp.zone !== 'forest' && !isHeavy,
          roleTag: 'enemy',
        },
      });
      const ent = this.createEnemyEntity(
        i + 1,
        rig,
        sp.pos.clone(),
        sp.role,
        sp.zone,
        sp.patrol.map((p) => new THREE.Vector3(p.x, sp.zone === 'underground' ? BUNKER_BOUNDS.floorY : this.world.groundHeightAt(p.x, p.z), p.z))
      );
      if (isHeavy) {
        ent.hp = Math.round(145 * eh);
        ent.maxHp = Math.round(145 * eh);
        ent.weaponId = 'shotgun';
      } else if (isDealer) {
        ent.hp = Math.round(95 * eh);
        ent.maxHp = Math.round(95 * eh);
        ent.weaponId = 'pistol';
      } else {
        ent.hp = Math.round(100 * eh);
        ent.maxHp = Math.round(100 * eh);
        ent.weaponId = 'rifle';
      }
      this.enemies.push(ent);
    });

    // 2b. Spawn Level-Specific Elite Reinforcements (e.g., Level 2 snipers & lockdown heavies)
    cfg.extraEnemies.forEach((sp, idx) => {
      const y = sp.y !== undefined ? sp.y : this.world.groundHeightAt(sp.x, sp.z);
      const rig = createHumanRig({
        gender: idx % 2 === 1 ? 'woman' : 'man',
        dressCode: sp.role === 'heavy' ? 'tactical' : 'urban',
        shadowTexture: this.textures.contactShadow,
        fabricBump: this.textures.fabricBump,
        skinBump: this.textures.skinBump,
        overrideColors: {
          jacket: sp.jacketColor ?? 0x3b181c,
          shirt: 0x16161a,
          pants: 0x17181c,
          vest: sp.vestColor ?? 0x7f1d1d,
          hasCap: sp.role !== 'heavy',
          roleTag: 'enemy',
        },
      });
      const ent = this.createEnemyEntity(
        200 + idx,
        rig,
        new THREE.Vector3(sp.x, y, sp.z),
        sp.role,
        sp.zone,
        sp.patrol.map((p) => new THREE.Vector3(p.x, sp.zone === 'underground' ? BUNKER_BOUNDS.floorY : this.world.groundHeightAt(p.x, p.z), p.z))
      );
      const baseHp = sp.role === 'heavy' ? 155 : sp.role === 'dealer' ? 105 : 112;
      ent.hp = Math.round((baseHp + (sp.hpBonus ?? 0)) * eh);
      ent.maxHp = ent.hp;
      ent.weaponId = sp.weaponId;
      this.enemies.push(ent);
    });

    // 3. Spawn City Civilians
    const civColors = [0x3c5266, 0x6b563c, 0x455a47, 0x614149];
    this.world.civilianLoops.forEach((loop, idx) => {
      const rig = createHumanRig({
        gender: idx % 2 === 1 ? 'woman' : 'man',
        dressCode: 'urban',
        shadowTexture: this.textures.contactShadow,
        fabricBump: this.textures.fabricBump,
        skinBump: this.textures.skinBump,
        overrideColors: {
          jacket: civColors[idx % civColors.length],
          shirt: 0xc2c6cc,
          pants: 0x273240,
          roleTag: 'civilian',
        },
      });
      const start = loop[0].clone();
      start.y = this.world.groundHeightAt(start.x, start.z);
      rig.root.position.copy(start);
      this.scene.add(rig.root);
      this.civilians.push({
        rig,
        pos: start,
        yaw: 0,
        loop: loop.map((p) => new THREE.Vector3(p.x, this.world.groundHeightAt(p.x, p.z), p.z)),
        idx: 1,
        panicking: false,
        panicTimer: 0,
        fleeDir: new THREE.Vector3(),
        animPhase: Math.random() * 6,
      });
    });

    // 4. Spawn Forest Wildlife: Deer, Wolves & Circling Crows
    this.world.deerHomes.forEach((home) => {
      const rig = createAnimalRig('deer', this.textures.contactShadow);
      rig.root.position.copy(home);
      this.scene.add(rig.root);
      this.animals.push({
        rig,
        pos: home.clone(),
        home: home.clone(),
        yaw: Math.random() * Math.PI * 2,
        target: home.clone().add(new THREE.Vector3((Math.random() - 0.5) * 14, 0, (Math.random() - 0.5) * 14)),
        speed: 1.6,
        animPhase: Math.random() * 6,
        orbitAngle: 0,
        fleeTimer: 0,
      });
    });

    this.world.wolfHomes.forEach((home) => {
      const rig = createAnimalRig('wolf', this.textures.contactShadow);
      rig.root.position.copy(home);
      this.scene.add(rig.root);
      this.animals.push({
        rig,
        pos: home.clone(),
        home: home.clone(),
        yaw: Math.random() * Math.PI * 2,
        target: home.clone().add(new THREE.Vector3((Math.random() - 0.5) * 18, 0, (Math.random() - 0.5) * 18)),
        speed: 2.3,
        animPhase: Math.random() * 6,
        orbitAngle: 0,
        fleeTimer: 0,
      });
    });

    for (let i = 0; i < 6; i++) {
      const rig = createAnimalRig('crow', this.textures.contactShadow);
      const center = new THREE.Vector3(-48 + (i % 3) * 14, 16 + (i % 2) * 5, -14 + i * 8);
      rig.root.position.copy(center);
      this.scene.add(rig.root);
      this.animals.push({
        rig,
        pos: center.clone(),
        home: center.clone(),
        yaw: 0,
        target: center.clone(),
        speed: 5.5,
        animPhase: i * 1.4,
        orbitAngle: i * 1.05,
        fleeTimer: 0,
      });
    }

    // 5. Place Bonus Pickups (Ammo, Medkits, Grenades — including Underground Bunker!)
    this.spawnLoot(new THREE.Vector3(-26, this.world.groundHeightAt(-26, 2), 2), 'ammo');
    this.spawnLoot(new THREE.Vector3(38, 0.14, 20), 'medkit');
    this.spawnLoot(new THREE.Vector3(38, 0.14, -26), 'grenade');
    this.spawnLoot(new THREE.Vector3(82, 0.14, 18), 'medkit');
    this.spawnLoot(new THREE.Vector3(38, 0.14, 56), 'grenade');
    this.spawnLoot(new THREE.Vector3(74, BUNKER_BOUNDS.floorY, 128), 'medkit');
    this.spawnLoot(new THREE.Vector3(98, BUNKER_BOUNDS.floorY, 114), 'grenade');
    cfg.extraLoot.forEach((lt) => {
      const y = lt.y !== undefined ? lt.y : this.world.groundHeightAt(lt.x, lt.z);
      this.spawnLoot(new THREE.Vector3(lt.x, y, lt.z), lt.kind);
    });

    // 6. Place 3 Protected Syndicate Supply Boxes from the active LevelConfig
    cfg.boxes.forEach((b) => {
      const y = b.y !== undefined ? b.y : this.world.groundHeightAt(b.x, b.z);
      this.spawnProtectedBox(new THREE.Vector3(b.x, y, b.z), b.label);
    });
  }

  private createEnemyEntity(
    id: number,
    rig: HumanRig,
    pos: THREE.Vector3,
    role: EnemyEntity['role'],
    zone: EnemyEntity['zone'],
    patrol: THREE.Vector3[]
  ): EnemyEntity {
    rig.root.position.copy(pos);
    // Overhead diamond marker (amber for Supplier, red when engaged)
    const markerMat = new THREE.MeshBasicMaterial({
      color: role === 'supplier' ? 0xf5b142 : 0xd9483b,
      side: THREE.DoubleSide,
    });
    const markerMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), markerMat);
    markerMesh.position.y = rig.bodyHeight + 0.56;
    markerMesh.visible = role === 'supplier';
    rig.root.add(markerMesh);

    // Compact floating diegetic HP bar (shown when injured or engaged)
    const hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x0b0e12, side: THREE.DoubleSide })
    );
    hpBarBg.position.y = rig.bodyHeight + 0.34;
    hpBarBg.visible = false;
    rig.root.add(hpBarBg);

    const hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.05),
      new THREE.MeshBasicMaterial({ color: role === 'supplier' ? 0xf5b142 : 0xe04f3f, side: THREE.DoubleSide })
    );
    hpBarFill.position.set(0, 0, 0.01);
    hpBarBg.add(hpBarFill);

    this.scene.add(rig.root);

    return {
      id,
      rig,
      pos,
      velY: 0,
      yaw: Math.random() * Math.PI * 2,
      hp: 100,
      maxHp: 100,
      role,
      zone,
      state: 'patrol',
      patrol,
      patrolIdx: 0,
      supplierPathIdx: 1,
      fireCooldown: 0.6 + Math.random() * 0.5,
      aimWindup: 0,
      animPhase: Math.random() * 6,
      hitFlash: 0,
      deadProgress: 0,
      alertTimer: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.5,
      lastKnownPlayerPos: pos.clone(),
      markerMesh,
      markerMat,
      hpBarBg,
      hpBarFill,
      weaponId: 'rifle',
    };
  }

  private spawnLoot(pos: THREE.Vector3, kind: LootEntity['kind']) {
    const g = new THREE.Group();
    const color =
      kind === 'medkit'
        ? 0x2fb96e
        : kind === 'grenade'
          ? 0xc97b2c
          : kind === 'ammo'
            ? 0xd99b38
            : 0x4b93d1;
    const base = new THREE.Mesh(
      kind === 'grenade'
        ? new THREE.SphereGeometry(0.24, 10, 10)
        : new THREE.BoxGeometry(0.55, 0.36, 0.42),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.42, roughness: 0.35 })
    );
    base.position.y = 0.28;
    const accent = new THREE.Mesh(
      kind === 'medkit'
        ? new THREE.BoxGeometry(0.24, 0.08, 0.45)
        : new THREE.BoxGeometry(0.18, 0.18, 0.18),
      new THREE.MeshBasicMaterial({ color: kind === 'medkit' ? 0xf4f7fa : 0xffe29e })
    );
    accent.position.y = kind === 'grenade' ? 0.52 : 0.28;
    g.add(base, accent);
    g.position.copy(pos);
    this.scene.add(g);
    this.loots.push({ mesh: g, pos: pos.clone(), kind, collected: false, phase: Math.random() * 6 });
  }

  private spawnProtectedBox(pos: THREE.Vector3, label: string) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.62, 0.66),
      new THREE.MeshStandardMaterial({
        color: 0x2b3138,
        metalness: 0.68,
        roughness: 0.32,
      })
    );
    body.position.y = 0.38;
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.12, 0.7),
      new THREE.MeshStandardMaterial({
        color: 0xe8a534,
        emissive: 0xd6841c,
        emissiveIntensity: 0.85,
        metalness: 0.5,
        roughness: 0.28,
      })
    );
    trim.position.y = 0.46;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.84, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffc857,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.08;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.24, 3.6, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffc857,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    beam.position.y = 1.9;
    g.add(body, trim, halo, beam);
    g.position.copy(pos);
    this.scene.add(g);
    this.boxes.push({
      mesh: g,
      halo,
      pos: pos.clone(),
      label,
      collected: false,
      phase: Math.random() * 6,
    });
  }

  private resetHeroPosition() {
    const sp = getLevelConfig(this.level).spawn;
    this.heroPos.set(sp.x, this.world.groundHeightAt(sp.x, sp.z), sp.z);
    this.heroVel.set(0, 0, 0);
    this.heroYaw = sp.yaw;
    this.heroFacingYaw = sp.yaw;
    this.heroPitch = 0.14;
    this.heroGrounded = true;
    this.heroRig.root.position.copy(this.heroPos);
    this.heroRig.root.rotation.y = this.heroFacingYaw;
  }

  // =========================================================================
  // PUBLIC CONTROLS API (Called by React HUD)
  // =========================================================================
  public setAppearance(gender: CharacterGender, dressCode: DressCodeId) {
    if (this.gender === gender && this.dressCode === dressCode) return;
    this.gender = gender;
    this.dressCode = dressCode;
    this.rebuildHero();
    this.pushHud();
  }

  public startGame(startLevel = 1) {
    this.audio.unlock();
    this.level = Math.max(1, Math.floor(startLevel));
    const cfg = getLevelConfig(this.level);
    if (cfg.recommendedTime) {
      this.applyTimeOfDay(cfg.recommendedTime);
    }
    this.resetRun();
    this.mode = 'playing';
    this.coopClient?.sendMissionReset(this.level);
    this.showBanner(cfg.briefing, 4.4);
    this.pushHud();
  }

  public jumpToLevel(level: number) {
    this.audio.unlock();
    this.level = Math.max(1, Math.floor(level));
    const cfg = getLevelConfig(this.level);
    if (cfg.recommendedTime) {
      this.applyTimeOfDay(cfg.recommendedTime);
    }
    this.resetRun();
    this.mode = 'playing';
    this.coopClient?.sendMissionReset(this.level);
    this.showBanner(cfg.briefing, 4.4);
    this.pushHud();
  }

  public restartGame() {
    this.audio.unlock();
    this.resetRun();
    this.mode = 'playing';
    this.coopClient?.sendMissionReset(this.level);
    this.showBanner(`Level ${this.level} restarted — Collect 3 boxes & eliminate squad`, 3.5);
    this.pushHud();
  }

  public nextLevel() {
    this.audio.unlock();
    this.level += 1;
    const cfg = getLevelConfig(this.level);
    if (cfg.recommendedTime) {
      this.applyTimeOfDay(cfg.recommendedTime);
    }
    this.resetRun();
    this.mode = 'playing';
    this.coopClient?.sendMissionReset(this.level);
    this.showBanner(cfg.briefing, 4.4);
    this.pushHud();
  }

  public useMedkit() {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    if (this.medkits <= 0) {
      this.showBanner('No medkits left!', 1.5);
      return;
    }
    if (this.health >= this.maxHealth && this.armor >= 100) {
      this.showBanner('Health & Armor already full', 1.4);
      return;
    }
    this.medkits -= 1;
    this.heroHealAnimTimer = 1.4;
    this.health = Math.min(this.maxHealth, this.health + 55);
    this.armor = Math.min(100, this.armor + 25);
    this.damageFlash = 0;
    this.audio.playHeal();
    this.vfx.spawnBurst(_v1.set(this.heroPos.x, this.heroPos.y + 1.0, this.heroPos.z), 12, 0x38d683, 2.8, 0.55, 3, 0.5);
    this.showBanner('Medkit used (+55 HP, +25 Armor)', 2.0);
    this.pushHud();
  }

  public throwGrenade() {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    if (this.grenadesCount <= 0) {
      this.showBanner('No grenades left!', 1.5);
      return;
    }
    this.grenadesCount -= 1;
    this.heroThrowAnimTimer = 0.72;
    this.audio.playGrenadeThrow();

    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x3f4c34, metalness: 0.45, roughness: 0.55 })
    );
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.04, 0.08, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a8f94, metalness: 0.85, roughness: 0.25 })
    );
    cap.position.y = 0.11;
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), tipMat);
    tip.position.y = 0.15;
    g.add(body, cap, tip);

    this.camera.getWorldDirection(_v3);
    const startPos = this.camera.position.clone().addScaledVector(_v3, 0.75);
    startPos.y -= 0.12;
    g.position.copy(startPos);
    this.scene.add(g);

    const vel = _v3.clone().multiplyScalar(18.5);
    vel.y += 5.4;
    this.grenadesLive.push({
      mesh: g,
      tipMat,
      pos: startPos,
      vel,
      fuse: 1.85,
    });
    this.showBanner('Frag grenade thrown!', 1.3);
    this.pushHud();
  }

  public togglePause() {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.clearHeldInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.pushHud();
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.lastFrameMs = performance.now();
      this.pushHud();
    }
  }

  public toggleMute() {
    this.audio.unlock();
    this.audio.toggleMute();
    this.pushHud();
  }

  public setJoystick(x: number, y: number) {
    this.joyX = THREE.MathUtils.clamp(x, -1, 1);
    this.joyY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public triggerJump() {
    this.audio.unlock();
    this.jumpBufferTimer = 0.14;
  }

  public setSprintToggle(on?: boolean) {
    this.sprintToggle = typeof on === 'boolean' ? on : !this.sprintToggle;
  }

  public toggleCrouch() {
    this.isCrouching = !this.isCrouching;
    if (this.isCrouching) this.sprintToggle = false;
  }

  public setAds(active: boolean) {
    this.isAds = active;
  }

  public setFireHeld(active: boolean) {
    this.audio.unlock();
    if (active && !this.fireTriggerHeld) {
      this.justFiredSemi = true;
    }
    this.fireTriggerHeld = active;
  }

  public triggerReload() {
    this.audio.unlock();
    if (this.mode !== 'playing' || this.reloading) return;
    const w = WEAPONS[this.activeWeapon];
    if (this.ammoInMag[this.activeWeapon] >= w.magSize) return;
    if (!this.balanceSettings.infiniteAmmo && this.ammoReserve[this.activeWeapon] <= 0) {
      this.audio.playEmptyClick();
      return;
    }
    this.reloading = true;
    this.reloadTimer = w.reloadTime / Math.max(0.4, this.balanceSettings.reloadSpeedMult);
    this.audio.playReload();
  }

  public selectWeapon(wid: WeaponId) {
    if (this.activeWeapon === wid) return;
    this.activeWeapon = wid;
    this.reloading = false;
    this.reloadTimer = 0;
    this.syncHeroWeaponVisibility();
    this.audio.playReload();
    this.pushHud();
  }

  public setVehicleThrottle(active: boolean) {
    this.audio.unlock();
    this.vehGasHeld = active;
  }

  public setVehicleBrake(active: boolean) {
    this.audio.unlock();
    this.vehBrakeHeld = active;
  }

  public setVehicleHandbrake(active: boolean) {
    this.vehHandbrakeHeld = active;
  }

  public setVehicleSteer(dir: -1 | 0 | 1) {
    this.vehSteerDir = dir;
  }

  public toggleVehicleFly() {
    this.audio.unlock();
    if (!this.activeVehicle) return;
    this.vehicleFlying = !this.vehicleFlying;
    const car = this.activeVehicle;
    for (const th of car.thrusters) th.visible = this.vehicleFlying;
    if (this.vehicleFlying) {
      this.vehVerticalVel = Math.max(this.vehVerticalVel, 6.5);
    } else {
      this.vehFlyUpHeld = false;
      this.vehFlyDownHeld = false;
    }
    this.pushHud();
  }

  public setVehicleClimb(active: boolean) {
    this.vehFlyUpHeld = active;
  }

  public setVehicleDescend(active: boolean) {
    this.vehFlyDownHeld = active;
  }

  public triggerHorn() {
    this.audio.unlock();
    if (this.activeVehicle) this.audio.playHorn();
  }

  public exitVehicle() {
    const car = this.activeVehicle;
    if (!car) return;
    car.occupied = false;
    car.speed = 0;
    this.vehicleFlying = false;
    this.vehFlyUpHeld = false;
    this.vehFlyDownHeld = false;
    this.vehVerticalVel = 0;
    for (const th of car.thrusters) th.visible = false;
    const groundY = this.world.walkableHeightAt(car.pos.x, car.pos.z, car.pos.y);
    if (car.pos.y > groundY) {
      car.pos.y = groundY;
      car.root.position.y = groundY;
      car.bodyGroup.rotation.set(0, 0, 0);
    }
    this.syncVehicleCollider(car);
    this.activeVehicle = null;
    this.vehGasHeld = false;
    this.vehBrakeHeld = false;
    this.vehHandbrakeHeld = false;
    this.vehSteerDir = 0;
    this.audio.stopEngine();
    this.audio.playCarDoor();
    for (const cone of car.headlightCones) cone.visible = false;
    if (this.headlightSpot) {
      this.headlightSpot.intensity = 0;
      this.headlightSpot.visible = false;
    }

    // Place player beside the clearest side of the car (driver left first, else passenger right)
    const sideX = -Math.cos(car.yaw);
    const sideZ = Math.sin(car.yaw);
    const dist = car.halfWidth + 1.25;
    const leftX = car.pos.x + sideX * dist;
    const leftZ = car.pos.z + sideZ * dist;
    const leftY = this.world.walkableHeightAt(leftX, leftZ, car.pos.y);
    this.heroPos.set(leftX, leftY, leftZ);
    this.resolveCircleColliders(leftX, leftZ, 0.44, this.heroPos, leftY, car.collider);
    const leftMoved = Math.hypot(this.heroPos.x - leftX, this.heroPos.z - leftZ);
    if (leftMoved > 0.6) {
      const rightX = car.pos.x - sideX * dist;
      const rightZ = car.pos.z - sideZ * dist;
      const rightY = this.world.walkableHeightAt(rightX, rightZ, car.pos.y);
      this.heroPos.set(rightX, rightY, rightZ);
      this.resolveCircleColliders(rightX, rightZ, 0.44, this.heroPos, rightY, car.collider);
    }
    this.heroVel.set(0, 0, 0);
    this.heroYaw = car.yaw + Math.PI;
    this.heroFacingYaw = this.heroYaw;
    this.heroRig.root.visible = this.motionSettings.cameraMode !== 'fpp';
    this.pushHud();
  }

  private enterVehicle(car: DrivableVehicle) {
    if (this.activeVehicle) return;
    this.activeVehicle = car;
    car.occupied = true;
    this.vehicleFlying = false;
    this.vehFlyUpHeld = false;
    this.vehFlyDownHeld = false;
    this.vehVerticalVel = 0;
    this.isAds = false;
    this.fireTriggerHeld = false;
    this.reloading = false;
    this.isCrouching = false;
    this.vehCamYawOffset = 0;
    this.bannerText = null;
    this.bannerTimer = 0;
    this.heroRig.root.visible = false;
    this.audio.playCarDoor();
    this.audio.startEngine();
    for (const cone of car.headlightCones) cone.visible = true;
    for (const th of car.thrusters) th.visible = false;
    if (this.headlightSpot) this.headlightSpot.visible = true;
    this.pushHud();
  }

  private syncVehicleCollider(car: DrivableVehicle) {
    const cos = Math.abs(Math.cos(car.yaw));
    const sin = Math.abs(Math.sin(car.yaw));
    const hw = cos * car.halfWidth + sin * car.halfLength;
    const hd = sin * car.halfWidth + cos * car.halfLength;
    car.collider.minX = car.pos.x - hw;
    car.collider.maxX = car.pos.x + hw;
    car.collider.minZ = car.pos.z - hd;
    car.collider.maxZ = car.pos.z + hd;
    car.collider.minY = car.pos.y;
    car.collider.maxY = car.pos.y + 1.85;
  }

  public triggerInteractOrMelee() {
    this.audio.unlock();
    if (this.mode !== 'playing') return;

    // 0. If currently driving, exit vehicle cleanly!
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }

    // 1. Check nearby protected supply boxes first
    for (const bx of this.boxes) {
      if (!bx.collected && bx.pos.distanceToSquared(this.heroPos) < 9.0) {
        this.collectProtectedBox(bx);
        return;
      }
    }

    // 2. Check nearby drivable vehicles (generous 5.4m reach from door, hood, or trunk)
    for (const v of this.world.vehicles) {
      const dy = Math.abs(v.pos.y - this.heroPos.y);
      if (dy < 2.6 && Math.hypot(v.pos.x - this.heroPos.x, v.pos.z - this.heroPos.z) < 5.4) {
        this.enterVehicle(v);
        return;
      }
    }

    // 3. Check nearby swinging doors
    for (const b of this.world.buildings) {
      for (const leaf of b.doorLeaves) {
        if (leaf.worldPos.distanceTo(this.heroPos) < 3.0) {
          leaf.isOpen = !leaf.isOpen;
          this.audio.playReload();
          return;
        }
      }
    }

    // 2. Otherwise perform tactical melee / silent takedown
    if (this.heroMeleeTimer > 0) return;
    this.heroMeleeTimer = 0.36;
    this.audio.playMelee();
    const forwardX = -Math.sin(this.heroYaw);
    const forwardZ = -Math.cos(this.heroYaw);

    let hitAny = false;
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const dx = e.pos.x - this.heroPos.x;
      const dz = e.pos.z - this.heroPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.8) {
        const dot = (dx * forwardX + dz * forwardZ) / Math.max(0.01, dist);
        if (dot > 0.25 || dist < 1.35) {
          const stealthKill = e.state !== 'combat';
          this.damageEnemy(e, stealthKill ? 250 : 68, false);
          hitAny = true;
        }
      }
    }
    if (hitAny) {
      this.camShake = Math.max(this.camShake, 0.25);
    }
  }

  private resetRun() {
    this.maxHealth = Math.round(this.balanceSettings.playerMaxHealth);
    this.health = this.maxHealth;
    this.armor = Math.round(this.balanceSettings.playerStartArmor);
    this.stamina = 100;
    this.activeWeapon = 'rifle';
    this.ammoInMag = {
      pistol: WEAPONS.pistol.magSize,
      rifle: WEAPONS.rifle.magSize,
      shotgun: WEAPONS.shotgun.magSize,
      sniper: WEAPONS.sniper.magSize,
    };
    const cfg = getLevelConfig(this.level);
    this.ammoReserve = {
      pistol: Math.round(75 * cfg.startReserveMult),
      rifle: Math.round(90 * cfg.startReserveMult),
      shotgun: Math.round(24 * cfg.startReserveMult),
      sniper: Math.round(15 * cfg.startReserveMult),
    };
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.isAds = false;
    this.isCrouching = false;
    this.sprintToggle = false;
    this.medkits = cfg.startMedkits;
    this.grenadesCount = cfg.startGrenades;
    this.levelRewardCoins = 0;
    this.phase = 'investigate';
    this.supplierSpotted = false;
    this.suspicion = 0;
    this.stealthBonus = true;
    this.kills = 0;
    this.headshots = 0;
    this.intelCollected = 0;
    this.score = 0;
    this.elapsedTime = 0;
    this.damageFlash = 0;
    this.hitMarker = 0;
    this.hitstopTimer = 0;
    if (this.activeVehicle) {
      this.activeVehicle.occupied = false;
      this.activeVehicle.speed = 0;
      for (const th of this.activeVehicle.thrusters) th.visible = false;
      this.syncVehicleCollider(this.activeVehicle);
      for (const cone of this.activeVehicle.headlightCones) cone.visible = false;
      this.activeVehicle = null;
      this.audio.stopEngine();
    }
    this.vehicleFlying = false;
    this.vehFlyUpHeld = false;
    this.vehFlyDownHeld = false;
    this.vehVerticalVel = 0;
    this.vehGasHeld = false;
    this.vehBrakeHeld = false;
    this.vehHandbrakeHeld = false;
    this.vehSteerDir = 0;
    if (this.headlightSpot) {
      this.headlightSpot.intensity = 0;
      this.headlightSpot.visible = false;
    }
    this.spawnWorldActors();
    this.resetHeroPosition();
    this.syncHeroWeaponVisibility();
    this.forceShadowRefresh = true;
  }

  private showBanner(text: string, duration = 3.2) {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  // =========================================================================
  // EVENT HANDLERS
  // =========================================================================
  private buildSpatialColliderGrid() {
    this.colliderGrid.clear();
    const list = this.world.colliders;
    this.colliderStamp = new Int32Array(list.length);
    const cs = this.spatialCellSize;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (this.vehicleColliderSet.has(c)) continue; // Vehicles checked dynamically!
      const cx0 = Math.floor(c.minX / cs);
      const cx1 = Math.floor(c.maxX / cs);
      const cz0 = Math.floor(c.minZ / cs);
      const cz1 = Math.floor(c.maxZ / cs);
      for (let gx = cx0; gx <= cx1; gx++) {
        for (let gz = cz0; gz <= cz1; gz++) {
          const key = (gx + 512) * 1024 + (gz + 512);
          let bucket = this.colliderGrid.get(key);
          if (!bucket) {
            bucket = [];
            this.colliderGrid.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }
  }

  private applyRenderResolution() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const effRatio = Math.max(0.65, this.basePixelRatio * this.renderScale);
    this.renderer.setPixelRatio(effRatio);
    this.renderer.setSize(w, h);
    if (this.composer && this.useComposer) {
      this.composer.setPixelRatio(effRatio);
      this.composer.setSize(w, h);
      if (this.bloomPass) {
        this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      }
    }
  }

  private handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyRenderResolution();
  }

  private handleKeyDown(e: KeyboardEvent) {
    // Do not hijack keystrokes when user is typing in Admin Studio inputs/code editor
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    if (this.mode === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      this.togglePause();
      return;
    }

    if (this.mode !== 'playing') return;

    if (e.code === 'Space') {
      if (!this.activeVehicle) this.triggerJump();
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprintHeld = true;
    if (e.code === 'KeyC' && !this.activeVehicle) this.toggleCrouch();
    if (e.code === 'KeyR' && !this.activeVehicle) this.triggerReload();
    if (e.code === 'KeyF' || e.code === 'KeyE') this.triggerInteractOrMelee();
    if (e.code === 'KeyB' && this.activeVehicle) this.toggleVehicleFly();
    if (e.code === 'KeyH') {
      if (this.activeVehicle) this.triggerHorn();
      else this.useMedkit();
    }
    if (e.code === 'KeyQ' && !this.activeVehicle) this.useMedkit();
    if (e.code === 'KeyG' && !this.activeVehicle) this.throwGrenade();
    if (e.code === 'Digit1' && !this.activeVehicle) this.selectWeapon('pistol');
    if (e.code === 'Digit2' && !this.activeVehicle) this.selectWeapon('rifle');
    if (e.code === 'Digit3' && !this.activeVehicle) this.selectWeapon('shotgun');
    if (e.code === 'Digit4' && !this.activeVehicle) this.selectWeapon('sniper');
    if (e.code === 'KeyM') this.toggleMute();
    if (e.code === 'KeyV') this.toggleCameraMode();
    if (e.code === 'KeyN') this.cycleTimeOfDay();
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprintHeld = false;
  }

  private handleMouseDown(e: MouseEvent) {
    if (this.mode !== 'playing') return;
    if (this.touchLookId !== null) return; // Ignore synthesized mouse event during touch aim drag
    this.audio.unlock();
    if (e.button === 2) {
      this.isAds = true;
      return;
    }
    if (e.button === 0) {
      this.dragLookActive = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      // Fire immediately on click if pointer locked, otherwise drag looks cleanly + left-click also shoots if quick tap
      if (document.pointerLockElement === this.renderer.domElement) {
        this.setFireHeld(true);
      } else {
        this.setFireHeld(true);
      }
    }
  }

  private handleMouseUp(e: MouseEvent) {
    if (e.button === 2) {
      this.isAds = false;
    }
    if (e.button === 0) {
      this.dragLookActive = false;
      this.setFireHeld(false);
    }
  }

  private handleMouseMove(e: MouseEvent) {
    if (this.mode !== 'playing') return;
    const baseSens = (this.isAds ? 0.0014 : 0.0028) * this.motionSettings.aimSensitivity;
    const ySign = this.motionSettings.invertY ? -1 : 1;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.heroYaw -= e.movementX * baseSens;
      this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + e.movementY * baseSens * ySign, -1.12, 1.05);
    } else if (this.dragLookActive) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.heroYaw -= dx * baseSens * 1.35;
      this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + dy * baseSens * 1.25 * ySign, -1.12, 1.05);
    }
  }

  private handleCanvasPointerDown(e: PointerEvent) {
    if (e.pointerType === 'mouse') return; // Mouse handled cleanly via handleMouseDown
    if (this.mode !== 'playing') return;
    if (this.touchLookId !== null) return; // Keep active aiming finger locked during multi-touch
    e.preventDefault();
    this.audio.unlock();
    this.touchLookId = e.pointerId;
    this.lastTouchX = e.clientX;
    this.lastTouchY = e.clientY;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  }

  private handleCanvasPointerMove(e: PointerEvent) {
    if (e.pointerType === 'mouse') return;
    if (this.touchLookId !== e.pointerId) return;
    if (this.mode !== 'playing') return;
    e.preventDefault();
    const dx = e.clientX - this.lastTouchX;
    const dy = e.clientY - this.lastTouchY;
    this.lastTouchX = e.clientX;
    this.lastTouchY = e.clientY;
    this.addLookDelta(dx, dy);
  }

  private handleCanvasPointerUp(e: PointerEvent) {
    if (this.touchLookId !== e.pointerId) return;
    this.touchLookId = null;
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  }

  private clearHeldInputs() {
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.sprintHeld = false;
    this.fireTriggerHeld = false;
    this.isAds = false;
    this.dragLookActive = false;
    this.touchLookId = null;
    this.vehGasHeld = false;
    this.vehBrakeHeld = false;
    this.vehHandbrakeHeld = false;
    this.vehSteerDir = 0;
  }

  public addLookDelta(dx: number, dy: number) {
    if (this.mode !== 'playing') return;
    if (this.activeVehicle) {
      this.vehCamYawOffset = THREE.MathUtils.clamp(this.vehCamYawOffset - dx * 0.005, -2.2, 2.2);
      this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + dy * 0.0035, -0.35, 0.55);
      return;
    }
    const isSniperAds = this.isAds && WEAPONS[this.activeWeapon].hasScope;
    const sensX = (isSniperAds ? 0.00105 : this.isAds ? 0.0024 : 0.0068) * this.motionSettings.aimSensitivity;
    const sensY = (isSniperAds ? 0.0009 : this.isAds ? 0.0021 : 0.0058) * this.motionSettings.aimSensitivity;
    const ySign = this.motionSettings.invertY ? -1 : 1;
    this.heroYaw -= dx * sensX;
    this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + dy * sensY * ySign, -1.12, 1.05);
  }

  // =========================================================================
  // MAIN SIMULATION LOOP (Software-WebGL safe pacing)
  // =========================================================================
  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      if (this.pageHidden) {
        this.frameId = requestAnimationFrame(tick);
        return;
      }
      const now = performance.now();
      const rawMs = now - this.lastFrameMs;
      const rawDt = rawMs / 1000;
      this.lastFrameMs = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      this.clockTime += dt;

      // Adaptive FPS governor (Unreal TSR / Unity Dynamic Resolution style)
      if (!this.isSoftwareGl && rawMs > 0 && rawMs < 250) {
        this.avgFrameMs = this.avgFrameMs * 0.9 + rawMs * 0.1;
        this.perfSampleFrames++;
        if (this.perfAdjustCooldown > 0) this.perfAdjustCooldown -= dt;
        if (this.perfSampleFrames > 45 && this.perfAdjustCooldown <= 0) {
          this.perfSampleFrames = 0;
          if (this.avgFrameMs > 23 && this.renderScale > 0.7) {
            if (this.useComposer) {
              this.useComposer = false;
            } else {
              this.renderScale = Math.max(0.7, this.renderScale - 0.12);
              this.applyRenderResolution();
            }
            this.perfAdjustCooldown = 2.0;
          } else if (this.avgFrameMs < 14.5 && this.renderScale < 1.0) {
            this.renderScale = Math.min(1.0, this.renderScale + 0.08);
            this.applyRenderResolution();
            this.perfAdjustCooldown = 3.0;
          }
        }
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.stepSimulation(dt);
      }

      // Throttled shadow map updates (50-67% GPU savings with crisp shadows)
      if (this.renderer.shadowMap.enabled) {
        this.shadowFrameCounter++;
        const shadowStride = this.isMobileTier ? 3 : 2;
        if (this.forceShadowRefresh || this.shadowFrameCounter % shadowStride === 0) {
          this.forceShadowRefresh = false;
          this.renderer.shadowMap.needsUpdate = true;
        }
      }

      if (this.composer && this.useComposer) {
        if (this.gradePass) {
          this.gradePass.uniforms.uTime.value = this.clockTime;
        }
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void) {
    try {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } catch {
      this.frameId = window.setTimeout(cb, 90);
    }
  }

  private stepSimulation(dt: number) {
    this.world.update(this.clockTime, dt, this.heroPos);
    this.modRuntime.update(dt, this.clockTime, this.heroPos);
    this.vfx.update(dt, this.clockTime, this.world.campfirePos);
    this.updateAnimals(dt);
    this.heroHealAnimTimer = Math.max(0, this.heroHealAnimTimer - dt);
    this.heroThrowAnimTimer = Math.max(0, this.heroThrowAnimTimer - dt);
    this.heroInteractAnimTimer = Math.max(0, this.heroInteractAnimTimer - dt);
    this.heroShootAnimTimer = Math.max(0, this.heroShootAnimTimer - dt);
    this.currentHeroAction = this.computeHeroActionState();
    this.updateCustomHeroAnimation(dt, this.mode === 'playing' ? Math.hypot(this.heroVel.x, this.heroVel.z) : 0);
    this.updateCoop(dt);

    // Subtle atmospheric wolf howl timer in forest
    if (this.mode === 'playing') {
      this.wolfHowlTimer -= dt;
      if (this.wolfHowlTimer <= 0) {
        this.wolfHowlTimer = 26 + Math.random() * 22;
        if (this.heroPos.x < 10) this.audio.playWolfHowl();
      }
    }

    if (this.mode === 'title') {
      // Live scenic hero showcase on the bridge overlooking the dark pine forest & city skyline
      const orbit = Math.sin(this.clockTime * 0.22) * 0.42;
      const hx = this.heroPos.x;
      const hz = this.heroPos.z;
      const hy = this.heroPos.y;
      _camGoal.set(hx + Math.cos(orbit + 0.65) * 4.9, hy + 2.05, hz + Math.sin(orbit + 0.65) * 4.9);
      _lookGoal.set(hx - 1.15, hy + 1.05, hz + 0.65);
      this.camPos.lerp(_camGoal, 1 - Math.exp(-3 * dt));
      this.camLook.lerp(_lookGoal, 1 - Math.exp(-4 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      animateHumanRig(this.heroRig, {
        phase: this.clockTime * 1.4,
        speedNorm: 0,
        isGrounded: true,
        isCrouching: false,
        isAiming: false,
        recoil: 0,
        meleeSwing: 0,
        deadProgress: 0,
        hasWeapon: true,
        dt,
      });
      this.sunLight.position.set(this.heroPos.x - 36, 60, this.heroPos.z + 36);
      this.sunLight.target.position.copy(this.heroPos);
      return;
    }

    if (this.mode !== 'playing') {
      return;
    }

    this.elapsedTime += dt;
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.hitMarker = Math.max(0, this.hitMarker - dt * 4.2);
    this.camShake = Math.max(0, this.camShake - dt * 5.2);
    this.heroRecoil = Math.max(0, this.heroRecoil - dt * 8.0);
    // Smoothly recover subtle vertical recoil kick after firing stops
    if (this.recoilRecoverPitch > 0.0005 && !this.fireTriggerHeld) {
      const rec = Math.min(this.recoilRecoverPitch, dt * 0.28);
      this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + rec, -1.12, 1.05);
      this.recoilRecoverPitch -= rec;
    }
    this.heroMeleeTimer = Math.max(0, this.heroMeleeTimer - dt);

    // Optional automatic Day -> Twilight -> Night cycle
    if (this.worldMood.autoCycle) {
      const cyclePhase = (this.clockTime * this.worldMood.cycleSpeed) / 60;
      const frac = ((cyclePhase % 1) + 1) % 1;
      const next: TimeOfDayPreset = frac < 0.36 ? 'day' : frac < 0.68 ? 'twilight' : 'night';
      if (next !== this.worldMood.timeOfDay) {
        this.applyTimeOfDay(next);
      }
    }

    if (this.activeVehicle) {
      this.updateVehicle(dt);
    } else {
      this.updateHero(dt);
      this.updateWeaponSystem(dt);
    }
    this.updateMissionLogic(dt);
    this.updateEnemies(dt);
    this.updateCivilians(dt);
    this.updateLoots(dt);
    this.updateProtectedBoxes(dt);
    this.updateGrenades(dt);
    this.updateLevelBeacons(dt);
    this.updateRain(dt);
    this.updateCamera(dt);

    // Keep shadow frustum tight around player for razor shadows
    this.sunLight.position.set(this.heroPos.x - 36, 62, this.heroPos.z + 34);
    this.sunLight.target.position.copy(this.heroPos);

    // Throttle React HUD updates (10Hz) so React never touches the 60fps 3D loop
    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.pushHud();
    }
  }

  private updateHero(dt: number) {
    // Combine WASD + Freehand Circle Joystick
    let inputX = this.joyX;
    let inputY = this.joyY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputY -= 1;

    const mag = Math.hypot(inputX, inputY);
    if (mag > 1) {
      inputX /= mag;
      inputY /= mag;
    }

    const joySprint = Math.hypot(this.joyX, this.joyY) > 0.78;
    const wantsSprint = (this.sprintHeld || this.sprintToggle || joySprint) && mag > 0.25 && !this.isCrouching && !this.isAds;
    const isSprinting = wantsSprint && this.stamina > 6;

    if (isSprinting) {
      this.stamina = Math.max(0, this.stamina - 22 * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + 18 * dt);
    }

    // Smooth yaw turn when using A/D only? Camera-relative movement:
    _forward.set(-Math.sin(this.heroYaw), 0, -Math.cos(this.heroYaw));
    _right.set(Math.cos(this.heroYaw), 0, -Math.sin(this.heroYaw));
    _v1.set(0, 0, 0).addScaledVector(_forward, inputY).addScaledVector(_right, inputX);

    const wepMult = WEAPONS[this.activeWeapon].moveSpeedMult;
    const baseSpeed = this.isCrouching
      ? 3.8 * this.motionSettings.moveSpeedMult
      : this.isAds
        ? 4.6 * this.motionSettings.moveSpeedMult
        : isSprinting
          ? 10.8 * this.motionSettings.moveSpeedMult * this.motionSettings.sprintSpeedMult
          : 7.2 * this.motionSettings.moveSpeedMult;
    const targetVx = _v1.x * baseSpeed * wepMult;
    const targetVz = _v1.z * baseSpeed * wepMult;

    this.heroVel.x = THREE.MathUtils.damp(this.heroVel.x, targetVx, 18, dt);
    this.heroVel.z = THREE.MathUtils.damp(this.heroVel.z, targetVz, 18, dt);

    // Coyote time & jump buffer
    if (this.heroGrounded) this.coyoteTimer = 0.14;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.heroVel.y = this.motionSettings.jumpPower;
      this.heroGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.isCrouching = false;
      this.audio.playJump();
    }

    // Gravity
    this.heroVel.y -= 22.5 * dt;

    // Move + slide against world colliders
    const nextX = this.heroPos.x + this.heroVel.x * dt;
    const nextZ = this.heroPos.z + this.heroVel.z * dt;
    this.resolveCircleColliders(nextX, nextZ, 0.42, this.heroPos);

    // Natural outdoor radius clamp (expands automatically when map extensions enlarge playRadius)
    const maxPlayRadius = this.modRuntime.getPlayRadius();
    const rad = Math.hypot(this.heroPos.x, this.heroPos.z);
    if (rad > maxPlayRadius) {
      const k = maxPlayRadius / rad;
      this.heroPos.x *= k;
      this.heroPos.z *= k;
    }

    // Ground & Bridge height check
    const groundY = this.getWalkableHeightAt(this.heroPos.x, this.heroPos.z);
    const wasGrounded = this.heroGrounded;
    this.heroPos.y += this.heroVel.y * dt;
    if (this.heroPos.y <= groundY) {
      if (!wasGrounded && this.heroVel.y < -4.5) {
        this.audio.playLand();
      }
      this.heroPos.y = groundY;
      this.heroVel.y = 0;
      this.heroGrounded = true;
    } else {
      this.heroGrounded = false;
    }

    // Orient hero body cleanly toward aim direction during FPP/ADS/fire (instant snap when shooting!)
    const speedH = Math.hypot(this.heroVel.x, this.heroVel.z);
    let desiredYaw = this.heroFacingYaw;
    const isFpp = this.motionSettings.cameraMode === 'fpp';
    if (isFpp || this.isAds || this.fireTriggerHeld || this.heroMeleeTimer > 0) {
      desiredYaw = this.heroYaw + Math.PI;
      this.heroFacingYaw = desiredYaw;
    } else if (speedH > 0.6) {
      desiredYaw = Math.atan2(this.heroVel.x, this.heroVel.z);
      let diff = desiredYaw - this.heroFacingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.heroFacingYaw += diff * Math.min(1, 16 * dt);
    }

    // Hide hero mesh in FPP mode so camera never clips inside head/shoulders
    this.heroRig.root.visible = !(this.mode === 'playing' && isFpp);
    this.heroRig.root.position.copy(this.heroPos);
    this.heroRig.root.rotation.y = this.heroFacingYaw;

    const speedNorm = THREE.MathUtils.clamp(speedH / 10.6, 0, 1);
    this.heroAnimPhase += dt * (speedH > 0.4 ? 2.2 + speedNorm * 10.2 : 1.5);
    const meleeArc = this.heroMeleeTimer > 0 ? Math.sin((this.heroMeleeTimer / 0.36) * Math.PI) : 0;

    animateHumanRig(this.heroRig, {
      phase: this.heroAnimPhase,
      speedNorm,
      isGrounded: this.heroGrounded,
      isCrouching: this.isCrouching,
      isAiming: this.isAds || this.fireTriggerHeld,
      recoil: this.heroRecoil,
      meleeSwing: meleeArc,
      deadProgress: 0,
      hasWeapon: true,
      dt,
      actionState: this.currentHeroAction,
      actionTime: this.clockTime,
    });

    // Surface-aware footsteps
    if (this.heroGrounded && speedH > 1.2) {
      this.heroStepTimer -= dt;
      if (this.heroStepTimer <= 0) {
        this.heroStepTimer = isSprinting ? 0.28 : this.isCrouching ? 0.56 : 0.4;
        const zone = this.world.getZoneLabel(this.heroPos.x, this.heroPos.z);
        const surf = zone.insideBuilding
          ? 'wood'
          : this.world.isAsphaltAt(this.heroPos.x, this.heroPos.z)
            ? 'asphalt'
            : 'grass';
        this.audio.playFootstep(surf, isSprinting);
      }
    }
  }

  private updateVehicle(dt: number) {
    const car = this.activeVehicle;
    if (!car) return;

    const kbFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const touchThrottle = (this.vehGasHeld ? 1 : 0) - (this.vehBrakeHeld ? 1 : 0);
    const joyThrottle = Math.abs(this.joyY) > 0.14 ? this.joyY : 0;
    const throttle = THREE.MathUtils.clamp(kbFwd !== 0 ? kbFwd : touchThrottle !== 0 ? touchThrottle : joyThrottle, -1, 1);

    const kbSteer = (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
    // vehSteerDir: -1 = left pedal (positive yaw), +1 = right pedal (negative yaw)
    const pedalSteer = -this.vehSteerDir;
    const steerInput = THREE.MathUtils.clamp(
      kbSteer !== 0 ? kbSteer : pedalSteer !== 0 ? pedalSteer : -this.joyX,
      -1,
      1
    );
    const handbrake = !this.vehicleFlying && (this.vehHandbrakeHeld || this.keys.has('Space'));
    const maxAllowedSpeed = this.vehicleFlying ? car.maxSpeed * 1.32 : car.maxSpeed;
    const accelForce = this.vehicleFlying ? car.accel * 1.28 : car.accel;

    const prevSpeed = car.speed;
    if (throttle > 0.05) {
      car.speed += accelForce * throttle * dt;
    } else if (throttle < -0.05) {
      if (car.speed > 1.2) {
        car.speed -= accelForce * 1.9 * dt; // crisp braking
      } else {
        car.speed += accelForce * 0.65 * throttle * dt; // reverse gear
      }
    } else {
      const drag = Math.exp((this.vehicleFlying ? -1.4 : -2.4) * dt);
      car.speed *= drag;
      if (Math.abs(car.speed) < 0.08) car.speed = 0;
    }
    if (handbrake) {
      car.speed *= Math.exp(-4.5 * dt);
    }
    car.speed = THREE.MathUtils.clamp(car.speed, -12, maxAllowedSpeed);

    // Responsive speed-sensitive steering (extra slip angle while drifting, smooth hover turning in Fly Mode!)
    const targetSteer = steerInput * 0.56;
    car.steerAngle = THREE.MathUtils.damp(car.steerAngle, targetSteer, 11, dt);
    const speedFactor = this.vehicleFlying
      ? 0.85
      : THREE.MathUtils.clamp(Math.abs(car.speed) / 7.5, 0, 1);
    const turnDir = car.speed >= -0.2 ? 1 : -1;
    const driftBoost = handbrake && Math.abs(car.speed) > 6 ? 1.55 : 1.0;
    car.yaw += car.steerAngle * 2.55 * speedFactor * turnDir * driftBoost * dt;

    // Move along vehicle forward axis (+Z local)
    const fwdX = Math.sin(car.yaw);
    const fwdZ = Math.cos(car.yaw);
    const nextX = car.pos.x + fwdX * car.speed * dt;
    const nextZ = car.pos.z + fwdZ * car.speed * dt;

    _v1.set(nextX, car.pos.y, nextZ);
    this.resolveCircleColliders(nextX, nextZ, Math.max(1.2, car.halfWidth + 0.18), _v1, car.pos.y, car.collider);
    const hitDist = Math.hypot(_v1.x - nextX, _v1.z - nextZ);
    if (hitDist > 0.03) {
      car.speed *= 0.42; // scrape/bounce loss without sticking
      this.camShake = Math.max(this.camShake, Math.min(0.35, hitDist * 0.8));
    }
    car.pos.x = _v1.x;
    car.pos.z = _v1.z;

    // Clamp to expanded map radius
    const maxR = this.modRuntime.getPlayRadius();
    const r = Math.hypot(car.pos.x, car.pos.z);
    if (r > maxR) {
      const k = maxR / r;
      car.pos.x *= k;
      car.pos.z *= k;
      car.speed *= 0.5;
    }

    // Multi-level height & Flying Car Physics!
    const prevY = car.pos.y;
    const groundY = this.getWalkableHeightAt(car.pos.x, car.pos.z, prevY);
    if (this.vehicleFlying) {
      const climb = (this.vehFlyUpHeld || this.keys.has('Space') ? 1 : 0)
        - (this.vehFlyDownHeld || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1 : 0);
      const targetVy = climb !== 0 ? climb * 14 : 0;
      this.vehVerticalVel = THREE.MathUtils.damp(this.vehVerticalVel, targetVy, 6.5, dt);
      const hoverMin = groundY + 2.2;
      const hoverMax = groundY + 52;
      let ny = prevY + this.vehVerticalVel * dt;
      if (ny < hoverMin) {
        ny = THREE.MathUtils.damp(ny, hoverMin, 10, dt);
        if (this.vehVerticalVel < 0) this.vehVerticalVel = 0;
      }
      if (ny > hoverMax) {
        ny = hoverMax;
        if (this.vehVerticalVel > 0) this.vehVerticalVel = 0;
      }
      this.vehThrusterPhase += dt * 14;
      const hoverBob = Math.sin(this.vehThrusterPhase * 0.25) * 0.08;
      car.pos.y = ny + hoverBob * dt;
      const thScale = 0.88 + Math.sin(this.vehThrusterPhase) * 0.16 + Math.abs(climb) * 0.4;
      for (const th of car.thrusters) {
        th.visible = true;
        th.scale.set(1, thScale, 1);
      }
    } else if (prevY > groundY + 0.12) {
      // Gentle glide back down to ground after turning Fly Mode off
      this.vehVerticalVel -= 18 * dt;
      car.pos.y = Math.max(groundY, prevY + this.vehVerticalVel * dt);
      if (car.pos.y <= groundY + 0.02) {
        car.pos.y = groundY;
        this.vehVerticalVel = 0;
        for (const th of car.thrusters) th.visible = false;
      }
    } else {
      car.pos.y = THREE.MathUtils.damp(prevY, groundY, 16, dt);
      this.vehVerticalVel = 0;
    }

    const aheadY = this.getWalkableHeightAt(car.pos.x + fwdX * 1.6, car.pos.z + fwdZ * 1.6, groundY);
    const backY = this.getWalkableHeightAt(car.pos.x - fwdX * 1.6, car.pos.z - fwdZ * 1.6, groundY);
    const terrainPitch = this.vehicleFlying
      ? THREE.MathUtils.clamp(-this.vehVerticalVel * 0.024, -0.32, 0.32)
      : THREE.MathUtils.clamp(-Math.atan2(aheadY - backY, 3.2), -0.35, 0.35);

    // Body suspension squat / dive / aero banking roll
    const accelG = THREE.MathUtils.clamp((car.speed - prevSpeed) / Math.max(0.008, dt), -25, 25);
    const rollScale = this.vehicleFlying ? 0.34 : 0.095;
    car.bodyGroup.rotation.x = THREE.MathUtils.damp(car.bodyGroup.rotation.x, terrainPitch - accelG * 0.0022, 10, dt);
    car.bodyGroup.rotation.z = THREE.MathUtils.damp(car.bodyGroup.rotation.z, -car.steerAngle * speedFactor * rollScale, 9, dt);

    car.root.position.copy(car.pos);
    car.root.rotation.y = car.yaw;

    // Spin wheels & pivot front steering tires
    const spinDelta = (car.speed * dt) / 0.37;
    for (let i = 0; i < car.wheels.length; i++) {
      car.wheels[i].rotation.x += spinDelta;
    }
    for (let i = 0; i < car.frontPivots.length; i++) {
      car.frontPivots[i].rotation.y = car.steerAngle;
    }

    // Brake light flare
    const isBraking = throttle < -0.1 || handbrake;
    for (const m of car.brakeMats) {
      m.emissiveIntensity = isBraking ? 3.2 : 1.05;
    }

    // Dynamic headlight spotlight following car nose
    if (this.headlightSpot) {
      this.headlightSpot.position.set(car.pos.x + fwdX * 2.2, car.pos.y + 1.15, car.pos.z + fwdZ * 2.2);
      this.headlightSpot.target.position.set(car.pos.x + fwdX * 26, car.pos.y + 0.1, car.pos.z + fwdZ * 26);
      this.headlightSpot.target.updateMatrixWorld();
      const nightOrBunker = this.worldMood.timeOfDay !== 'day' || this.world.isUndergroundAt(car.pos.x, car.pos.z, car.pos.y);
      this.headlightSpot.intensity = nightOrBunker ? 62 : 14;
    }

    // Drift tire smoke puffs
    if ((handbrake || Math.abs(car.steerAngle) > 0.36) && Math.abs(car.speed) > 9 && Math.random() < 0.35) {
      this.vfx.spawnBurst(_v1.set(car.pos.x - fwdX * 1.4, car.pos.y + 0.18, car.pos.z - fwdZ * 1.4), 2, 0x9aa4ad, 1.4, 0.4, 1.2, 0.25);
    }

    // High-speed vehicle ramming against enemies!
    if (Math.abs(car.speed) > 6.5) {
      for (const e of this.enemies) {
        if (e.state === 'dead') continue;
        if (Math.abs(e.pos.y - car.pos.y) > 2.2) continue;
        const dx = e.pos.x - car.pos.x;
        const dz = e.pos.z - car.pos.z;
        if (dx * dx + dz * dz < 6.2) {
          this.vfx.spawnBurst(_v1.set(e.pos.x, e.pos.y + 1.0, e.pos.z), 5, 0xd9a773, 2.8, 0.25, 2.6, 0.22);
          this.damageEnemy(e, Math.abs(car.speed) * 14, false);
          car.speed *= 0.85;
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.035);
          this.camShake = Math.max(this.camShake, 0.32);
        }
      }
    }

    // Sync hero position & camera yaw gently behind car
    this.heroPos.copy(car.pos);
    this.heroYaw = car.yaw + Math.PI + this.vehCamYawOffset;
    if (Math.abs(car.speed) > 2.5 && this.touchLookId === null && !this.dragLookActive) {
      this.vehCamYawOffset = THREE.MathUtils.damp(this.vehCamYawOffset, 0, 2.2, dt);
    }
    this.syncVehicleCollider(car);
    this.audio.updateEngine(Math.abs(car.speed) / car.maxSpeed, throttle);
  }

  private updateRain(dt: number) {
    if (!this.rainPoints || !this.rainPosAttr) return;
    const zone = this.world.getZoneLabel(this.heroPos.x, this.heroPos.z, this.heroPos.y);
    const hideRain = zone.insideBuilding !== null || zone.underground || this.worldMood.timeOfDay === 'day';
    this.rainPoints.visible = !hideRain;
    if (hideRain) return;

    this.rainPoints.position.set(this.heroPos.x, this.heroPos.y, this.heroPos.z);
    const arr = this.rainPosAttr.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= 24 * dt;
      arr[i] += 2.2 * dt;
      if (arr[i + 1] < -1.5) {
        arr[i + 1] = 24;
        arr[i] = (Math.random() - 0.5) * 68;
        arr[i + 2] = (Math.random() - 0.5) * 68;
      }
    }
    this.rainPosAttr.needsUpdate = true;
  }

  private getWalkableHeightAt(x: number, z: number, currentY?: number): number {
    return this.world.walkableHeightAt(x, z, currentY !== undefined ? currentY : this.heroPos.y);
  }

  private resolveSingleCollider(x: number, z: number, radius: number, c: ColliderBox, out: { x: number; z: number }, entityY = 0) {
    // Height-aware check: underground actors don't hit surface walls and vice versa!
    if (entityY > c.maxY + 0.12 || entityY + 1.55 < c.minY) return false;
    const closestX = THREE.MathUtils.clamp(x, c.minX, c.maxX);
    const closestZ = THREE.MathUtils.clamp(z, c.minZ, c.maxZ);
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        out.x = x + (dx / dist) * push;
        out.z = z + (dz / dist) * push;
      } else {
        const l = Math.abs(x - c.minX);
        const r = Math.abs(c.maxX - x);
        const t = Math.abs(z - c.minZ);
        const b = Math.abs(c.maxZ - z);
        const m = Math.min(l, r, t, b);
        if (m === l) out.x = c.minX - radius;
        else if (m === r) out.x = c.maxX + radius;
        else if (m === t) out.z = c.minZ - radius;
        else out.z = c.maxZ + radius;
      }
      return true;
    }
    return false;
  }

  private resolveCircleColliders(
    nx: number,
    nz: number,
    radius: number,
    outPos: THREE.Vector3,
    entityY?: number,
    skipCollider?: ColliderBox
  ) {
    const ey = entityY !== undefined ? entityY : this.heroPos.y;
    _colOut.x = nx;
    _colOut.z = nz;
    const cs = this.spatialCellSize;
    const worldList = this.world.colliders;
    const stamp = ++this.queryStamp;

    // 2D spatial hash broadphase: checks only 1-4 nearby cells instead of 400+ colliders!
    const cx0 = Math.floor((nx - radius) / cs);
    const cx1 = Math.floor((nx + radius) / cs);
    const cz0 = Math.floor((nz - radius) / cs);
    const cz1 = Math.floor((nz + radius) / cs);
    for (let gx = cx0; gx <= cx1; gx++) {
      for (let gz = cz0; gz <= cz1; gz++) {
        const bucket = this.colliderGrid.get((gx + 512) * 1024 + (gz + 512));
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const idx = bucket[bi];
          if (this.colliderStamp[idx] === stamp) continue;
          this.colliderStamp[idx] = stamp;
          const c = worldList[idx];
          if (c === skipCollider) continue;
          this.resolveSingleCollider(_colOut.x, _colOut.z, radius, c, _colOut, ey);
        }
      }
    }

    // Dynamic vehicle colliders (always accurate after driving/parking!)
    for (let i = 0; i < this.world.vehicles.length; i++) {
      const vc = this.world.vehicles[i].collider;
      if (vc === skipCollider) continue;
      this.resolveSingleCollider(_colOut.x, _colOut.z, radius, vc, _colOut, ey);
    }

    const modColliders = this.modRuntime.getAllColliders();
    for (let i = 0; i < modColliders.length; i++) {
      this.resolveSingleCollider(_colOut.x, _colOut.z, radius, modColliders[i], _colOut, ey);
    }
    const objColliders = this.sceneObjectColliders;
    for (let i = 0; i < objColliders.length; i++) {
      this.resolveSingleCollider(_colOut.x, _colOut.z, radius, objColliders[i], _colOut, ey);
    }
    outPos.x = _colOut.x;
    outPos.z = _colOut.z;
  }

  private updateWeaponSystem(dt: number) {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        const w = WEAPONS[this.activeWeapon];
        const needed = w.magSize - this.ammoInMag[this.activeWeapon];
        if (this.balanceSettings.infiniteAmmo) {
          this.ammoInMag[this.activeWeapon] = w.magSize;
        } else {
          const take = Math.min(needed, this.ammoReserve[this.activeWeapon]);
          this.ammoInMag[this.activeWeapon] += take;
          this.ammoReserve[this.activeWeapon] -= take;
        }
      }
      this.justFiredSemi = false;
      return;
    }

    const w = WEAPONS[this.activeWeapon];
    const wantsFire = w.isAuto ? this.fireTriggerHeld : this.justFiredSemi;
    this.justFiredSemi = false;

    if (wantsFire && this.fireCooldown <= 0) {
      if (this.ammoInMag[this.activeWeapon] <= 0) {
        this.audio.playEmptyClick();
        this.triggerReload();
        return;
      }
      this.fireActiveWeapon();
    }
  }

  private fireActiveWeapon() {
    const w = WEAPONS[this.activeWeapon];
    if (!this.balanceSettings.infiniteAmmo) {
      this.ammoInMag[this.activeWeapon] -= 1;
    }
    this.fireCooldown = 1 / w.fireRate;
    this.heroRecoil = Math.min(1, this.heroRecoil + (this.isAds ? 0.42 : 0.82));
    const adsStability = this.isAds ? (w.hasScope ? 0.34 : 0.46) : 1.0;
    const kick = w.recoilKick * 0.3 * adsStability * this.motionSettings.recoilMult;
    this.heroPitch = THREE.MathUtils.clamp(this.heroPitch - kick, -1.12, 1.05);
    this.recoilRecoverPitch = Math.min(0.14, this.recoilRecoverPitch + kick * 0.95);
    // Ultra-stable camera during ADS weapon-sight aiming (minimal shake!)
    this.camShake = Math.max(
      this.camShake,
      w.recoilKick * (this.isAds ? 0.32 : 1.35) * this.motionSettings.recoilMult
    );
    this.audio.playGunshot(this.activeWeapon, 1);

    // Aim ray dead-center from camera crosshair
    this.camera.getWorldDirection(_v3);
    _right.crossVectors(_v3, THREE.Object3D.DEFAULT_UP).normalize();

    // Muzzle world origin: clean lower-right view offset in FPP, physical weapon muzzle in TPP
    if (this.motionSettings.cameraMode === 'fpp') {
      _v2.copy(this.camera.position).addScaledVector(_v3, 0.72).addScaledVector(_right, 0.16);
      _v2.y -= 0.12;
    } else {
      this.heroRig.muzzlePoint.getWorldPosition(_v2);
    }
    const spread = this.isAds ? w.spreadAds : w.spreadHip;

    // Eject brass shell
    this.heroShootAnimTimer = 0.24;
    this.vfx.spawnShell(_v2, _right);
    this.vfx.spawnMuzzle(_v2, _v3, this.activeWeapon === 'shotgun' ? 1.5 : 1.0);
    this.coopClient?.sendShot(_v3.x, _v3.y, _v3.z, this.activeWeapon);

    for (let p = 0; p < w.pellets; p++) {
      _v4.copy(_v3);
      _v4.x += (Math.random() - 0.5) * spread * 2;
      _v4.y += (Math.random() - 0.5) * spread * 2;
      _v4.z += (Math.random() - 0.5) * spread * 2;
      _v4.normalize();

      this.castPlayerShot(
        this.camera.position,
        _v4,
        _v2,
        w.range,
        w.damage * this.balanceSettings.damageMult,
        w.headshotMult
      );
    }

    // Alert nearby enemies & startle wildlife/civilians based on weapon noise radius
    this.broadcastNoise(this.heroPos, w.noiseRadius);
  }

  private castPlayerShot(
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    muzzleOrigin: THREE.Vector3,
    maxDist: number,
    baseDmg: number,
    hsMult: number
  ) {
    _ray.set(rayOrigin, rayDir);
    let bestDist = maxDist;
    let bestEnemy: EnemyEntity | null = null;
    let isHeadshot = false;
    let hitPoint = _v1.copy(rayOrigin).addScaledVector(rayDir, maxDist);

    // Check world + extension walls / cover first
    const modColHero = this.modRuntime.getAllColliders();
    const heroColLists: ColliderBox[][] = [this.world.colliders];
    if (modColHero.length > 0) heroColLists.push(modColHero);
    if (this.sceneObjectColliders.length > 0) heroColLists.push(this.sceneObjectColliders);
    for (const list of heroColLists) {
      for (const c of list) {
        if (!c.isWall && !c.isCover) continue;
        _box.min.set(c.minX, c.minY, c.minZ);
        _box.max.set(c.maxX, c.maxY, c.maxZ);
        if (_ray.intersectBox(_box, _hitPt)) {
          const d = rayOrigin.distanceTo(_hitPt);
          if (d < bestDist && d > 0.35) {
            bestDist = d;
            hitPoint.copy(_hitPt);
          }
        }
      }
    }

    // Check enemies (body box + generous head box)
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const bw = e.role === 'heavy' ? 0.56 : 0.48;
      // Head check
      _box.min.set(e.pos.x - 0.28, e.pos.y + 1.4, e.pos.z - 0.28);
      _box.max.set(e.pos.x + 0.28, e.pos.y + 1.98, e.pos.z + 0.28);
      if (_ray.intersectBox(_box, _hitPt)) {
        const d = rayOrigin.distanceTo(_hitPt);
        if (d < bestDist) {
          bestDist = d;
          bestEnemy = e;
          isHeadshot = true;
          hitPoint.copy(_hitPt);
          continue;
        }
      }
      // Body check
      _box.min.set(e.pos.x - bw, e.pos.y + 0.05, e.pos.z - bw);
      _box.max.set(e.pos.x + bw, e.pos.y + 1.5, e.pos.z + bw);
      if (_ray.intersectBox(_box, _hitPt)) {
        const d = rayOrigin.distanceTo(_hitPt);
        if (d < bestDist) {
          bestDist = d;
          bestEnemy = e;
          isHeadshot = false;
          hitPoint.copy(_hitPt);
        }
      }
    }

    let hitBarrel: (typeof this.levelBarrels)[number] | null = null;
    for (const br of this.levelBarrels) {
      if (br.exploded) continue;
      _box.min.set(br.pos.x - 0.44, br.pos.y - 0.5, br.pos.z - 0.44);
      _box.max.set(br.pos.x + 0.44, br.pos.y + 0.62, br.pos.z + 0.44);
      if (_ray.intersectBox(_box, _hitPt)) {
        const d = rayOrigin.distanceTo(_hitPt);
        if (d < bestDist) {
          bestDist = d;
          bestEnemy = null;
          hitBarrel = br;
          hitPoint.copy(_hitPt);
        }
      }
    }

    this.vfx.spawnTracer(muzzleOrigin, hitPoint, 0xffdf85);

    if (hitBarrel) {
      this.detonateBarrel(hitBarrel);
    } else if (bestEnemy) {
      const dmg = baseDmg * (isHeadshot ? hsMult : 1);
      this.damageEnemy(bestEnemy, dmg, isHeadshot);
      this.vfx.spawnBurst(hitPoint, isHeadshot ? 10 : 6, 0xb82722, 4.2, 0.75, 11, 0.35);
    } else if (bestDist < maxDist - 0.1) {
      this.vfx.spawnBurst(hitPoint, 6, 0xd8d2be, 3.8, 0.55, 10, 0.32);
    }
  }

  private damageEnemy(e: EnemyEntity, dmg: number, isHeadshot: boolean) {
    if (e.state === 'dead') return;
    e.hp -= dmg;
    e.hitFlash = 0.16;
    this.hitMarker = 1.0;
    this.hitMarkerKill = e.hp <= 0;

    if (e.hp <= 0) {
      e.hp = 0;
      e.state = 'dead';
      e.markerMesh.visible = false;
      e.hpBarBg.visible = false;
      this.kills += 1;
      if (isHeadshot) this.headshots += 1;
      this.coopClient?.sendEnemyKilled();
      const pts = (e.role === 'supplier' ? 500 : e.role === 'heavy' ? 250 : 150) + (isHeadshot ? 75 : 0);
      this.score += pts;
      this.audio.playHitConfirm(true);
      if (this.activeWeapon === 'shotgun' || this.activeWeapon === 'sniper' || e.role === 'supplier') {
        this.hitstopTimer = 0.042;
      }
      // Drop loot!
      const dropRoll = Math.random();
      if (dropRoll < 0.45) {
        this.spawnLoot(e.pos.clone(), this.health < 65 ? 'medkit' : 'ammo');
      } else if (e.role === 'supplier') {
        this.spawnLoot(e.pos.clone(), 'intel');
      }
      this.checkVictory();
    } else {
      this.audio.playHitConfirm(false);
      this.alertEnemy(e, this.heroPos);
      // Opening fire early during shadow triggers syndicate ambush!
      if (e.role === 'supplier' && this.phase !== 'ambush') {
        this.triggerAmbush('Supplier compromised — Eliminate all syndicate members!');
      }
    }
  }

  private broadcastNoise(origin: THREE.Vector3, radius: number) {
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      if (e.pos.distanceTo(origin) <= radius) {
        this.alertEnemy(e, origin);
      }
    }
    // Civilians flee gunfire
    for (const c of this.civilians) {
      if (c.pos.distanceTo(origin) <= radius + 12) {
        c.panicking = true;
        c.panicTimer = 9;
        c.fleeDir.subVectors(c.pos, origin).setY(0).normalize();
      }
    }
    // Deer bolt into the dark forest
    for (const a of this.animals) {
      if (a.rig.kind !== 'crow' && a.pos.distanceTo(origin) <= radius + 14) {
        a.fleeTimer = 6.5;
        a.target
          .copy(a.pos)
          .addScaledVector(_v1.subVectors(a.pos, origin).setY(0).normalize(), 24);
      }
    }
  }

  private alertEnemy(e: EnemyEntity, targetPos: THREE.Vector3) {
    if (e.state === 'dead') return;
    if (e.state !== 'combat') {
      e.state = 'combat';
      e.markerMesh.visible = true;
      e.markerMat.color.setHex(0xe84434);
      e.aimWindup = 0.45;
      this.audio.playAlert();
      // Rally nearby squadmates
      for (const mate of this.enemies) {
        if (mate !== e && mate.state !== 'dead' && mate.pos.distanceTo(e.pos) < 22) {
          mate.state = 'combat';
          mate.markerMesh.visible = true;
          mate.markerMat.color.setHex(0xe84434);
          mate.lastKnownPlayerPos.copy(targetPos);
        }
      }
    }
    e.lastKnownPlayerPos.copy(targetPos);
  }

  private updateMissionLogic(dt: number) {
    const supDist = this.supplier.pos.distanceTo(this.heroPos);

    if (this.phase === 'investigate') {
      if (this.supplier.state === 'dead') {
        this.triggerAmbush('Supplier neutralized — Clear remaining syndicate dealers!');
        return;
      }
      if (supDist < 42) {
        this.supplierSpotted = true;
        this.phase = 'shadow';
        this.showBanner('Supplier spotted — Follow discreetly to the Dealer Depot', 4.2);
        this.audio.playPickup();
      }
    } else if (this.phase === 'shadow') {
      if (this.supplier.state === 'dead') {
        this.triggerAmbush('Supplier down — Eliminate the dealer crew!');
        return;
      }
      // Suspicion rises if hero gets too close (slower when crouching!)
      const detectRange = this.isCrouching ? 9.5 : 15.5;
      if (supDist < detectRange) {
        this.suspicion = Math.min(1, this.suspicion + dt * (this.isCrouching ? 0.35 : 0.7));
      } else {
        this.suspicion = Math.max(0, this.suspicion - dt * 0.25);
      }

      if (this.suspicion >= 1 || this.supplier.state === 'combat') {
        this.stealthBonus = false;
        this.triggerAmbush('Blown cover — Syndicate opened fire!');
      } else if (this.supplier.supplierPathIdx >= this.world.supplierPath.length) {
        // Reached Syndicate Depot dealer exchange!
        this.score += 350;
        this.triggerAmbush('Exchange active at Syndicate Depot — Open fire!');
      }
    }
  }

  private triggerAmbush(message: string) {
    if (this.phase === 'ambush') return;
    this.phase = 'ambush';
    this.showBanner(message, 4.4);
    this.audio.playAlert();
    // Put dealer crew on high alert at the exchange
    for (const e of this.enemies) {
      if (e.state !== 'dead' && (e.zone === 'warehouse' || e.role === 'supplier')) {
        e.markerMesh.visible = true;
        if (e.pos.distanceTo(this.heroPos) < 55) {
          this.alertEnemy(e, this.heroPos);
        }
      }
    }
  }

  private collectProtectedBox(bx: ProtectedBoxEntity, fromRemote = false, remoteName?: string) {
    if (bx.collected) return;
    const boxIdx = this.boxes.indexOf(bx);
    bx.collected = true;
    bx.mesh.visible = false;
    this.heroInteractAnimTimer = fromRemote ? this.heroInteractAnimTimer : 0.85;
    this.intelCollected += 1;
    this.score += fromRemote ? 150 : 250;
    this.coins += fromRemote ? 25 : 40;
    if (!fromRemote) {
      this.medkits += 1;
      this.grenadesCount += 1;
      WEAPON_ORDER.forEach((wid) => {
        this.ammoReserve[wid] = Math.min(
          WEAPONS[wid].maxReserve,
          this.ammoReserve[wid] + WEAPONS[wid].magSize
        );
      });
      if (boxIdx >= 0) {
        this.coopClient?.sendBoxCollected(boxIdx);
      }
    }
    this.audio.playPickup();
    this.vfx.spawnBurst(_v1.set(bx.pos.x, bx.pos.y + 0.5, bx.pos.z), 16, 0xffd066, 4.2, 0.7, 7, 0.55);
    const got = this.boxes.filter((b) => b.collected).length;
    this.showBanner(
      fromRemote
        ? `${remoteName || 'Teammate'} secured Box ${got}/${this.boxes.length}! (+25 Coins shared)`
        : `Box ${got}/${this.boxes.length} secured! (+40 Coins, +1 Medkit, +1 Grenade)`,
      2.8
    );
    this.checkVictory();
    this.pushHud();
  }

  private checkVictory() {
    const alive = this.enemies.filter((e) => e.state !== 'dead').length;
    const boxesLeft = this.boxes.filter((b) => !b.collected).length;
    if (alive === 0 && boxesLeft === 0 && this.mode === 'playing') {
      this.phase = 'cleared';
      this.mode = 'victory';
      const baseReward = 150 + this.level * 75;
      const stealthCoins = this.stealthBonus ? 100 : 0;
      const hsCoins = this.headshots * 10;
      this.levelRewardCoins = baseReward + stealthCoins + hsCoins;
      this.coins += this.levelRewardCoins;
      if (this.stealthBonus) this.score += 400;
      const bestScore = Math.max(this.records.bestScore, this.score);
      const bestKills = Math.max(this.records.bestKills, this.kills);
      const bestTime =
        this.records.bestTime === null
          ? Math.round(this.elapsedTime)
          : Math.min(this.records.bestTime, Math.round(this.elapsedTime));
      this.records = {
        bestScore,
        bestKills,
        bestTime,
        coins: this.coins,
        highestLevel: Math.max(this.records.highestLevel, this.level + 1),
      };
      saveRecords(this.records);
      this.clearHeldInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.audio.playPickup();
      this.pushHud();
    } else if (alive === 0 && boxesLeft > 0 && this.mode === 'playing') {
      this.showBanner(`All enemies down! Collect ${boxesLeft} remaining box(es) to clear Level ${this.level}`, 3.5);
    }
  }

  private updateEnemies(dt: number) {
    for (const e of this.enemies) {
      if (e.state === 'dead') {
        e.deadProgress = Math.min(1, e.deadProgress + dt * 2.8);
        animateHumanRig(e.rig, {
          phase: 0,
          speedNorm: 0,
          isGrounded: true,
          isCrouching: false,
          isAiming: false,
          recoil: 0,
          meleeSwing: 0,
          deadProgress: e.deadProgress,
          hasWeapon: true,
          dt,
        });
        continue;
      }

      // Hit flash feedback
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        const on = e.hitFlash > 0;
        for (const m of e.rig.hitMaterials) {
          m.emissive.setHex(on ? 0x6b1a14 : 0x000000);
        }
      }

      // Animate overhead marker & HP bar facing camera
      if (e.markerMesh.visible) {
        e.markerMesh.rotation.y += dt * 2.4;
      }
      if (e.hp < e.maxHp || e.state === 'combat') {
        e.hpBarBg.visible = true;
        e.hpBarBg.lookAt(this.camera.position);
        const pct = Math.max(0.02, e.hp / e.maxHp);
        e.hpBarFill.scale.x = pct;
        e.hpBarFill.position.x = -(1 - pct) * 0.34;
      }

      const distToHero = e.pos.distanceTo(this.heroPos);
      let moveSpeed = 0;

      // Detection logic for non-engaged guards
      if (e.state === 'patrol' && this.phase !== 'investigate') {
        const visionRange = this.isCrouching ? 16 : 26;
        if (distToHero < visionRange && (e.role !== 'supplier' || this.phase === 'ambush')) {
          this.alertEnemy(e, this.heroPos);
        }
      }

      if (e.state === 'patrol') {
        if (e.role === 'supplier' && this.phase === 'shadow') {
          // Walk steadily along the Forest -> Creek Bridge -> Syndicate Depot route!
          const wp = this.world.supplierPath[e.supplierPathIdx];
          if (wp) {
            const dx = wp.x - e.pos.x;
            const dz = wp.z - e.pos.z;
            const d = Math.hypot(dx, dz);
            if (d < 1.6) {
              e.supplierPathIdx++;
            } else {
              const spd = 2.65;
              e.pos.x += (dx / d) * spd * dt;
              e.pos.z += (dz / d) * spd * dt;
              e.yaw = Math.atan2(dx, dz);
              moveSpeed = spd;
            }
          }
        } else if (e.patrol.length > 0) {
          const wp = e.patrol[e.patrolIdx];
          const dx = wp.x - e.pos.x;
          const dz = wp.z - e.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 1.4) {
            e.patrolIdx = (e.patrolIdx + 1) % e.patrol.length;
          } else {
            const spd = 1.9;
            e.pos.x += (dx / d) * spd * dt;
            e.pos.z += (dz / d) * spd * dt;
            e.yaw = Math.atan2(dx, dz);
            moveSpeed = spd;
          }
        }
      } else if (e.state === 'combat') {
        const dx = this.heroPos.x - e.pos.x;
        const dz = this.heroPos.z - e.pos.z;
        const d = Math.max(0.01, Math.hypot(dx, dz));
        e.yaw = Math.atan2(dx, dz);

        e.strafeTimer -= dt;
        if (e.strafeTimer <= 0) {
          e.strafeTimer = 1.4 + Math.random() * 1.8;
          e.strafeDir = -e.strafeDir;
        }

        // Advance if far, strafe tactically at combat range
        const desiredRange = e.weaponId === 'shotgun' ? 11 : 19;
        let mx = 0;
        let mz = 0;
        if (d > desiredRange + 4) {
          mx += (dx / d) * 3.6;
          mz += (dz / d) * 3.6;
        } else if (d < desiredRange - 5) {
          mx -= (dx / d) * 2.2;
          mz -= (dz / d) * 2.2;
        }
        mx += (-dz / d) * 1.8 * e.strafeDir;
        mz += (dx / d) * 1.8 * e.strafeDir;
        moveSpeed = Math.hypot(mx, mz);
        this.resolveCircleColliders(e.pos.x + mx * dt, e.pos.z + mz * dt, 0.44, e.pos);

        // Windup telegraph + fire burst
        if (d < 52) {
          e.aimWindup = Math.max(0, e.aimWindup - dt);
          e.fireCooldown -= dt;
          if (e.aimWindup <= 0 && e.fireCooldown <= 0) {
            e.fireCooldown = e.role === 'heavy' ? 1.55 : e.role === 'dealer' ? 1.2 : 0.95 + Math.random() * 0.45;
            this.enemyFire(e);
          }
        }
      }

      e.pos.y = this.getWalkableHeightAt(e.pos.x, e.pos.z, e.pos.y);
      e.rig.root.position.copy(e.pos);
      e.rig.root.rotation.y = e.yaw;
      e.animPhase += dt * (moveSpeed > 0.2 ? 2.5 + moveSpeed * 1.9 : 1.4);

      animateHumanRig(e.rig, {
        phase: e.animPhase,
        speedNorm: THREE.MathUtils.clamp(moveSpeed / 7.5, 0, 1),
        isGrounded: true,
        isCrouching: false,
        isAiming: e.state === 'combat',
        recoil: e.fireCooldown > 0.8 ? 0.4 : 0,
        meleeSwing: 0,
        deadProgress: 0,
        hasWeapon: e.role !== 'supplier' || e.state === 'combat',
        dt,
      });
    }
  }

  private enemyFire(e: EnemyEntity) {
    e.rig.muzzlePoint.getWorldPosition(_v2);
    // Crouching lowers player target profile so crates, barrels & cars genuinely block enemy shots!
    const targetH = this.isCrouching ? 0.72 : 1.18;
    _v1.set(this.heroPos.x, this.heroPos.y + targetH, this.heroPos.z);
    const dist = _v2.distanceTo(_v1);
    const dir = _v3.subVectors(_v1, _v2).normalize();
    dir.x += (Math.random() - 0.5) * 0.085;
    dir.y += (Math.random() - 0.5) * 0.055;
    dir.z += (Math.random() - 0.5) * 0.085;
    dir.normalize();

    this.vfx.spawnMuzzle(_v2, dir, 0.8);
    this.audio.playGunshot(e.weaponId, Math.max(0.18, 1 - dist / 75));

    // Cover & wall raycast (lowers min threshold to 0.35m so hugging crates/cars blocks incoming bullets!)
    _ray.set(_v2, dir);
    let hitWallDist = dist;
    const modColEnemy = this.modRuntime.getAllColliders();
    const enemyColLists: ColliderBox[][] = [this.world.colliders];
    if (modColEnemy.length > 0) enemyColLists.push(modColEnemy);
    if (this.sceneObjectColliders.length > 0) enemyColLists.push(this.sceneObjectColliders);
    for (const list of enemyColLists) {
      for (const c of list) {
        if (!c.isWall && !c.isCover) continue;
        _box.min.set(c.minX, c.minY, c.minZ);
        _box.max.set(c.maxX, c.maxY, c.maxZ);
        if (_ray.intersectBox(_box, _hitPt)) {
          const wd = _v2.distanceTo(_hitPt);
          if (wd < hitWallDist && wd > 0.35) {
            hitWallDist = wd;
          }
        }
      }
    }

    const endPt = _v4.copy(_v2).addScaledVector(dir, hitWallDist);
    this.vfx.spawnTracer(_v2, endPt, 0xff7b4d);

    // Did it hit the hero?
    if (hitWallDist >= dist - 0.35 && endPt.distanceTo(_v1) < 1.15) {
      const rawDmg = (e.role === 'heavy' ? 14 : e.role === 'supplier' ? 12 : 8) * this.balanceSettings.enemyDamageMult;
      this.damageHero(rawDmg);
    } else if (hitWallDist < dist - 0.35) {
      this.vfx.spawnBurst(endPt, 4, 0xcac3b0, 3.0, 0.45, 9, 0.25);
    }
  }

  private damageHero(amount: number) {
    if (this.mode !== 'playing') return;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, amount * 0.55);
      this.armor -= absorbed;
      amount -= absorbed;
    }
    this.health = Math.max(0, this.health - amount);
    this.damageFlash = 0.9;
    this.camShake = Math.max(this.camShake, 0.38);
    this.audio.playPlayerHurt();

    if (this.health <= 0) {
      this.mode = 'gameover';
      const bestScore = Math.max(this.records.bestScore, this.score);
      const bestKills = Math.max(this.records.bestKills, this.kills);
      this.records = {
        bestScore,
        bestKills,
        bestTime: this.records.bestTime,
        coins: this.coins,
        highestLevel: Math.max(this.records.highestLevel, this.level),
      };
      saveRecords(this.records);
      this.clearHeldInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.pushHud();
    }
  }

  private updateCivilians(dt: number) {
    for (const c of this.civilians) {
      let spd = 1.65;
      if (c.panicking) {
        c.panicTimer -= dt;
        spd = 4.6;
        c.pos.addScaledVector(c.fleeDir, spd * dt);
        c.yaw = Math.atan2(c.fleeDir.x, c.fleeDir.z);
        if (c.panicTimer <= 0 || Math.hypot(c.pos.x, c.pos.z) > 105) {
          c.panicking = false;
        }
      } else {
        const wp = c.loop[c.idx];
        const dx = wp.x - c.pos.x;
        const dz = wp.z - c.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.2) {
          c.idx = (c.idx + 1) % c.loop.length;
        } else {
          c.pos.x += (dx / d) * spd * dt;
          c.pos.z += (dz / d) * spd * dt;
          c.yaw = Math.atan2(dx, dz);
        }
      }
      c.pos.y = this.world.groundHeightAt(c.pos.x, c.pos.z);
      c.rig.root.position.copy(c.pos);
      c.rig.root.rotation.y = c.yaw;
      c.animPhase += dt * (spd * 2.2);
      animateHumanRig(c.rig, {
        phase: c.animPhase,
        speedNorm: spd / 6,
        isGrounded: true,
        isCrouching: false,
        isAiming: false,
        recoil: 0,
        meleeSwing: 0,
        deadProgress: 0,
        hasWeapon: false,
        dt,
      });
    }
  }

  private updateAnimals(dt: number) {
    for (const a of this.animals) {
      if (a.rig.kind === 'crow') {
        a.orbitAngle += dt * 0.48;
        a.pos.x = a.home.x + Math.cos(a.orbitAngle) * 16;
        a.pos.z = a.home.z + Math.sin(a.orbitAngle) * 16;
        a.pos.y = a.home.y + Math.sin(this.clockTime * 1.4 + a.animPhase) * 1.8;
        a.rig.root.position.copy(a.pos);
        a.rig.root.rotation.y = -a.orbitAngle;
        if (a.rig.wings) {
          const flap = Math.sin(this.clockTime * 9.5 + a.animPhase) * 0.58;
          a.rig.wings[0].rotation.z = flap;
          a.rig.wings[1].rotation.z = -flap;
        }
        continue;
      }

      if (a.fleeTimer > 0) a.fleeTimer -= dt;
      const dx = a.target.x - a.pos.x;
      const dz = a.target.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      const spd = a.fleeTimer > 0 ? a.speed * 2.9 : a.speed;
      if (d < 1.8) {
        a.target.set(
          a.home.x + (Math.random() - 0.5) * 28,
          0,
          a.home.z + (Math.random() - 0.5) * 28
        );
        a.target.x = THREE.MathUtils.clamp(a.target.x, -112, -16);
      } else {
        a.pos.x += (dx / d) * spd * dt;
        a.pos.z += (dz / d) * spd * dt;
        a.yaw = Math.atan2(dx, dz);
      }
      a.pos.y = this.world.groundHeightAt(a.pos.x, a.pos.z);
      a.rig.root.position.copy(a.pos);
      a.rig.root.rotation.y = a.yaw;
      a.animPhase += dt * spd * 3.1;
      a.rig.legs.forEach((lg, idx) => {
        lg.rotation.x = Math.sin(a.animPhase + (idx % 2 === 0 ? 0 : Math.PI)) * 0.48;
      });
      a.rig.head.rotation.x = Math.sin(this.clockTime * 1.2 + a.animPhase * 0.1) * 0.08;
    }
  }

  private updateLoots(dt: number) {
    for (const l of this.loots) {
      if (l.collected) continue;
      l.phase += dt * 2.2;
      l.mesh.rotation.y += dt * 1.4;
      l.mesh.position.y = l.pos.y + Math.sin(l.phase) * 0.12;
      if (l.pos.distanceTo(this.heroPos) < 2.2) {
        l.collected = true;
        l.mesh.visible = false;
        this.audio.playPickup();
        if (l.kind === 'medkit') {
          this.medkits += 1;
          if (this.health < this.maxHealth * 0.65) {
            this.health = Math.min(this.maxHealth, this.health + 30);
          }
          this.showBanner('Medkit added (+1 Medkit)', 2.0);
        } else if (l.kind === 'grenade') {
          this.grenadesCount += 2;
          this.showBanner('Frag Grenades picked up (+2)', 2.0);
        } else if (l.kind === 'ammo') {
          WEAPON_ORDER.forEach((wid) => {
            this.ammoReserve[wid] = Math.min(WEAPONS[wid].maxReserve, this.ammoReserve[wid] + Math.round(WEAPONS[wid].magSize * 1.5));
          });
          this.showBanner('Ammunition resupplied', 2.0);
        } else {
          this.intelCollected += 1;
          this.score += 300;
          this.coins += 25;
          this.showBanner('Syndicate Intel secured (+300, +25 Coins)', 2.4);
        }
        this.vfx.spawnBurst(l.pos, 10, 0xffe296, 3.2, 0.55, 6, 0.4);
      }
    }
  }

  private updateProtectedBoxes(dt: number) {
    for (let i = 0; i < this.boxes.length; i++) {
      const bx = this.boxes[i];
      if (bx.collected) continue;
      bx.phase += dt * 3.0;
      bx.halo.scale.setScalar(1 + Math.sin(bx.phase) * 0.14);
      if (bx.pos.distanceToSquared(this.heroPos) < 5.8) {
        this.collectProtectedBox(bx);
      }
    }
  }

  private updateGrenades(dt: number) {
    for (let i = this.grenadesLive.length - 1; i >= 0; i--) {
      const gr = this.grenadesLive[i];
      gr.fuse -= dt;
      gr.tipMat.color.setHex(Math.sin(gr.fuse * 26) > 0 ? 0xff2b20 : 0xffcc66);
      gr.vel.y -= 18.5 * dt;
      gr.pos.addScaledVector(gr.vel, dt);
      gr.mesh.rotation.x += dt * 9;
      gr.mesh.rotation.z += dt * 6;

      // Ground bounce
      const gy = this.world.groundHeightAt(gr.pos.x, gr.pos.z) + 0.12;
      if (gr.pos.y < gy) {
        gr.pos.y = gy;
        gr.vel.y = Math.abs(gr.vel.y) * 0.36;
        gr.vel.x *= 0.62;
        gr.vel.z *= 0.62;
      }

      // Simple wall/cover bounce
      _colOut.x = gr.pos.x;
      _colOut.z = gr.pos.z;
      this.resolveCircleColliders(gr.pos.x, gr.pos.z, 0.16, _v1);
      if (Math.abs(_v1.x - gr.pos.x) > 0.01) {
        gr.pos.x = _v1.x;
        gr.vel.x *= -0.45;
      }
      if (Math.abs(_v1.z - gr.pos.z) > 0.01) {
        gr.pos.z = _v1.z;
        gr.vel.z *= -0.45;
      }

      gr.mesh.position.copy(gr.pos);

      if (gr.fuse <= 0) {
        this.detonateGrenade(gr);
        this.scene.remove(gr.mesh);
        this.grenadesLive.splice(i, 1);
      }
    }
  }

  private updateLevelBeacons(dt: number) {
    if (this.levelBeacons.length === 0) return;
    for (const bc of this.levelBeacons) {
      bc.phase += dt * 3.8;
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(bc.phase));
      if (bc.light) bc.light.intensity = 1.4 + pulse * 2.4;
      bc.mat.color.setScalar(0.5 + pulse * 0.5);
    }
  }

  private detonateBarrel(br: (typeof this.levelBarrels)[number]) {
    if (br.exploded) return;
    br.exploded = true;
    br.mesh.visible = false;
    br.collider.maxY = -100;
    this.triggerBlastAt(br.pos, 11.5, 185);
    // Chain react nearby fuel barrels!
    for (const other of this.levelBarrels) {
      if (other.exploded) continue;
      if (other.pos.distanceTo(br.pos) < 8.5) {
        this.detonateBarrel(other);
      }
    }
  }

  private triggerBlastAt(pos: THREE.Vector3, blastR: number, maxDmg: number) {
    this.audio.playExplosion();
    this.vfx.spawnBurst(pos, 26, 0xff7b29, 8.8, 0.78, 12, 0.62);
    this.vfx.spawnBurst(pos, 16, 0xffe285, 6.2, 0.55, 8, 0.45);
    this.camShake = Math.max(this.camShake, 0.58);
    this.broadcastNoise(pos, 95);

    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = e.pos.distanceTo(pos);
      if (d <= blastR) {
        const dmg = maxDmg * (1 - d / (blastR * 1.15));
        this.damageEnemy(e, Math.max(30, dmg), d < 3.2);
      }
    }
    const heroD = this.heroPos.distanceTo(pos);
    if (heroD < 4.5) {
      this.damageHero(22 * (1 - heroD / 5.0));
    }
  }

  private detonateGrenade(gr: GrenadeEntity) {
    this.triggerBlastAt(gr.pos, 10.5, 165);
    for (const br of this.levelBarrels) {
      if (!br.exploded && br.pos.distanceTo(gr.pos) < 8.5) {
        this.detonateBarrel(br);
      }
    }
  }

  private updateCamera(dt: number) {
    if (this.activeVehicle) {
      const car = this.activeVehicle;
      const targetFov = THREE.MathUtils.clamp(62 + Math.abs(car.speed) * 0.45, 62, 76);
      const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      if (Math.abs(nextFov - this.camera.fov) > 0.02) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      const viewYaw = car.yaw + this.vehCamYawOffset;
      const dist = this.world.isUndergroundAt(car.pos.x, car.pos.z, car.pos.y) ? 6.6 : 7.8;
      const hOff = this.world.isUndergroundAt(car.pos.x, car.pos.z, car.pos.y) ? 2.55 : 3.25;
      _camGoal.set(
        car.pos.x - Math.sin(viewYaw) * dist,
        car.pos.y + hOff + Math.sin(this.heroPitch) * 2.2,
        car.pos.z - Math.cos(viewYaw) * dist
      );
      if (this.world.isUndergroundAt(car.pos.x, car.pos.z, car.pos.y)) {
        _camGoal.y = Math.min(_camGoal.y, BUNKER_BOUNDS.ceilingY - 0.55);
      }
      this.camPos.lerp(_camGoal, 1 - Math.exp(-11 * dt));
      if (this.camShake > 0.005) {
        this.camPos.y += (Math.random() - 0.5) * this.camShake * 0.09;
      }
      _lookGoal.set(
        car.pos.x + Math.sin(car.yaw) * 4.5,
        car.pos.y + 1.25,
        car.pos.z + Math.cos(car.yaw) * 4.5
      );
      this.camLook.lerp(_lookGoal, 1 - Math.exp(-14 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    const w = WEAPONS[this.activeWeapon];
    const isFpp = this.motionSettings.cameraMode === 'fpp';
    const targetFov = this.isAds ? w.adsFov : isFpp ? 68 : 60;
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 13, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    const sinY = Math.sin(this.heroYaw);
    const cosY = Math.cos(this.heroYaw);
    const cosP = Math.cos(this.heroPitch);
    const sinP = Math.sin(this.heroPitch);

    if (isFpp) {
      // True First-Person Perspective: exact eye position, zero parallax, rock-solid front aim!
      const eyeH = this.isCrouching ? 1.18 : 1.62;
      _camGoal.set(
        this.heroPos.x - sinY * 0.14,
        this.heroPos.y + eyeH,
        this.heroPos.z - cosY * 0.14
      );
      this.camPos.copy(_camGoal);
      if (this.camShake > 0.005) {
        const shakeScale = this.isAds ? 0.012 : 0.045;
        this.camPos.y += (Math.random() - 0.5) * this.camShake * shakeScale;
      }
      _lookGoal.set(
        this.camPos.x - sinY * cosP * 24,
        this.camPos.y - sinP * 24,
        this.camPos.z - cosY * cosP * 24
      );
      this.camLook.copy(_lookGoal);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    // Crisp Over-the-Shoulder TPP mode aligned strictly down the reticle ray
    const dist = this.isAds && !w.hasScope ? 1.75 : w.hasScope && this.isAds ? 0.15 : 3.9;
    const shoulderOffset = this.isAds && w.hasScope ? 0.0 : this.isAds ? 0.54 : 0.58;
    const heightOffset = this.isCrouching ? 1.38 : 1.78;

    _right.set(cosY, 0, -sinY);
    _camGoal
      .copy(this.heroPos)
      .addScaledVector(_right, shoulderOffset)
      .add(
        _v1.set(
          sinY * cosP * dist,
          heightOffset + sinP * dist,
          cosY * cosP * dist
        )
      );

    // Clamp camera above ground (or under ceiling when in Underground Bunker!)
    if (this.world.isUndergroundAt(this.heroPos.x, this.heroPos.z, this.heroPos.y)) {
      _camGoal.y = Math.min(_camGoal.y, BUNKER_BOUNDS.ceilingY - 0.55);
      _camGoal.y = Math.max(_camGoal.y, BUNKER_BOUNDS.floorY + 0.45);
    } else {
      const camFloor = this.world.groundHeightAt(_camGoal.x, _camGoal.z) + 0.45;
      if (_camGoal.y < camFloor) _camGoal.y = camFloor;
    }

    this.camPos.lerp(_camGoal, 1 - Math.exp(-22 * dt));
    if (this.camShake > 0.005) {
      this.camPos.y += (Math.random() - 0.5) * this.camShake * 0.07;
    }

    // Look strictly parallel to forward ray from shoulder so bullets match crosshair precisely
    _lookGoal.set(
      this.camPos.x - sinY * cosP * 26,
      this.camPos.y - sinP * 26,
      this.camPos.z - cosY * cosP * 26
    );
    this.camLook.copy(_lookGoal);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private pushHud() {
    const aliveEnemies = this.aliveEnemiesBuf;
    aliveEnemies.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const en = this.enemies[i];
      if (en.state !== 'dead') aliveEnemies.push(en);
    }
    const zone = this.world.getZoneLabel(this.heroPos.x, this.heroPos.z, this.heroPos.y);

    // Objective target & bearing (points to remaining protected boxes or enemies!)
    const boxesCollected = this.boxes.filter((b) => b.collected).length;
    const boxesTotal = this.boxes.length;
    let targetPos = this.supplier.pos;
    let objLabel = 'Find Supplier & 3 protected boxes';
    if (this.phase === 'shadow') {
      targetPos = this.supplier.pos;
      objLabel = `Follow Supplier · Boxes ${boxesCollected}/${boxesTotal}`;
    } else if (this.phase === 'ambush') {
      if (aliveEnemies.length > 0) {
        objLabel = `Clear Hostiles (${aliveEnemies.length}) · Boxes ${boxesCollected}/${boxesTotal}`;
        let nearestDistSq = Infinity;
        for (let i = 0; i < aliveEnemies.length; i++) {
          const e = aliveEnemies[i];
          const dSq = e.pos.distanceToSquared(this.heroPos);
          if (dSq < nearestDistSq) {
            nearestDistSq = dSq;
            targetPos = e.pos;
          }
        }
      } else {
        objLabel = `Collect Remaining Boxes (${boxesCollected}/${boxesTotal})`;
        let nearestDistSq = Infinity;
        for (const bx of this.boxes) {
          if (bx.collected) continue;
          const dSq = bx.pos.distanceToSquared(this.heroPos);
          if (dSq < nearestDistSq) {
            nearestDistSq = dSq;
            targetPos = bx.pos;
          }
        }
      }
    }

    const dx = targetPos.x - this.heroPos.x;
    const dz = targetPos.z - this.heroPos.z;
    const objDist = Math.round(Math.hypot(dx, dz));
    const worldAngle = Math.atan2(-dx, -dz);
    let bearing = worldAngle - this.heroYaw;
    while (bearing > Math.PI) bearing -= Math.PI * 2;
    while (bearing < -Math.PI) bearing += Math.PI * 2;

    // Context prompt (vehicle / box / door / takedown) — hidden while driving so front view stays 100% clear!
    let promptText: string | null = null;
    if (!this.activeVehicle) {
      for (const bx of this.boxes) {
        if (!bx.collected && bx.pos.distanceToSquared(this.heroPos) < 9.0) {
          promptText = `[F] Collect ${bx.label}`;
          break;
        }
      }
      if (!promptText) {
        for (const v of this.world.vehicles) {
          if (Math.abs(v.pos.y - this.heroPos.y) < 2.6 && Math.hypot(v.pos.x - this.heroPos.x, v.pos.z - this.heroPos.z) < 5.4) {
            promptText = `[F] Drive ${v.name}`;
            break;
          }
        }
      }
      for (let bi = 0; bi < this.world.buildings.length && !promptText; bi++) {
        const b = this.world.buildings[bi];
        for (let li = 0; li < b.doorLeaves.length; li++) {
          const leaf = b.doorLeaves[li];
          if (leaf.worldPos.distanceToSquared(this.heroPos) < 7.84) {
            promptText = leaf.isOpen ? '[F] Close Door' : '[F] Open Door';
            break;
          }
        }
      }
      if (!promptText) {
        for (let i = 0; i < aliveEnemies.length; i++) {
          const e = aliveEnemies[i];
          if (e.pos.distanceToSquared(this.heroPos) < 7.84) {
            promptText = e.state !== 'combat' ? '[F] Silent Takedown' : '[F] Melee Strike';
            break;
          }
        }
      }
    }

    // Minimap entities (reused array buffer)
    const minimapEntities = this.minimapEntitiesBuf;
    minimapEntities.length = 0;
    for (let i = 0; i < this.world.vehicles.length; i++) {
      const v = this.world.vehicles[i];
      if (v === this.activeVehicle) continue;
      minimapEntities.push({ x: v.pos.x, z: v.pos.z, kind: 'vehicle' });
    }
    for (let i = 0; i < this.boxes.length; i++) {
      const bx = this.boxes[i];
      if (!bx.collected) {
        minimapEntities.push({ x: bx.pos.x, z: bx.pos.z, kind: 'box' });
      }
    }
    for (let i = 0; i < aliveEnemies.length; i++) {
      const e = aliveEnemies[i];
      minimapEntities.push({
        x: e.pos.x,
        z: e.pos.z,
        kind: e.role === 'supplier' ? 'supplier' : 'enemy',
        alert: e.state === 'combat',
      });
    }
    for (let i = 0; i < this.civilians.length; i++) {
      const c = this.civilians[i];
      minimapEntities.push({ x: c.pos.x, z: c.pos.z, kind: 'civilian' });
    }
    for (let i = 0; i < this.loots.length; i++) {
      const l = this.loots[i];
      if (!l.collected) minimapEntities.push({ x: l.pos.x, z: l.pos.z, kind: 'loot' });
    }
    this.remotePlayers.forEach((rp) => {
      minimapEntities.push({ x: rp.pos.x, z: rp.pos.z, kind: 'teammate' });
    });

    const w = WEAPONS[this.activeWeapon];
    const reloadProgress = this.reloading ? 1 - Math.max(0, this.reloadTimer / w.reloadTime) : 0;
    const speedH = Math.hypot(this.heroVel.x, this.heroVel.z);

    this.onHudUpdate({
      mode: this.mode,
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      armor: Math.round(this.armor),
      stamina: Math.round(this.stamina),
      weapon: this.activeWeapon,
      ammoInMag: { ...this.ammoInMag },
      ammoReserve: { ...this.ammoReserve },
      reloading: this.reloading,
      reloadProgress,
      isAds: this.isAds,
      isCrouching: this.isCrouching,
      isSprinting: speedH > 8.2,
      phase: this.phase,
      objectiveLabel: objLabel,
      objectiveDistance: objDist,
      objectiveBearing: bearing,
      enemiesAlive: aliveEnemies.length,
      enemiesTotal: this.enemies.length,
      kills: this.kills,
      headshots: this.headshots,
      score: this.score,
      intelCollected: this.intelCollected,
      suspicion: this.suspicion,
      supplierSpotted: this.supplierSpotted,
      supplierDistance: Math.round(this.supplier.pos.distanceTo(this.heroPos)),
      zoneName: zone.label,
      promptText,
      damageFlash: this.damageFlash,
      hitMarker: this.hitMarker,
      hitMarkerKill: this.hitMarkerKill,
      crosshairSpread: this.isAds ? 4 : 10 + speedH * 1.1 + this.heroRecoil * 14,
      muted: this.audio.isMuted(),
      gender: this.gender,
      dressCode: this.dressCode,
      bestScore: this.records.bestScore,
      bestTime: this.records.bestTime,
      elapsedTime: this.elapsedTime,
      stealthBonus: this.stealthBonus,
      playerX: this.heroPos.x,
      playerZ: this.heroPos.z,
      playerYaw: this.heroYaw,
      minimapEntities,
      bannerText: this.bannerText,
      cameraMode: this.motionSettings.cameraMode,
      timeOfDay: this.worldMood.timeOfDay,
      level: this.level,
      levelName: getLevelConfig(this.level).name,
      coins: this.coins,
      levelRewardCoins: this.levelRewardCoins,
      medkits: this.medkits,
      grenades: this.grenadesCount,
      boxesCollected,
      boxesTotal,
      inVehicle: this.activeVehicle !== null,
      vehicleSpeedKmh: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0,
      vehicleName: this.activeVehicle ? this.activeVehicle.name : null,
      vehicleFlying: this.activeVehicle !== null && this.vehicleFlying,
      vehicleAltitude: this.activeVehicle
        ? Math.max(
            0,
            Math.round(
              this.activeVehicle.pos.y -
                this.getWalkableHeightAt(
                  this.activeVehicle.pos.x,
                  this.activeVehicle.pos.z,
                  this.activeVehicle.pos.y
                )
            )
          )
        : 0,
      isUnderground: zone.underground,
      activeAction: this.currentHeroAction,
      coopStatus: this.coopStatus,
      coopRoom: this.coopConfig.room,
      coopOnlineCount: (this.coopClient?.players.size ?? 0) + (this.coopStatus === 'connected' ? 1 : 0),
      coopEnemiesDefeated: this.coopEnemiesDefeated,
    });
  }

  public applyMotionSettings(m: MotionSettings) {
    this.motionSettings = { ...m };
    if (m.cameraMode === 'tpp') {
      this.heroRig.root.visible = true;
    }
    this.pushHud();
  }

  public toggleCameraMode(): CameraPerspective {
    const next: CameraPerspective = this.motionSettings.cameraMode === 'fpp' ? 'tpp' : 'fpp';
    this.motionSettings = { ...this.motionSettings, cameraMode: next };
    if (next === 'tpp') this.heroRig.root.visible = true;
    this.pushHud();
    return next;
  }

  public applyWorldMood(w: WorldMoodSettings) {
    this.worldMood = { ...w };
    this.applyTimeOfDay(w.timeOfDay);
  }

  public applyTimeOfDay(preset: TimeOfDayPreset) {
    this.worldMood.timeOfDay = preset;
    const spec = TIME_OF_DAY_PRESETS[preset];
    this.scene.background = new THREE.Color(spec.skyColor);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(spec.fogColor);
      this.scene.fog.density = spec.fogDensity;
    }
    this.sunLight.color.set(spec.sunColor);
    this.sunLight.intensity = spec.sunIntensity;
    this.sunLight.position.set(
      this.heroPos.x + spec.sunPos[0],
      spec.sunPos[1],
      this.heroPos.z + spec.sunPos[2]
    );
    this.hemiLight.color.set(spec.hemiSky);
    this.hemiLight.groundColor.set(spec.hemiGround);
    this.hemiLight.intensity = spec.hemiIntensity;
    this.rimLight.color.set(spec.rimColor);
    this.rimLight.intensity = spec.rimIntensity;
    this.renderer.toneMappingExposure = spec.exposure;
    if (this.bloomPass) this.bloomPass.strength = spec.bloomStrength;
    if (this.skyDomeMat) {
      this.skyDomeMat.uniforms.topColor.value.set(spec.skyColor);
      this.skyDomeMat.uniforms.midColor.value.set(spec.fogColor);
      this.skyDomeMat.uniforms.horizonColor.value.set(
        preset === 'day' ? '#c8dceb' : preset === 'twilight' ? '#4a3d3c' : '#101824'
      );
    }
    this.world.setLampFactor(spec.lampFactor);
    this.forceShadowRefresh = true;
    this.pushHud();
  }

  public cycleTimeOfDay(): TimeOfDayPreset {
    const order: TimeOfDayPreset[] = ['day', 'twilight', 'night'];
    const next = order[(order.indexOf(this.worldMood.timeOfDay) + 1) % order.length];
    this.applyTimeOfDay(next);
    return next;
  }

  public setMinimapRectsListener(cb: (rects: ReturnType<UnderworldEngine['getMinimapRects']>) => void) {
    this.onMinimapRectsChanged = cb;
  }

  public applyBalanceSettings(b: BalanceSettings) {
    this.balanceSettings = { ...b };
    this.maxHealth = Math.round(b.playerMaxHealth);
    this.health = Math.min(this.health, this.maxHealth);
    this.pushHud();
  }

  public syncSceneObjects(objects: SceneObjectRecord[]) {
    this.clearSceneObjects();
    const nextColliders: ColliderBox[] = [];
    const nextMinimap: BuiltWorld['minimapRects'] = [];
    for (const obj of objects) {
      const gy = this.world.groundHeightAt(obj.x, obj.z);
      const built = buildSceneObjectMesh(obj, this.textures, gy);
      this.sceneObjectsGroup.add(built.group);
      if (built.colliderBox) nextColliders.push(built.colliderBox);
      if (built.minimapRect) nextMinimap.push(built.minimapRect);
    }
    this.sceneObjectColliders = nextColliders;
    this.sceneObjectMinimapRects = nextMinimap;
    this.onMinimapRectsChanged?.(this.getMinimapRects());
  }

  private clearSceneObjects() {
    while (this.sceneObjectsGroup.children.length > 0) {
      const child = this.sceneObjectsGroup.children.pop()!;
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mt) => mt.dispose());
        }
      });
    }
    this.sceneObjectColliders = [];
    this.sceneObjectMinimapRects = [];
  }

  public getMinimapRects() {
    const ext = this.modRuntime ? this.modRuntime.getAllMinimapRects() : [];
    const out = [...this.world.minimapRects];
    if (ext.length > 0) out.push(...ext);
    if (this.sceneObjectMinimapRects.length > 0) out.push(...this.sceneObjectMinimapRects);
    return out;
  }

  public syncModFiles(mods: ModFileRecord[]): Record<string, ModRuntimeStatus> {
    this.modRuntime.syncMods(mods);
    return this.modRuntime.getStatuses();
  }

  public getModStatuses(): Record<string, ModRuntimeStatus> {
    return this.modRuntime.getStatuses();
  }

  public getPlayRadius(): number {
    return this.modRuntime.getPlayRadius();
  }

  public teleportHero(x: number, z: number) {
    const y = this.getWalkableHeightAt(x, z);
    this.heroPos.set(x, y, z);
    this.heroVel.set(0, 0, 0);
    this.heroRig.root.position.copy(this.heroPos);
    this.camPos.set(x - 3.5, y + 3.2, z + 5.5);
    this.camLook.set(x, y + 1.2, z);
    this.forceShadowRefresh = true;
  }

  public applyGraphicsOverrides(g: GraphicsOverrides) {
    this.graphicsOverrides = { ...g };
    this.renderer.toneMappingExposure = g.exposure;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = g.fogDensity;
      this.scene.fog.color.set(g.fogColor);
    }
    this.scene.background = new THREE.Color(g.fogColor);
    this.sunLight.intensity = g.sunIntensity;
    this.hemiLight.intensity = g.hemiIntensity;
    if (this.bloomPass) {
      this.bloomPass.strength = g.bloomStrength;
    }
    if (this.gradePass) {
      this.gradePass.uniforms.uGrain.value = g.grainStrength;
      this.gradePass.uniforms.uVignette.value = g.vignetteStrength;
    }
  }

  public getGraphicsOverrides(): GraphicsOverrides {
    return { ...this.graphicsOverrides };
  }

  private async restoreSavedHeroModel() {
    const activeId = loadActiveHeroModelId();
    if (!activeId) return;
    const meta = loadCustomModelsMeta().find((m) => m.id === activeId);
    if (!meta) return;
    await this.applyCustomHeroModel(meta);
  }

  private attachCustomHeroVisibility(useCustom: boolean) {
    for (const child of this.heroRig.root.children) {
      if (child === this.customHeroWrapper) continue;
      // Preserve contact shadow decal; hide default anatomical mesh when custom GLB is active
      if (child === this.heroRig.shadowDisc) {
        child.visible = true;
      } else {
        child.visible = !useCustom;
      }
    }
  }

  public clearCustomHeroModel() {
    this.customHeroLoadToken++;
    if (this.customHeroRetarget?.mixer) {
      this.customHeroRetarget.mixer.stopAllAction();
    }
    this.customHeroRetarget = null;
    this.customHeroEmbeddedClips = [];
    if (this.customHeroWrapper) {
      disposeObject3D(this.customHeroWrapper);
      this.customHeroWrapper.parent?.remove(this.customHeroWrapper);
      this.customHeroWrapper = null;
    }
    this.customHeroSettled = null;
    this.customHeroMeta = null;
    this.attachCustomHeroVisibility(false);
  }

  private async loadActiveSharedAnimPackClips(): Promise<THREE.AnimationClip[]> {
    const packId = this.animSettings.activePackId;
    if (!packId) return [];
    const bundle = await loadModelBundle(packId, 'anim_pack.glb');
    if (!bundle) return [];
    const parsed = await parseModelBundle(bundle, {
      targetHeight: 1.8,
      castShadow: false,
      maxAnisotropy: 1,
    });
    if (parsed.root) disposeObject3D(parsed.root);
    return parsed.ok && parsed.animations ? parsed.animations : [];
  }

  public setAnimationSettings(next: AnimationSettings) {
    this.animSettings = { ...next };
    if (this.customHeroWrapper && this.customHeroWrapper.children[0]) {
      void this.rebuildCustomHeroAnimationController(this.customHeroWrapper.children[0]);
    }
  }

  private async rebuildCustomHeroAnimationController(root: THREE.Object3D) {
    if (this.customHeroRetarget?.mixer) {
      this.customHeroRetarget.mixer.stopAllAction();
    }
    const packClips = await this.loadActiveSharedAnimPackClips();
    this.customHeroRetarget = createRetargetedAnimationController(
      root,
      this.customHeroEmbeddedClips,
      packClips,
      this.animSettings
    );
  }

  public async applyCustomHeroModel(meta: CustomModelRecord): Promise<{ ok: boolean; error?: string }> {
    const myToken = ++this.customHeroLoadToken;
    const bundle = await loadModelBundle(meta.id, meta.mainFileName || meta.name);
    if (myToken !== this.customHeroLoadToken) {
      return { ok: false, error: 'Model load superseded.' };
    }
    if (!bundle) {
      this.clearCustomHeroModel();
      return { ok: false, error: 'Model file not found in local asset storage.' };
    }

    const targetH = this.gender === 'woman' ? 1.68 : 1.8;
    const parsed = await parseModelBundle(bundle, {
      targetHeight: targetH,
      renderer: this.renderer,
      castShadow: !this.isSoftwareGl,
      maxAnisotropy: Math.min(4, this.renderer.capabilities.getMaxAnisotropy()),
    });

    if (myToken !== this.customHeroLoadToken) {
      if (parsed.root) disposeObject3D(parsed.root);
      return { ok: false, error: 'Model load superseded.' };
    }

    if (!parsed.ok || !parsed.root || !parsed.settled) {
      this.clearCustomHeroModel();
      return { ok: false, error: parsed.error || 'Failed to parse 3D model.' };
    }

    if (this.customHeroRetarget?.mixer) {
      this.customHeroRetarget.mixer.stopAllAction();
    }
    this.customHeroRetarget = null;
    if (this.customHeroWrapper) {
      disposeObject3D(this.customHeroWrapper);
      this.customHeroWrapper.parent?.remove(this.customHeroWrapper);
      this.customHeroWrapper = null;
    }

    this.customHeroSettled = parsed.settled;
    this.customHeroEmbeddedClips = parsed.animations ?? [];
    const wrapper = new THREE.Group();
    wrapper.name = `custom_hero_${meta.name}`;
    wrapper.add(parsed.root);
    this.customHeroWrapper = wrapper;
    this.customHeroMeta = { ...meta };
    this.updateCustomHeroTransform(meta);

    this.attachCustomHeroVisibility(true);
    this.heroRig.root.add(wrapper);

    await this.rebuildCustomHeroAnimationController(parsed.root);
    return { ok: true };
  }

  public updateCustomHeroTransform(meta: CustomModelRecord) {
    this.customHeroMeta = { ...meta };
    if (!this.customHeroWrapper || !this.customHeroSettled) return;
    const model = this.customHeroWrapper.children[0];
    if (!model) return;
    applySettledGltfTransform(
      model,
      this.customHeroSettled,
      meta.scale,
      meta.yOffset,
      meta.yawOffsetDeg
    );
  }

  private computeHeroActionState(): ActionState {
    if (this.mode === 'gameover' || this.health <= 0) return 'death';
    if (this.activeVehicle) return 'drive';
    if (this.heroHealAnimTimer > 0) return 'heal';
    if (this.heroThrowAnimTimer > 0) return 'throw_grenade';
    if (this.heroInteractAnimTimer > 0) return 'interact';
    if (this.heroMeleeTimer > 0) return 'melee';
    if (this.reloading) return 'reload';
    if (this.heroShootAnimTimer > 0) return 'shoot';
    if (!this.heroGrounded) return 'jump';
    const speedH = Math.hypot(this.heroVel.x, this.heroVel.z);
    if (this.isAds) return 'aim';
    if (this.isCrouching) return speedH > 0.45 ? 'crouch_walk' : 'crouch_idle';
    if (speedH > 8.2) return 'sprint';
    if (speedH > 4.2) return 'run';
    if (speedH > 0.45) return 'walk';
    return 'idle';
  }

  private updateCustomHeroAnimation(dt: number, speedH: number) {
    if (!this.customHeroWrapper) return;
    if (this.customHeroRetarget?.mixer) {
      this.customHeroRetarget.mixer.update(dt * this.animSettings.playbackSpeed);
      const action = this.currentHeroAction;
      const moveScale =
        action === 'walk' || action === 'run' || action === 'sprint' || action === 'crouch_walk'
          ? THREE.MathUtils.clamp(speedH / 6.0, 0.72, 1.55)
          : 1.0;
      setRetargetedAction(this.customHeroRetarget, action, {
        blendSec: this.animSettings.blendDuration,
        timeScale: moveScale,
      });
    } else if (this.customHeroMeta && this.customHeroSettled) {
      const model = this.customHeroWrapper.children[0];
      if (model) {
        const bob =
          speedH > 0.6
            ? Math.abs(Math.sin(this.clockTime * 9)) * 0.06
            : Math.sin(this.clockTime * 2) * 0.012;
        applySettledGltfTransform(
          model,
          this.customHeroSettled,
          this.customHeroMeta.scale,
          this.customHeroMeta.yOffset + bob,
          this.customHeroMeta.yawOffsetDeg
        );
      }
    }
  }

  // ---------- Live Online Co-op Squad Synchronization ----------
  public setCoopListener(
    cb: (info: {
      status: 'connecting' | 'connected' | 'offline';
      room: string;
      playerName: string;
      selfId: string | null;
      onlinePlayers: CoopPlayerInfo[];
      chat: CoopChatMessage[];
      latencyMs: number;
    }) => void
  ) {
    this.onCoopChange = cb;
    this.emitCoopSnapshot();
  }

  private emitCoopSnapshot() {
    if (!this.onCoopChange) return;
    const list: CoopPlayerInfo[] = [];
    this.coopClient?.players.forEach((p) => list.push(p));
    this.onCoopChange({
      status: this.coopStatus,
      room: this.coopConfig.room,
      playerName: this.coopConfig.playerName,
      selfId: this.coopClient?.getSelfId() ?? null,
      onlinePlayers: list,
      chat: [...this.coopChatLog],
      latencyMs: this.coopClient?.latencyMs ?? 0,
    });
  }

  public joinCoopRoom(room: string, playerName: string) {
    const cleanRoom = room.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'sector-04';
    const cleanName = playerName.trim().slice(0, 20) || this.coopConfig.playerName;
    this.coopConfig = { enabled: true, room: cleanRoom, playerName: cleanName };
    saveCoopConfig(this.coopConfig);
    this.clearRemotePlayers();
    if (!this.coopClient) {
      this.initCoopClient();
    } else {
      this.coopClient.switchRoom(cleanRoom, cleanName);
    }
    this.showBanner(`Joining squad room: ${cleanRoom}`, 2.6);
    this.emitCoopSnapshot();
  }

  public sendCoopChat(text: string, kind: 'chat' | 'ping' = 'chat') {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.coopClient?.sendChat(trimmed, kind);
  }

  private initCoopClient() {
    if (this.coopClient) {
      this.coopClient.disconnect();
      this.coopClient = null;
    }
    const client = new CoopClient(
      {
        room: this.coopConfig.room,
        name: this.coopConfig.playerName,
        gender: this.gender,
        dressCode: this.dressCode,
        level: this.level,
        x: this.heroPos.x,
        y: this.heroPos.y,
        z: this.heroPos.z,
      },
      {
        onStatus: (status) => {
          this.coopStatus = status;
          this.emitCoopSnapshot();
          this.pushHud();
        },
        onWelcome: (selfId, players, tasks, chat) => {
          this.coopChatLog = [...chat];
          this.coopEnemiesDefeated = tasks.enemiesDefeated;
          this.clearRemotePlayers();
          for (const p of players) {
            if (p.id !== selfId) this.upsertRemotePlayer(p);
          }
          // Sync already-secured group boxes from the room
          for (const idx of tasks.collectedBoxes) {
            const bx = this.boxes[idx];
            if (bx && !bx.collected) {
              bx.collected = true;
              bx.mesh.visible = false;
            }
          }
          this.emitCoopSnapshot();
          this.pushHud();
        },
        onPlayerJoined: (player) => {
          if (player.id === this.coopClient?.getSelfId()) return;
          this.upsertRemotePlayer(player);
          this.showBanner(`${player.name} joined your squad!`, 3.0);
          this.emitCoopSnapshot();
        },
        onPlayerLeft: (id) => {
          this.removeRemotePlayer(id);
          this.emitCoopSnapshot();
        },
        onPlayerState: (player) => {
          this.upsertRemotePlayer(player);
        },
        onTaskUpdate: (tasks, info) => {
          this.coopEnemiesDefeated = tasks.enemiesDefeated;
          if (typeof info.boxIndex === 'number' && info.byPlayerId !== this.coopClient?.getSelfId()) {
            const bx = this.boxes[info.boxIndex];
            if (bx && !bx.collected) {
              this.collectProtectedBox(bx, true, info.byName);
            }
          }
          this.emitCoopSnapshot();
          this.pushHud();
        },
        onShot: (shot) => {
          const origin = new THREE.Vector3(shot.x, shot.y, shot.z);
          const dir = new THREE.Vector3(shot.dx, shot.dy, shot.dz).normalize();
          const end = origin.clone().addScaledVector(dir, 36);
          this.vfx.spawnMuzzle(origin, dir, 0.9);
          this.vfx.spawnTracer(origin, end);
          this.audio.playGunshot(shot.weapon || 'rifle', 0.45);
        },
        onChat: (entry) => {
          this.coopChatLog.push(entry);
          if (this.coopChatLog.length > 30) this.coopChatLog.shift();
          if (entry.kind === 'ping') {
            this.showBanner(`📍 ${entry.name}: ${entry.text}`, 3.0);
          }
          this.emitCoopSnapshot();
        },
        onMissionReset: (tasks) => {
          this.coopEnemiesDefeated = tasks.enemiesDefeated;
          if (tasks.level !== this.level) {
            this.level = tasks.level;
          }
          const syncCfg = getLevelConfig(this.level);
          if (syncCfg.recommendedTime) {
            this.applyTimeOfDay(syncCfg.recommendedTime);
          }
          this.resetRun();
          this.mode = 'playing';
          this.showBanner(`Squad synced — ${syncCfg.briefing}`, 3.6);
          this.emitCoopSnapshot();
          this.pushHud();
        },
        onError: (err) => {
          this.showBanner(err, 3.2);
        },
      }
    );
    this.coopClient = client;
    client.connect();
  }

  private createNameplateSprite(text: string, colorHex: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(7, 11, 16, 0.82)';
      ctx.beginPath();
      ctx.roundRect(14, 12, 228, 40, 12);
      ctx.fill();
      ctx.strokeStyle = colorHex;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(text.slice(0, 16), 128, 33);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(1.65, 0.42, 1);
    sp.position.set(0, 2.28, 0);
    return sp;
  }

  private upsertRemotePlayer(info: CoopPlayerInfo) {
    const existing = this.remotePlayers.get(info.id);
    if (existing) {
      existing.info = info;
      existing.targetPos.set(info.x, info.y, info.z);
      existing.targetYaw = info.yaw;
      if (info.action !== existing.lastAction) {
        existing.lastAction = info.action;
        existing.actionTime = 0;
      }
      // Show active weapon mesh
      Object.entries(existing.rig.weaponMeshes).forEach(([wid, mesh]) => {
        if (mesh) mesh.visible = wid === info.weapon;
      });
      const hpRatio = THREE.MathUtils.clamp(info.hp / 100, 0.02, 1);
      existing.hpBar.scale.x = hpRatio;
      return;
    }

    const rig = createHumanRig({
      gender: info.gender,
      dressCode: info.dressCode,
      shadowTexture: this.textures.contactShadow,
      fabricBump: this.textures.fabricBump,
      skinBump: this.textures.skinBump,
      includeAllWeapons: true,
    });
    Object.entries(rig.weaponMeshes).forEach(([wid, mesh]) => {
      if (mesh) mesh.visible = wid === info.weapon;
    });
    const label = this.createNameplateSprite(info.name, info.color);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.56, 24),
      new THREE.MeshBasicMaterial({ color: info.color, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;

    const hpBar = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.075),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide })
    );
    hpBar.position.set(0, 2.02, 0);

    rig.root.add(label, ring, hpBar);
    rig.root.position.set(info.x, info.y, info.z);
    rig.root.rotation.y = info.yaw;
    this.scene.add(rig.root);

    this.remotePlayers.set(info.id, {
      info,
      rig,
      label,
      ring,
      hpBar,
      pos: new THREE.Vector3(info.x, info.y, info.z),
      targetPos: new THREE.Vector3(info.x, info.y, info.z),
      yaw: info.yaw,
      targetYaw: info.yaw,
      animPhase: 0,
      actionTime: 0,
      lastAction: info.action,
    });
  }

  private removeRemotePlayer(id: string) {
    const rp = this.remotePlayers.get(id);
    if (!rp) return;
    this.scene.remove(rp.rig.root);
    disposeObject3D(rp.rig.root);
    if (rp.label.material.map) rp.label.material.map.dispose();
    rp.label.material.dispose();
    this.remotePlayers.delete(id);
  }

  private clearRemotePlayers() {
    for (const id of Array.from(this.remotePlayers.keys())) {
      this.removeRemotePlayer(id);
    }
  }

  private updateCoop(dt: number) {
    // Interpolate and animate remote squadmates
    this.remotePlayers.forEach((rp) => {
      const dist = rp.pos.distanceTo(rp.targetPos);
      if (dist > 18) {
        rp.pos.copy(rp.targetPos);
      } else {
        rp.pos.lerp(rp.targetPos, 1 - Math.exp(-12 * dt));
      }
      let diff = rp.targetYaw - rp.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      rp.yaw += diff * Math.min(1, 14 * dt);

      rp.rig.root.position.copy(rp.pos);
      rp.rig.root.rotation.y = rp.yaw;
      rp.hpBar.lookAt(this.camera.position);

      const moveSpeed = Math.min(1.4, dist * 4);
      rp.animPhase += dt * (moveSpeed > 0.1 ? 3 + moveSpeed * 7.5 : 1.5);
      rp.actionTime += dt;

      animateHumanRig(rp.rig, {
        phase: rp.animPhase,
        speedNorm: moveSpeed,
        isGrounded: rp.info.action !== 'jump',
        isCrouching: rp.info.action === 'crouch_idle' || rp.info.action === 'crouch_walk',
        isAiming: rp.info.action === 'aim' || rp.info.action === 'shoot',
        recoil: rp.info.action === 'shoot' ? 0.65 : 0,
        meleeSwing: rp.info.action === 'melee' ? Math.sin(rp.actionTime * 10) : 0,
        deadProgress: rp.info.alive ? 0 : 1,
        hasWeapon: true,
        dt,
        actionState: rp.info.action,
        actionTime: rp.actionTime,
      });
    });

    // Send local state at ~15 Hz when connected
    if (this.coopClient && this.coopStatus === 'connected') {
      this.coopSendTimer -= dt;
      if (this.coopSendTimer <= 0) {
        this.coopSendTimer = 0.066;
        this.coopClient.sendState({
          x: this.heroPos.x,
          y: this.heroPos.y,
          z: this.heroPos.z,
          yaw: this.heroFacingYaw,
          pitch: this.heroPitch,
          action: this.currentHeroAction,
          weapon: this.activeWeapon,
          gender: this.gender,
          dressCode: this.dressCode,
          inVehicle: Boolean(this.activeVehicle),
          hp: Math.round(this.health),
          alive: this.health > 0,
        });
      }
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.coopClient?.disconnect();
    this.coopClient = null;
    this.clearRemotePlayers();
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    this.clearCustomHeroModel();
    this.clearSceneObjects();
    this.modRuntime.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    try {
      this.renderer.forceContextLoss();
    } catch {
      // ignore
    }
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
