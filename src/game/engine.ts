import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ProceduralAudio } from './audio';
import { AnimalRig, animateHumanRig, createAnimalRig, createHumanRig, HumanRig } from './characters';
import { UnderworldModRuntime } from './modRuntime';
import {
  loadActiveHeroModelId,
  loadCustomModelsMeta,
  loadGraphicsOverrides,
  loadModelBinary,
  loadModFiles,
} from './modStorage';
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
  CharacterGender,
  CustomModelRecord,
  DEFAULT_GRAPHICS_OVERRIDES,
  DressCodeId,
  GameMode,
  GraphicsOverrides,
  HudSnapshot,
  loadRecords,
  MinimapEntity,
  MissionPhase,
  ModFileRecord,
  ModRuntimeStatus,
  saveRecords,
  WEAPON_ORDER,
  WeaponId,
  WEAPONS,
} from './types';
import { VfxPool } from './vfx';
import { buildWorld, BuiltWorld, ColliderBox, WORLD_PLAY_RADIUS } from './world';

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
  zone: 'forest' | 'city' | 'warehouse';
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
  kind: 'medkit' | 'ammo' | 'intel';
  collected: boolean;
  phase: number;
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
  private graphicsOverrides: GraphicsOverrides = { ...DEFAULT_GRAPHICS_OVERRIDES };
  private onMinimapRectsChanged?: (rects: ReturnType<UnderworldEngine['getMinimapRects']>) => void;
  private customHeroWrapper: THREE.Group | null = null;
  private customHeroMixer: THREE.AnimationMixer | null = null;
  private customHeroActions: { idle?: THREE.AnimationAction; move?: THREE.AnimationAction; active?: THREE.AnimationAction } = {};
  private customHeroMeta: CustomModelRecord | null = null;
  private customHeroBaseScale = 1;
  private customHeroBaseMinY = 0;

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
  private onContextMenuBound: (e: MouseEvent) => void;

  private sunLight!: THREE.DirectionalLight;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.audio = new ProceduralAudio();

    // GPU renderer string check (software WebGL guard — never user agent)
    this.isSoftwareGl = (() => {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // WebGL context safety
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    const skyColor = 0x16222e;
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.FogExp2(skyColor, 0.0078);

    // Mandatory studio environment map for PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 420);

    // Atmospheric Pacific-Northwest Twilight Sky Dome + Moon
    this.buildSkyDome();

    // Balanced warm/cool 3-point outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x6c8eb3, 0x26291e, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcb91, 1.45);
    this.sunLight.position.set(-45, 68, 42);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 200;
    const sd = 48;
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
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.world = buildWorld(this.textures, this.isSoftwareGl);
    this.scene.add(this.world.group);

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

    // Pre-warm shaders & enable subtle GPU bloom post-processing on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(w, h),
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
            // Neo-noir split tone: cool slate-blue shadows, warm amber highlights
            vec3 shadowTint = vec3(-0.015, 0.004, 0.028);
            vec3 highTint = vec3(0.024, 0.008, -0.016);
            col += mix(shadowTint, highTint, smoothstep(0.12, 0.78, luma));
            // Optical edge vignette
            vec2 centered = vUv - 0.5;
            float vig = 1.0 - smoothstep(0.32, 0.88, dot(centered, centered) * 2.1) * uVignette;
            col *= vig;
            // Subtle organic film grain
            float g = (rand(vUv * 512.0 + fract(uTime * 13.7)) - 0.5) * uGrain;
            col += g;
            gl_FragColor = vec4(max(col, 0.0), tex.a);
          }
        `,
      };
      this.gradePass = new ShaderPass(gradeShader);
      this.composer.addPass(this.gradePass);
    }

    // Apply persisted non-destructive Admin Studio overrides, extensions & custom hero model
    this.applyGraphicsOverrides(loadGraphicsOverrides());
    this.applyTimeOfDay(this.worldMood.timeOfDay);
    this.modRuntime.syncMods(loadModFiles());
    this.syncSceneObjects(loadSceneObjects());
    void this.restoreSavedHeroModel();

    // Bind events
    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onBlurBound = () => this.clearHeldInputs();
    this.onMouseMoveBound = (e) => this.handleMouseMove(e);
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onMouseUpBound = (e) => this.handleMouseUp(e);
    this.onContextMenuBound = (e) => {
      if (this.mode === 'playing') e.preventDefault();
    };

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);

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
    // Re-attach custom GLB hero wrapper if active
    if (this.customHeroWrapper) {
      this.attachCustomHeroVisibility(true);
      this.heroRig.root.add(this.customHeroWrapper);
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
    this.enemies = [];
    this.civilians = [];
    this.animals = [];
    this.loots = [];
  }

  private spawnWorldActors() {
    this.clearDynamicActors();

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
    const eh = this.balanceSettings.enemyHealthMult;
    this.supplier.hp = Math.round(180 * eh);
    this.supplier.maxHp = Math.round(180 * eh);
    this.supplier.weaponId = 'pistol';
    this.enemies.push(this.supplier);

    // 2. Spawn Armed Syndicate Criminals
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
        sp.patrol.map((p) => new THREE.Vector3(p.x, this.world.groundHeightAt(p.x, p.z), p.z))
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

    // 5. Place 3 Strategic Bonus Loot Pickups (Forest Trail, Safe House, Diner)
    this.spawnLoot(new THREE.Vector3(-26, this.world.groundHeightAt(-26, 2), 2), 'ammo');
    this.spawnLoot(new THREE.Vector3(38, 0.14, 20), 'medkit');
    this.spawnLoot(new THREE.Vector3(38, 0.14, -26), 'intel');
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
    const color = kind === 'medkit' ? 0x3ea869 : kind === 'ammo' ? 0xd99b38 : 0x4b93d1;
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.36, 0.42),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.38, roughness: 0.35 })
    );
    base.position.y = 0.28;
    const cross = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.08, 0.45),
      new THREE.MeshBasicMaterial({ color: 0xf4f7fa })
    );
    cross.position.y = 0.28;
    g.add(base, cross);
    g.position.copy(pos);
    this.scene.add(g);
    this.loots.push({ mesh: g, pos: pos.clone(), kind, collected: false, phase: Math.random() * 6 });
  }

  private resetHeroPosition() {
    this.heroPos.set(-14, this.world.groundHeightAt(-14, 1.5), 1.5);
    this.heroVel.set(0, 0, 0);
    this.heroYaw = Math.PI * 0.52;
    this.heroFacingYaw = Math.PI * 0.52;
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

  public startGame() {
    this.audio.unlock();
    this.resetRun();
    this.mode = 'playing';
    this.showBanner('Investigate the dark forest & locate the Supplier', 4.0);
    this.pushHud();
  }

  public restartGame() {
    this.audio.unlock();
    this.resetRun();
    this.mode = 'playing';
    this.showBanner('Operation restarted — Track the Supplier', 3.5);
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

  public triggerInteractOrMelee() {
    this.audio.unlock();
    if (this.mode !== 'playing') return;

    // 1. Check nearby swinging doors first
    for (const b of this.world.buildings) {
      for (const leaf of b.doorLeaves) {
        if (leaf.worldPos.distanceTo(this.heroPos) < 2.8) {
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
    this.ammoReserve = { pistol: 75, rifle: 90, shotgun: 24, sniper: 15 };
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.isAds = false;
    this.isCrouching = false;
    this.sprintToggle = false;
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
    this.spawnWorldActors();
    this.resetHeroPosition();
    this.syncHeroWeaponVisibility();
  }

  private showBanner(text: string, duration = 3.2) {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  // =========================================================================
  // EVENT HANDLERS
  // =========================================================================
  private handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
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

    if (e.code === 'Space') this.triggerJump();
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprintHeld = true;
    if (e.code === 'KeyC') this.toggleCrouch();
    if (e.code === 'KeyR') this.triggerReload();
    if (e.code === 'KeyF' || e.code === 'KeyE') this.triggerInteractOrMelee();
    if (e.code === 'Digit1') this.selectWeapon('pistol');
    if (e.code === 'Digit2') this.selectWeapon('rifle');
    if (e.code === 'Digit3') this.selectWeapon('shotgun');
    if (e.code === 'Digit4') this.selectWeapon('sniper');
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
      this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + e.movementY * baseSens * ySign, -0.78, 0.78);
    } else if (this.dragLookActive) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.heroYaw -= dx * baseSens * 1.35;
      this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + dy * baseSens * 1.15 * ySign, -0.78, 0.78);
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
  }

  // Public helper for touch camera look pad in HUD
  public addLookDelta(dx: number, dy: number) {
    if (this.mode !== 'playing') return;
    const sens = (this.isAds ? 0.0022 : 0.0044) * this.motionSettings.aimSensitivity;
    const ySign = this.motionSettings.invertY ? -1 : 1;
    this.heroYaw -= dx * sens;
    this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + dy * sens * ySign, -0.78, 0.78);
  }

  // =========================================================================
  // MAIN SIMULATION LOOP (Software-WebGL safe pacing)
  // =========================================================================
  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastFrameMs) / 1000;
      this.lastFrameMs = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      this.clockTime += dt;

      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.stepSimulation(dt);
      }

      if (this.composer) {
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
    this.updateCustomHeroAnimation(dt, this.mode === 'playing' ? Math.hypot(this.heroVel.x, this.heroVel.z) : 0);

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
      this.heroPitch = THREE.MathUtils.clamp(this.heroPitch + rec, -0.78, 0.78);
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

    this.updateHero(dt);
    this.updateWeaponSystem(dt);
    this.updateMissionLogic(dt);
    this.updateEnemies(dt);
    this.updateCivilians(dt);
    this.updateLoots(dt);
    this.updateCamera(dt);

    // Keep shadow frustum tight around player for razor shadows
    this.sunLight.position.set(this.heroPos.x - 36, 62, this.heroPos.z + 34);
    this.sunLight.target.position.copy(this.heroPos);

    // Throttle React HUD updates (~15Hz) so React never touches 60fps loop
    this.hudTimer += dt;
    if (this.hudTimer >= 0.065) {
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

  private getWalkableHeightAt(x: number, z: number): number {
    // Bridge deck height override so player smoothly crosses Blackwater Creek
    if (x > -16.8 && x < 0.8 && (Math.abs(z) < 3.0 || Math.abs(z - 36) < 4.8)) {
      return 0.32;
    }
    const base = this.world.groundHeightAt(x, z);
    for (const b of this.world.buildings) {
      if (x >= b.bounds.minX && x <= b.bounds.maxX && z >= b.bounds.minZ && z <= b.bounds.maxZ) {
        return Math.max(base, b.floorY);
      }
    }
    return base;
  }

  private resolveCircleColliders(nx: number, nz: number, radius: number, outPos: THREE.Vector3) {
    let x = nx;
    let z = nz;
    const modColliders = this.modRuntime.getAllColliders();
    const lists: ColliderBox[][] = [this.world.colliders];
    if (modColliders.length > 0) lists.push(modColliders);
    if (this.sceneObjectColliders.length > 0) lists.push(this.sceneObjectColliders);
    for (const list of lists) {
      for (const c of list) {
      const closestX = THREE.MathUtils.clamp(x, c.minX, c.maxX);
      const closestZ = THREE.MathUtils.clamp(z, c.minZ, c.maxZ);
      const dx = x - closestX;
      const dz = z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          x += (dx / dist) * push;
          z += (dz / dist) * push;
        } else {
          // Push out nearest face
          const l = Math.abs(x - c.minX);
          const r = Math.abs(c.maxX - x);
          const t = Math.abs(z - c.minZ);
          const b = Math.abs(c.maxZ - z);
          const m = Math.min(l, r, t, b);
          if (m === l) x = c.minX - radius;
          else if (m === r) x = c.maxX + radius;
          else if (m === t) z = c.minZ - radius;
          else z = c.maxZ + radius;
        }
      }
    }
    }
    outPos.x = x;
    outPos.z = z;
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
    this.heroRecoil = Math.min(1, this.heroRecoil + 0.85);
    const kick = w.recoilKick * 0.34 * this.motionSettings.recoilMult;
    this.heroPitch = THREE.MathUtils.clamp(this.heroPitch - kick, -0.78, 0.78);
    this.recoilRecoverPitch = Math.min(0.16, this.recoilRecoverPitch + kick * 0.85);
    // Controlled subtle camera shake — eliminates wild sideways jitter during full-auto fire
    this.camShake = Math.max(this.camShake, w.recoilKick * 1.45 * this.motionSettings.recoilMult);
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
    this.vfx.spawnShell(_v2, _right);
    this.vfx.spawnMuzzle(_v2, _v3, this.activeWeapon === 'shotgun' ? 1.5 : 1.0);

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
          if (d < bestDist && d > 1.2) {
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

    this.vfx.spawnTracer(muzzleOrigin, hitPoint, 0xffdf85);

    if (bestEnemy) {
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

  private checkVictory() {
    const alive = this.enemies.filter((e) => e.state !== 'dead').length;
    if (alive === 0 && this.mode === 'playing') {
      this.phase = 'cleared';
      this.mode = 'victory';
      if (this.stealthBonus) this.score += 400;
      const bestScore = Math.max(this.records.bestScore, this.score);
      const bestKills = Math.max(this.records.bestKills, this.kills);
      const bestTime =
        this.records.bestTime === null
          ? Math.round(this.elapsedTime)
          : Math.min(this.records.bestTime, Math.round(this.elapsedTime));
      this.records = { bestScore, bestKills, bestTime };
      saveRecords(this.records);
      this.clearHeldInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.pushHud();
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

      e.pos.y = this.getWalkableHeightAt(e.pos.x, e.pos.z);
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
    _v1.copy(this.heroPos).add(new THREE.Vector3(0, 1.15, 0));
    const dist = _v2.distanceTo(_v1);
    const dir = _v3.subVectors(_v1, _v2).normalize();
    // Spread makes dodging & cover meaningful
    dir.x += (Math.random() - 0.5) * 0.085;
    dir.y += (Math.random() - 0.5) * 0.055;
    dir.z += (Math.random() - 0.5) * 0.085;
    dir.normalize();

    this.vfx.spawnMuzzle(_v2, dir, 0.8);
    this.audio.playGunshot(e.weaponId, Math.max(0.18, 1 - dist / 75));

    // Check if wall/cover blocks the enemy bullet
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
          if (wd < hitWallDist && wd > 0.6) {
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
      this.records = { bestScore, bestKills, bestTime: this.records.bestTime };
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
          this.health = Math.min(this.maxHealth, this.health + 45);
          this.armor = Math.min(100, this.armor + 25);
          this.showBanner('Medkit & Armor recovered', 2.0);
        } else if (l.kind === 'ammo') {
          WEAPON_ORDER.forEach((wid) => {
            this.ammoReserve[wid] = Math.min(WEAPONS[wid].maxReserve, this.ammoReserve[wid] + Math.round(WEAPONS[wid].magSize * 1.5));
          });
          this.showBanner('Ammunition resupplied', 2.0);
        } else {
          this.intelCollected += 1;
          this.score += 300;
          this.showBanner('Syndicate Intel secured (+300)', 2.4);
        }
        this.vfx.spawnBurst(l.pos, 10, 0xffe296, 3.2, 0.55, 6, 0.4);
      }
    }
  }

  private updateCamera(dt: number) {
    const w = WEAPONS[this.activeWeapon];
    const isFpp = this.motionSettings.cameraMode === 'fpp';
    const targetFov = this.isAds ? w.adsFov : isFpp ? 68 : 60;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 13, dt);
    this.camera.updateProjectionMatrix();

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
        this.camPos.y += (Math.random() - 0.5) * this.camShake * 0.05;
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

    // Clamp camera above ground so it never clips under terrain
    const camFloor = this.world.groundHeightAt(_camGoal.x, _camGoal.z) + 0.45;
    if (_camGoal.y < camFloor) _camGoal.y = camFloor;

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
    const aliveEnemies = this.enemies.filter((e) => e.state !== 'dead');
    const zone = this.world.getZoneLabel(this.heroPos.x, this.heroPos.z);

    // Objective target & bearing
    let targetPos = this.supplier.pos;
    let objLabel = 'Locate the Supplier in the forest';
    if (this.phase === 'shadow') {
      targetPos = this.supplier.pos;
      objLabel = 'Follow Supplier to Dealer Depot';
    } else if (this.phase === 'ambush') {
      objLabel = `Eliminate Syndicate (${aliveEnemies.length} left)`;
      let nearestDist = Infinity;
      for (const e of aliveEnemies) {
        const d = e.pos.distanceTo(this.heroPos);
        if (d < nearestDist) {
          nearestDist = d;
          targetPos = e.pos;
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

    // Context prompt (door / takedown)
    let promptText: string | null = null;
    for (const b of this.world.buildings) {
      for (const leaf of b.doorLeaves) {
        if (leaf.worldPos.distanceTo(this.heroPos) < 2.8) {
          promptText = leaf.isOpen ? '[F] Close Door' : '[F] Open Door';
          break;
        }
      }
    }
    if (!promptText) {
      for (const e of aliveEnemies) {
        if (e.pos.distanceTo(this.heroPos) < 2.8) {
          promptText = e.state !== 'combat' ? '[F] Silent Takedown' : '[F] Melee Strike';
          break;
        }
      }
    }

    // Minimap entities
    const minimapEntities: MinimapEntity[] = [];
    for (const e of aliveEnemies) {
      minimapEntities.push({
        x: e.pos.x,
        z: e.pos.z,
        kind: e.role === 'supplier' ? 'supplier' : 'enemy',
        alert: e.state === 'combat',
      });
    }
    for (const c of this.civilians) {
      minimapEntities.push({ x: c.pos.x, z: c.pos.z, kind: 'civilian' });
    }
    for (const l of this.loots) {
      if (!l.collected) minimapEntities.push({ x: l.pos.x, z: l.pos.z, kind: 'loot' });
    }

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
    for (const la of this.world.lightAnims) {
      la.light.intensity = la.baseIntensity * spec.lampFactor;
    }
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
    if (this.customHeroMixer) {
      this.customHeroMixer.stopAllAction();
      this.customHeroMixer = null;
    }
    this.customHeroActions = {};
    if (this.customHeroWrapper) {
      this.customHeroWrapper.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mt) => mt.dispose());
        }
      });
      this.customHeroWrapper.parent?.remove(this.customHeroWrapper);
      this.customHeroWrapper = null;
    }
    this.customHeroMeta = null;
    this.attachCustomHeroVisibility(false);
  }

  public async applyCustomHeroModel(meta: CustomModelRecord): Promise<{ ok: boolean; error?: string }> {
    const buffer = await loadModelBinary(meta.id);
    if (!buffer) {
      return { ok: false, error: 'Model file not found in local asset storage.' };
    }
    const loader = new GLTFLoader();
    return new Promise((resolve) => {
      try {
        loader.parse(
          buffer,
          '',
          (gltf) => {
            this.clearCustomHeroModel();
            const root = gltf.scene;
            root.traverse((o) => {
              if ((o as THREE.Mesh).isMesh) {
                o.castShadow = !this.isSoftwareGl;
                o.receiveShadow = true;
              }
            });
            // Auto-normalize arbitrary uploaded GLB/GLTF height to ~1.80m (man) / ~1.68m (woman)
            const box = new THREE.Box3().setFromObject(root);
            const size = new THREE.Vector3();
            box.getSize(size);
            const targetH = this.gender === 'woman' ? 1.68 : 1.8;
            this.customHeroBaseScale = size.y > 0.01 ? targetH / size.y : 1;
            this.customHeroBaseMinY = box.min.y;

            const wrapper = new THREE.Group();
            wrapper.name = `custom_hero_${meta.name}`;
            wrapper.add(root);
            this.customHeroWrapper = wrapper;
            this.customHeroMeta = { ...meta };
            this.updateCustomHeroTransform(meta);

            this.attachCustomHeroVisibility(true);
            this.heroRig.root.add(wrapper);

            if (gltf.animations && gltf.animations.length > 0) {
              const mixer = new THREE.AnimationMixer(root);
              const idleClip =
                gltf.animations.find((c) => /idle|breath|stand/i.test(c.name)) ?? gltf.animations[0];
              const moveClip =
                gltf.animations.find((c) => /run|walk|sprint|jog/i.test(c.name)) ?? idleClip;
              const idleAct = mixer.clipAction(idleClip);
              const moveAct = moveClip !== idleClip ? mixer.clipAction(moveClip) : idleAct;
              idleAct.play();
              this.customHeroMixer = mixer;
              this.customHeroActions = { idle: idleAct, move: moveAct, active: idleAct };
            }
            resolve({ ok: true });
          },
          (err) => {
            resolve({ ok: false, error: err instanceof Error ? err.message : 'Failed to parse 3D model.' });
          }
        );
      } catch (err) {
        resolve({ ok: false, error: err instanceof Error ? err.message : 'Invalid GLB/GLTF file.' });
      }
    });
  }

  public updateCustomHeroTransform(meta: CustomModelRecord) {
    this.customHeroMeta = { ...meta };
    if (!this.customHeroWrapper) return;
    const model = this.customHeroWrapper.children[0];
    if (!model) return;
    const s = this.customHeroBaseScale * Math.max(0.2, Math.min(4, meta.scale));
    model.scale.setScalar(s);
    model.position.y = -this.customHeroBaseMinY * s + meta.yOffset;
    model.rotation.y = (meta.yawOffsetDeg * Math.PI) / 180;
  }

  private updateCustomHeroAnimation(dt: number, speedH: number) {
    if (!this.customHeroWrapper) return;
    if (this.customHeroMixer) {
      this.customHeroMixer.update(dt);
      const { idle, move, active } = this.customHeroActions;
      const desired = speedH > 0.65 && move ? move : idle;
      if (desired && desired !== active) {
        active?.fadeOut(0.18);
        desired.reset().fadeIn(0.18).play();
        this.customHeroActions.active = desired;
      }
      if (move && desired === move && speedH > 0.65) {
        move.timeScale = THREE.MathUtils.clamp(speedH / 6.0, 0.75, 1.55);
      }
    } else if (this.customHeroMeta) {
      // Subtle procedural idle/run bob for static uploaded models
      const model = this.customHeroWrapper.children[0];
      if (model) {
        const s = this.customHeroBaseScale * Math.max(0.2, Math.min(4, this.customHeroMeta.scale));
        const bob = speedH > 0.6 ? Math.abs(Math.sin(this.clockTime * 9)) * 0.06 : Math.sin(this.clockTime * 2) * 0.012;
        model.position.y = -this.customHeroBaseMinY * s + this.customHeroMeta.yOffset + bob;
      }
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    this.clearCustomHeroModel();
    this.clearSceneObjects();
    this.modRuntime.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
