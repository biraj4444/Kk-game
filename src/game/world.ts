import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  isWall?: boolean;
  isCover?: boolean;
}

export interface EnterableBuilding {
  id: string;
  name: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  roofGroup: THREE.Group;
  roofMaterials: THREE.MeshStandardMaterial[];
  floorY: number;
  doorPositions: THREE.Vector3[];
  doorLeaves: { pivot: THREE.Group; closedRot: number; openRot: number; isOpen: boolean; currentRot: number; worldPos: THREE.Vector3 }[];
}

export interface WorldLightAnim {
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
  flicker: boolean;
}

export interface VirtualPointLight {
  x: number;
  y: number;
  z: number;
  color: number;
  baseIntensity: number;
  distance: number;
  decay: number;
  phase: number;
  flicker: boolean;
}

export interface DrivableVehicle {
  id: string;
  name: string;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Group[];
  brakeMats: THREE.MeshStandardMaterial[];
  headlightCones: THREE.Mesh[];
  bodyMat: THREE.MeshStandardMaterial;
  originalBodyColor: number;
  thrusters: THREE.Mesh[];
  pos: THREE.Vector3;
  yaw: number;
  speed: number;
  steerAngle: number;
  halfWidth: number;
  halfLength: number;
  isSuv: boolean;
  maxSpeed: number;
  accel: number;
  occupied: boolean;
  collider: ColliderBox;
}

export interface BuiltWorld {
  group: THREE.Group;
  colliders: ColliderBox[];
  buildings: EnterableBuilding[];
  vehicles: DrivableVehicle[];
  lightAnims: WorldLightAnim[];
  campfirePos: THREE.Vector3;
  supplierPath: THREE.Vector3[];
  enemySpawns: { pos: THREE.Vector3; role: 'guard' | 'dealer' | 'heavy'; zone: 'forest' | 'city' | 'warehouse' | 'underground'; patrol: THREE.Vector3[] }[];
  supplierSpawn: THREE.Vector3;
  civilianLoops: THREE.Vector3[][];
  deerHomes: THREE.Vector3[];
  wolfHomes: THREE.Vector3[];
  groundHeightAt: (x: number, z: number) => number;
  walkableHeightAt: (x: number, z: number, currentY?: number) => number;
  isUndergroundAt: (x: number, z: number, y: number) => boolean;
  isAsphaltAt: (x: number, z: number) => boolean;
  getZoneLabel: (x: number, z: number, y?: number) => { label: string; insideBuilding: EnterableBuilding | null; underground: boolean };
  setLampFactor: (factor: number) => void;
  update: (time: number, dt: number, playerPos: THREE.Vector3) => void;
  minimapRects: { x: number; z: number; w: number; d: number; kind: 'road' | 'building' | 'water' | 'trail' | 'enterable' | 'underground' }[];
}

export const WORLD_PLAY_RADIUS = 196;

// Subterranean Syndicate Bunker & Ramp bounds
export const BUNKER_BOUNDS = {
  minX: 34,
  maxX: 114,
  minZ: 92,
  maxZ: 142,
  floorY: -6.8,
  ceilingY: -0.25,
};
export const RAMP_BOUNDS = {
  minX: 54.5,
  maxX: 65.5,
  minZ: 58,
  maxZ: 92,
};

export function rampHeightAtZ(z: number): number {
  const t = THREE.MathUtils.clamp((z - RAMP_BOUNDS.minZ) / (RAMP_BOUNDS.maxZ - RAMP_BOUNDS.minZ), 0, 1);
  return BUNKER_BOUNDS.floorY * t;
}

export function groundHeightAt(x: number, z: number): number {
  // Smooth creek depression around x = -8
  const creekCenter = -8 + Math.sin(z * 0.032) * 5.2;
  const distCreek = Math.abs(x - creekCenter);
  let creekDip = 0;
  const nearBridge1 = Math.abs(z) < 5.5;
  const nearBridge2 = Math.abs(z - 36) < 6.5;
  if (!nearBridge1 && !nearBridge2 && distCreek < 6.5) {
    const t = 1 - distCreek / 6.5;
    creekDip = -t * t * 1.15;
  }

  // City side (east of x = 4) stays flat for clean roads/buildings/ramps
  if (x > 2) {
    // Carve open-cut vehicle ramp leading straight into Sub-Level 04 Underground Bunker
    if (x >= RAMP_BOUNDS.minX - 0.8 && x <= RAMP_BOUNDS.maxX + 0.8 && z >= RAMP_BOUNDS.minZ && z <= RAMP_BOUNDS.maxZ + 0.6) {
      return rampHeightAtZ(z) - 0.08;
    }
    // Lower raw terrain mesh cleanly below the underground bunker floor so zero terrain pokes inside!
    if (x >= BUNKER_BOUNDS.minX - 2 && x <= BUNKER_BOUNDS.maxX + 2 && z >= BUNKER_BOUNDS.minZ && z <= BUNKER_BOUNDS.maxZ + 2) {
      return BUNKER_BOUNDS.floorY - 0.45;
    }
    // Distant eastern/perimeter rise outside playable zone
    const edgeDist = Math.max(0, Math.hypot(x, z) - 202);
    return edgeDist > 0 ? Math.min(30, edgeDist * edgeDist * 0.012) : 0;
  }

  // Gentle Pacific-Northwest forest hills (flattened around cabin & campfire clearings)
  const cabinDist = Math.hypot(x - -68, z - -28);
  const campDist = Math.hypot(x - -42, z - 6);
  const flatFactor =
    cabinDist < 15
      ? Math.max(0, (cabinDist - 10) / 5)
      : campDist < 11
        ? Math.max(0, (campDist - 7) / 4)
        : 1;

  const transition = THREE.MathUtils.clamp((-x + 2) / 24, 0, 1);
  const noise =
    Math.sin(x * 0.035) * Math.cos(z * 0.032) * 1.85 +
    Math.sin(x * 0.078 + 1.4) * Math.sin(z * 0.068 + 0.5) * 0.65;

  let h = (noise + 0.9) * transition * flatFactor + creekDip;

  // Natural mountain ring outside playable radius
  const radial = Math.hypot(x, z);
  if (radial > 198) {
    const e = radial - 198;
    h += Math.min(38, e * e * 0.016 + Math.sin(Math.atan2(z, x) * 9) * e * 0.14);
  }
  return h;
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildWorld(
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean,
  isMobileTier = false
): BuiltWorld {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const buildings: EnterableBuilding[] = [];
  const vehicles: DrivableVehicle[] = [];
  const lightAnims: WorldLightAnim[] = [];
  const virtualLights: VirtualPointLight[] = [];
  const minimapRects: BuiltWorld['minimapRects'] = [];
  const rng = makeRng(4207);

  // =========================================================================
  // 1. CONTINUOUS TERRAIN MESH (620m x 620m extending beyond expanded world)
  // =========================================================================
  const terrainSize = 620;
  const segs = isSoftwareGl ? 76 : 112;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cForest = new THREE.Color(0x3a4d2c);
  const cForestDark = new THREE.Color(0x1f2b18);
  const cDirt = new THREE.Color(0x5d4630);
  const cCityBase = new THREE.Color(0x4b4f52);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = groundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    if (vx > 8) {
      tmpColor.copy(cCityBase);
    } else if (vx > -6) {
      const t = (vx + 6) / 14;
      tmpColor.copy(cDirt).lerp(cCityBase, t);
    } else {
      const n = 0.5 + 0.5 * Math.sin(vx * 0.08 + vz * 0.06);
      tmpColor.copy(cForestDark).lerp(cForest, n * 0.65);
      // Creek bank dark mud
      const cc = -8 + Math.sin(vz * 0.032) * 5.2;
      if (Math.abs(vx - cc) < 6) {
        tmpColor.lerp(cDirt, 0.72);
      }
    }
    // Slight ridge darkening
    if (vy > 8) tmpColor.lerp(new THREE.Color(0x272c30), Math.min(0.85, (vy - 8) / 22));
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.forestGround,
    normalMap: textures.forestGroundNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // Dark Creek Water Ribbon
  const waterShape = new THREE.PlaneGeometry(10.5, 320, 1, 32);
  waterShape.rotateX(-Math.PI / 2);
  const wp = waterShape.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wp.count; i++) {
    const wz = wp.getZ(i);
    wp.setX(i, wp.getX(i) + (-8 + Math.sin(wz * 0.032) * 5.2));
  }
  waterShape.computeVertexNormals();
  textures.waterNormal.repeat.set(3, 44);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x10242d,
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.1,
    metalness: 0.78,
    transparent: true,
    opacity: 0.88,
  });
  const waterMesh = new THREE.Mesh(waterShape, waterMat);
  waterMesh.position.y = -0.35;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);
  minimapRects.push({ x: -8, z: 0, w: 9, d: 280, kind: 'water' });

  // =========================================================================
  // 2. DIRT LOGGING TRAIL & WOODEN BRIDGES (Forest <-> City)
  // =========================================================================
  const dirtMat = new THREE.MeshStandardMaterial({
    map: textures.dirtTrail,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const trailPts = [
    new THREE.Vector2(-62, -26),
    new THREE.Vector2(-46, -6),
    new THREE.Vector2(-32, 4),
    new THREE.Vector2(-15, 0),
    new THREE.Vector2(8, 0),
  ];
  for (let i = 0; i < trailPts.length - 1; i++) {
    const a = trailPts[i];
    const b = trailPts[i + 1];
    const len = a.distanceTo(b);
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(5.2, len + 2), dirtMat);
    const mx = (a.x + b.x) / 2;
    const mz = (a.y + b.y) / 2;
    seg.rotation.x = -Math.PI / 2;
    seg.rotation.z = Math.atan2(b.x - a.x, b.y - a.y);
    seg.position.set(mx, groundHeightAt(mx, mz) + 0.06, mz);
    seg.receiveShadow = true;
    group.add(seg);
    minimapRects.push({ x: mx, z: mz, w: 5.2, d: len, kind: 'trail' });
  }

  // Timber Bridges over creek
  const woodBridgeMat = new THREE.MeshStandardMaterial({
    map: textures.woodFloor,
    color: 0x7c5a3c,
    roughness: 0.88,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1d, roughness: 0.92 });
  const buildBridge = (bz: number, width: number) => {
    const bridge = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(17, 0.35, width), woodBridgeMat);
    deck.position.y = 0.02;
    deck.receiveShadow = true;
    deck.castShadow = true;
    bridge.add(deck);
    for (const side of [-width / 2 + 0.25, width / 2 - 0.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(17, 0.14, 0.16), postMat);
      rail.position.set(0, 1.05, side);
      bridge.add(rail);
      for (let px = -7.5; px <= 7.5; px += 3.75) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, 0.22), postMat);
        post.position.set(px, 0.55, side);
        bridge.add(post);
      }
      // Subtle collider on bridge railings
      colliders.push({
        minX: -16.5,
        maxX: 0.5,
        minZ: bz + side - 0.25,
        maxZ: bz + side + 0.25,
        minY: 0,
        maxY: 1.5,
        isCover: true,
      });
    }
    bridge.position.set(-8, 0.14, bz);
    group.add(bridge);
  };
  buildBridge(0, 5.8);
  buildBridge(36, 9.2);

  // =========================================================================
  // 3. NORTH AMERICAN CITY ROAD GRID & SIDEWALKS
  // =========================================================================
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.88,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    normalMap: textures.sidewalkNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.88,
  });
  const yellowLineMat = new THREE.MeshStandardMaterial({
    color: 0xd19f35,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const whiteLineMat = new THREE.MeshStandardMaterial({
    color: 0xcbd0d4,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Main city asphalt ground slab
  const addRoad = (cx: number, cz: number, w: number, d: number, orient: 'ns' | 'ew') => {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(w, d), asphaltMat);
    r.rotation.x = -Math.PI / 2;
    r.position.set(cx, 0.04, cz);
    r.receiveShadow = true;
    group.add(r);
    minimapRects.push({ x: cx, z: cz, w, d, kind: 'road' });

    // Double yellow center stripe
    if (orient === 'ns') {
      for (const ox of [-0.18, 0.18]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.14, d - 2), yellowLineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(cx + ox, 0.055, cz);
        group.add(line);
      }
    } else {
      for (const oz of [-0.18, 0.18]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, 0.14), yellowLineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(cx, 0.055, cz + oz);
        group.add(line);
      }
    }
  };

  // North-South Main Avenue (x = 18), East Tunnel Avenue (x = 60 -> leads straight into Sub-Level 04!), & Far-East Highway (x = 132)
  addRoad(18, 0, 12, 300, 'ns');
  addRoad(60, -24, 11, 168, 'ns');
  addRoad(132, 0, 12, 280, 'ns');
  // East-West Cross Streets (z = 0, z = 36, z = -56, z = 102 over plaza)
  addRoad(74, 0, 128, 12, 'ew');
  addRoad(70, 36, 136, 10, 'ew');
  addRoad(74, -56, 128, 10, 'ew');
  addRoad(124, 108, 28, 11, 'ew');

  // Crosswalk stripes at central intersection (18, 0)
  for (let i = -4; i <= 4; i++) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 2.2), whiteLineMat);
    s.rotation.x = -Math.PI / 2;
    s.position.set(18 + i * 1.15, 0.06, 6.2);
    group.add(s);
    const s2 = s.clone();
    s2.position.set(18 + i * 1.15, 0.06, -6.2);
    group.add(s2);
  }

  // City concrete sidewalks (blocks)
  const addSidewalkBlock = (cx: number, cz: number, w: number, d: number) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), sidewalkMat);
    sw.position.set(cx, 0.02, cz);
    sw.receiveShadow = true;
    group.add(sw);
  };
  addSidewalkBlock(39, -28, 30, 44);
  addSidewalkBlock(39, 28, 30, 32);
  addSidewalkBlock(86, -28, 40, 44);
  addSidewalkBlock(86, 28, 40, 32);
  addSidewalkBlock(39, 64, 30, 44);
  addSidewalkBlock(86, 64, 40, 44);

  // =========================================================================
  // 4. ENTERABLE & EXITABLE BUILDINGS (With Real Doorways + Fade-Away Roofs)
  // =========================================================================
  function createEnterableBuilding(opts: {
    id: string;
    name: string;
    cx: number;
    cz: number;
    w: number;
    d: number;
    h: number;
    wallMat: THREE.MeshStandardMaterial;
    floorMat: THREE.MeshStandardMaterial;
    roofColor: number;
    pitchedRoof?: boolean;
    doors: { side: 'w' | 'e' | 'n' | 's'; offset: number; width: number; addLeaf?: boolean }[];
    lightColor?: number;
    lightIntensity?: number;
    furniture: 'cabin' | 'diner' | 'warehouse' | 'safehouse';
  }) {
    const y0 = groundHeightAt(opts.cx, opts.cz);
    const floorY = y0 + 0.12;
    const t = 0.36; // wall thickness
    const doorH = 2.6;
    const bGroup = new THREE.Group();
    bGroup.position.set(opts.cx, y0, opts.cz);
    group.add(bGroup);

    // Interior floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(opts.w, 0.14, opts.d), opts.floorMat);
    floor.position.y = 0.07;
    floor.receiveShadow = true;
    bGroup.add(floor);

    const doorPositions: THREE.Vector3[] = [];
    const doorLeaves: EnterableBuilding['doorLeaves'] = [];
    const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.65, metalness: 0.3 });
    const doorLeafMat = new THREE.MeshStandardMaterial({ color: 0x4b3523, roughness: 0.72 });
    const pilasterMat = new THREE.MeshStandardMaterial({ color: 0x202429, roughness: 0.72, metalness: 0.35 });

    // Helper builds one wall split by any doors on that side
    const buildWallSide = (side: 'w' | 'e' | 'n' | 's') => {
      const isNS = side === 'n' || side === 's';
      const wallLen = isNS ? opts.w : opts.d;
      const sideDoors = opts.doors.filter((dr) => dr.side === side).sort((a, b) => a.offset - b.offset);

      const addWallSeg = (segStart: number, segEnd: number, segMinY: number, segMaxY: number, collide: boolean) => {
        const len = segEnd - segStart;
        const sh = segMaxY - segMinY;
        if (len <= 0.05 || sh <= 0.05) return;
        const mid = (segStart + segEnd) / 2;
        const my = (segMinY + segMaxY) / 2;
        const geo = isNS ? new THREE.BoxGeometry(len, sh, t) : new THREE.BoxGeometry(t, sh, len);
        const mesh = new THREE.Mesh(geo, opts.wallMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (side === 'n') mesh.position.set(mid, my, -opts.d / 2 + t / 2);
        if (side === 's') mesh.position.set(mid, my, opts.d / 2 - t / 2);
        if (side === 'w') mesh.position.set(-opts.w / 2 + t / 2, my, mid);
        if (side === 'e') mesh.position.set(opts.w / 2 - t / 2, my, mid);
        bGroup.add(mesh);

        if (collide) {
          const wx = opts.cx + mesh.position.x;
          const wz = opts.cz + mesh.position.z;
          const hw = isNS ? len / 2 : t / 2;
          const hd = isNS ? t / 2 : len / 2;
          colliders.push({
            minX: wx - hw,
            maxX: wx + hw,
            minZ: wz - hd,
            maxZ: wz + hd,
            minY: y0 + segMinY,
            maxY: y0 + segMaxY,
            isWall: true,
            isCover: true,
          });
        }
      };

      let cursor = -wallLen / 2;
      for (const dr of sideDoors) {
        const dStart = dr.offset - dr.width / 2;
        const dEnd = dr.offset + dr.width / 2;
        addWallSeg(cursor, dStart, 0, opts.h, true);
        // Header lintel above door
        addWallSeg(dStart, dEnd, doorH, opts.h, false);
        // Door frame trim
        const trimGeo = isNS
          ? new THREE.BoxGeometry(dr.width + 0.24, 0.16, t + 0.14)
          : new THREE.BoxGeometry(t + 0.14, 0.16, dr.width + 0.24);
        const lintel = new THREE.Mesh(trimGeo, doorFrameMat);
        if (side === 'n') lintel.position.set(dr.offset, doorH, -opts.d / 2 + t / 2);
        if (side === 's') lintel.position.set(dr.offset, doorH, opts.d / 2 - t / 2);
        if (side === 'w') lintel.position.set(-opts.w / 2 + t / 2, doorH, dr.offset);
        if (side === 'e') lintel.position.set(opts.w / 2 - t / 2, doorH, dr.offset);
        bGroup.add(lintel);

        // Compute world doorway center
        const wp = new THREE.Vector3(opts.cx, y0 + 1.0, opts.cz);
        if (side === 'n') wp.set(opts.cx + dr.offset, y0 + 1.0, opts.cz - opts.d / 2);
        if (side === 's') wp.set(opts.cx + dr.offset, y0 + 1.0, opts.cz + opts.d / 2);
        if (side === 'w') wp.set(opts.cx - opts.w / 2, y0 + 1.0, opts.cz + dr.offset);
        if (side === 'e') wp.set(opts.cx + opts.w / 2, y0 + 1.0, opts.cz + dr.offset);
        doorPositions.push(wp);

        // Swinging wooden/steel door leaf (single for standard doors, double leaves for wide bay doors!)
        if (dr.addLeaf) {
          const makeLeaf = (leafW: number, posX: number, posZ: number, baseRot: number, openSign: number) => {
            const pivot = new THREE.Group();
            const mat = dr.width > 2.4 ? pilasterMat : doorLeafMat;
            const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, doorH - 0.12, 0.09), mat);
            leaf.position.set(leafW / 2, (doorH - 0.12) / 2, 0);
            leaf.castShadow = true;
            pivot.add(leaf);
            const knob = new THREE.Mesh(
              new THREE.SphereGeometry(0.05, 8, 8),
              new THREE.MeshStandardMaterial({ color: 0xc9a24b, metalness: 0.9, roughness: 0.25 })
            );
            knob.position.set(leafW - 0.16, 1.05, 0.07);
            pivot.add(knob);
            pivot.position.set(posX, 0.12, posZ);
            const openRot = baseRot + Math.PI * 0.58 * openSign;
            pivot.rotation.y = openRot;
            bGroup.add(pivot);
            doorLeaves.push({
              pivot,
              closedRot: baseRot,
              openRot,
              isOpen: true,
              currentRot: openRot,
              worldPos: wp.clone(),
            });
          };

          if (dr.width <= 2.4) {
            const leafW = dr.width - 0.12;
            if (side === 'n') makeLeaf(leafW, dStart + 0.06, -opts.d / 2 + t / 2, 0, 1);
            else if (side === 's') makeLeaf(leafW, dStart + 0.06, opts.d / 2 - t / 2, 0, 1);
            else if (side === 'w') makeLeaf(leafW, -opts.w / 2 + t / 2, dStart + 0.06, -Math.PI / 2, 1);
            else makeLeaf(leafW, opts.w / 2 - t / 2, dStart + 0.06, -Math.PI / 2, 1);
          } else {
            // Double bay doors on big industrial & civic buildings!
            const halfW = (dr.width - 0.18) / 2;
            if (side === 'n') {
              makeLeaf(halfW, dStart + 0.06, -opts.d / 2 + t / 2, 0, 1);
              makeLeaf(halfW, dEnd - 0.06, -opts.d / 2 + t / 2, Math.PI, -1);
            } else if (side === 's') {
              makeLeaf(halfW, dStart + 0.06, opts.d / 2 - t / 2, 0, 1);
              makeLeaf(halfW, dEnd - 0.06, opts.d / 2 - t / 2, Math.PI, -1);
            } else if (side === 'w') {
              makeLeaf(halfW, -opts.w / 2 + t / 2, dStart + 0.06, -Math.PI / 2, 1);
              makeLeaf(halfW, -opts.w / 2 + t / 2, dEnd - 0.06, Math.PI / 2, -1);
            } else {
              makeLeaf(halfW, opts.w / 2 - t / 2, dStart + 0.06, -Math.PI / 2, 1);
              makeLeaf(halfW, opts.w / 2 - t / 2, dEnd - 0.06, Math.PI / 2, -1);
            }
          }
        }

        cursor = dEnd;
      }
      addWallSeg(cursor, wallLen / 2, 0, opts.h, true);
    };

    buildWallSide('n');
    buildWallSide('s');
    buildWallSide('w');
    buildWallSide('e');

    // Architectural corner pilasters & exterior rain downspouts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.46, opts.h + 0.12, 0.46), pilasterMat);
        pil.position.set(sx * (opts.w / 2 - 0.14), opts.h / 2, sz * (opts.d / 2 - 0.14));
        pil.castShadow = true;
        pil.receiveShadow = true;
        bGroup.add(pil);
      }
    }
    const gutterPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, opts.h, 8), pilasterMat);
    gutterPipe.position.set(opts.w / 2 + 0.04, opts.h / 2, opts.d / 2 - 0.25);
    bGroup.add(gutterPipe);

    // Recessed exterior framed windows with stone sills, mullions, and subtle interior glow
    const winGlassMat = new THREE.MeshStandardMaterial({
      color: 0x1e2c38,
      emissive: new THREE.Color(opts.lightColor ?? 0xffb35c),
      emissiveIntensity: opts.furniture === 'safehouse' ? 0.35 : 0.48,
      roughness: 0.14,
      metalness: 0.65,
    });
    const sillMat = new THREE.MeshStandardMaterial({ color: 0x565a5e, roughness: 0.85 });
    const addExteriorWindow = (side: 'w' | 'e' | 'n' | 's', offset: number, winW = 1.65, winH = 1.25) => {
      const sideDoors = opts.doors.filter((dr) => dr.side === side);
      for (const dr of sideDoors) {
        if (Math.abs(offset - dr.offset) < dr.width * 0.5 + winW * 0.5 + 0.55) return;
      }
      const wg = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.2, winH + 0.2, 0.16), doorFrameMat);
      wg.add(frame);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.06), winGlassMat);
      pane.position.z = 0.06;
      wg.add(pane);
      const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.06, winH, 0.09), doorFrameMat);
      mullV.position.z = 0.07;
      const mullH = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.06, 0.09), doorFrameMat);
      mullH.position.set(0, 0.06, 0.07);
      wg.add(mullV, mullH);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.34, 0.1, 0.28), sillMat);
      sill.position.set(0, -winH / 2 - 0.1, 0.06);
      wg.add(sill);

      const wy = Math.min(opts.h - 1.2, 1.95);
      if (side === 's') {
        wg.position.set(offset, wy, opts.d / 2 + 0.02);
      } else if (side === 'n') {
        wg.position.set(offset, wy, -opts.d / 2 - 0.02);
        wg.rotation.y = Math.PI;
      } else if (side === 'e') {
        wg.position.set(opts.w / 2 + 0.02, wy, offset);
        wg.rotation.y = Math.PI / 2;
      } else {
        wg.position.set(-opts.w / 2 - 0.02, wy, offset);
        wg.rotation.y = -Math.PI / 2;
      }
      bGroup.add(wg);
    };
    const wSpan = Math.max(2.2, opts.w * 0.28);
    const dSpan = Math.max(2.2, opts.d * 0.28);
    addExteriorWindow('n', -wSpan);
    addExteriorWindow('n', wSpan);
    addExteriorWindow('s', -wSpan);
    addExteriorWindow('s', wSpan);
    addExteriorWindow('w', -dSpan);
    addExteriorWindow('w', dSpan);
    addExteriorWindow('e', -dSpan);
    addExteriorWindow('e', dSpan);

    // Roof Group (fades out cleanly when player enters!)
    const roofGroup = new THREE.Group();
    const roofMaterials: THREE.MeshStandardMaterial[] = [];
    const roofMat = new THREE.MeshStandardMaterial({
      color: opts.roofColor,
      roughness: 0.82,
      metalness: 0.15,
      transparent: true,
      opacity: 1,
    });
    roofMaterials.push(roofMat);

    if (opts.pitchedRoof) {
      const rSlabL = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 1.4, 0.25, opts.d / 2 + 1.0), roofMat);
      rSlabL.position.set(0, opts.h + 0.72, -opts.d / 4 - 0.1);
      rSlabL.rotation.x = -0.34;
      rSlabL.castShadow = true;
      const rSlabR = rSlabL.clone();
      rSlabR.position.z = opts.d / 4 + 0.1;
      rSlabR.rotation.x = 0.34;
      roofGroup.add(rSlabL, rSlabR);
      // Stone chimney stack on cabin roof
      const chimMat = new THREE.MeshStandardMaterial({ color: 0x454442, roughness: 0.92, transparent: true, opacity: 1 });
      roofMaterials.push(chimMat);
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.9, 0.95), chimMat);
      chim.position.set(-opts.w * 0.28, opts.h + 1.65, -opts.d * 0.2);
      roofGroup.add(chim);
    } else {
      const flatRoof = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.6, 0.32, opts.d + 0.6), roofMat);
      flatRoof.position.y = opts.h + 0.16;
      flatRoof.castShadow = true;
      roofGroup.add(flatRoof);
      // Parapet trim all around
      const trimMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.7, transparent: true, opacity: 1 });
      roofMaterials.push(trimMat);
      for (const sz of [-1, 1]) {
        const lip = new THREE.Mesh(new THREE.BoxGeometry(opts.w + 0.8, 0.48, 0.32), trimMat);
        lip.position.set(0, opts.h + 0.42, sz * (opts.d / 2 + 0.15));
        roofGroup.add(lip);
      }
      for (const sx of [-1, 1]) {
        const lip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, opts.d + 0.8), trimMat);
        lip.position.set(sx * (opts.w / 2 + 0.15), opts.h + 0.42, 0);
        roofGroup.add(lip);
      }
      // Rooftop HVAC units & vent stacks
      const hvacMat = new THREE.MeshStandardMaterial({ color: 0x4e555b, metalness: 0.45, roughness: 0.55, transparent: true, opacity: 1 });
      roofMaterials.push(hvacMat);
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.95, 1.7), hvacMat);
      hvac.position.set(-opts.w * 0.22, opts.h + 0.76, -opts.d * 0.18);
      hvac.castShadow = true;
      roofGroup.add(hvac);
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.1, 10), hvacMat);
      vent.position.set(opts.w * 0.25, opts.h + 0.82, opts.d * 0.2);
      roofGroup.add(vent);
    }
    bGroup.add(roofGroup);

    // Register interior warm light in virtual light pool (culled to nearest 3 hardware PointLights!)
    virtualLights.push({
      x: opts.cx,
      y: opts.h - 0.55,
      z: opts.cz,
      color: opts.lightColor ?? 0xffb35c,
      baseIntensity: opts.lightIntensity ?? 18,
      distance: Math.max(opts.w, opts.d) * 1.55,
      decay: 1.6,
      phase: rng() * Math.PI * 2,
      flicker: opts.furniture === 'warehouse' || opts.furniture === 'cabin',
    });

    // Interior Furniture & Contraband Props (adds life & cover)
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x6b5031, roughness: 0.88 });
    const metalCrateMat = new THREE.MeshStandardMaterial({ color: 0x374147, roughness: 0.45, metalness: 0.55 });
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x453122, roughness: 0.8 });

    const addBoxProp = (lx: number, lz: number, pw: number, ph: number, pd: number, mat: THREE.Material, cover = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), mat);
      m.position.set(lx, 0.14 + ph / 2, lz);
      m.castShadow = true;
      m.receiveShadow = true;
      bGroup.add(m);
      if (cover) {
        colliders.push({
          minX: opts.cx + lx - pw / 2,
          maxX: opts.cx + lx + pw / 2,
          minZ: opts.cz + lz - pd / 2,
          maxZ: opts.cz + lz + pd / 2,
          minY: y0,
          maxY: y0 + 0.14 + ph,
          isCover: true,
        });
      }
    };

    // Hanging industrial caged bulb fixture
    const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 6), doorFrameMat);
    lampCord.position.set(0, opts.h - 0.28, 0);
    bGroup.add(lampCord);
    const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.2, 10, 1, true), doorFrameMat);
    lampShade.position.set(0, opts.h - 0.56, 0);
    bGroup.add(lampShade);
    const lampBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({
        color: opts.lightColor ?? 0xffc873,
        emissive: new THREE.Color(opts.lightColor ?? 0xffa63d),
        emissiveIntensity: 2.0,
      })
    );
    lampBulb.position.set(0, opts.h - 0.64, 0);
    bGroup.add(lampBulb);

    const addShelfRack = (lx: number, lz: number, rotY = 0) => {
      const rack = new THREE.Group();
      for (const px of [-0.9, 0.9]) {
        for (const pz of [-0.26, 0.26]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.2, 0.06), metalCrateMat);
          post.position.set(px, 1.1, pz);
          rack.add(post);
        }
      }
      for (const sy of [0.42, 1.15, 1.88]) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.62), metalCrateMat);
        shelf.position.y = sy;
        rack.add(shelf);
      }
      const box1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.36, 0.42), crateMat);
      box1.position.set(-0.45, 0.63, 0);
      const box2 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 0.4), new THREE.MeshStandardMaterial({ color: 0x262f35, roughness: 0.4, metalness: 0.65 }));
      box2.position.set(0.35, 1.32, 0);
      rack.add(box1, box2);
      rack.position.set(lx, 0.14, lz);
      rack.rotation.y = rotY;
      bGroup.add(rack);
    };

    if (opts.furniture === 'cabin') {
      // Contraband table + weapon crates + shelving inside forest hideout
      addBoxProp(-2.2, -1.8, 2.2, 0.82, 1.1, tableMat);
      addBoxProp(-3.8, 2.2, 1.1, 0.9, 1.1, crateMat);
      addBoxProp(-2.6, 2.5, 0.95, 0.72, 0.95, metalCrateMat);
      addBoxProp(2.5, -2.8, 1.4, 1.0, 1.0, crateMat);
      addShelfRack(-4.5, -1.2, Math.PI / 2);
      // Glowing map lamp on table + gun case
      const lamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 0.28, 10),
        new THREE.MeshStandardMaterial({ color: 0xffc873, emissive: 0xffa63d, emissiveIntensity: 1.8 })
      );
      lamp.position.set(-2.2, 1.12, -1.8);
      bGroup.add(lamp);
      const gCase = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.14, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.5, metalness: 0.55 })
      );
      gCase.position.set(-2.7, 1.03, -1.65);
      bGroup.add(gCase);
      // Front porch deck + railings + step
      const porch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 5.0), opts.floorMat);
      porch.position.set(opts.w / 2 + 1.25, 0.08, 0);
      porch.receiveShadow = true;
      bGroup.add(porch);
      for (const rz of [-2.35, 2.35]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.08), tableMat);
        rail.position.set(opts.w / 2 + 1.25, 0.96, rz);
        bGroup.add(rail);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.96, 0.12), tableMat);
        post.position.set(opts.w / 2 + 2.4, 0.48, rz);
        bGroup.add(post);
      }
      const porchLamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xffcc78, emissive: 0xff9f38, emissiveIntensity: 2.2 })
      );
      porchLamp.position.set(opts.w / 2 + 0.18, 2.45, 1.35);
      bGroup.add(porchLamp);
    } else if (opts.furniture === 'diner') {
      addBoxProp(0, -3.5, 5.2, 1.05, 1.2, tableMat);
      addBoxProp(-3.8, 1.8, 1.4, 0.78, 1.1, tableMat);
      addBoxProp(3.6, 1.8, 1.4, 0.78, 1.1, tableMat);
      addShelfRack(3.2, -4.6, 0);
      // Exterior diner awning + painted weathered signage
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.22, opts.d - 1.8),
        new THREE.MeshStandardMaterial({ color: 0x8d2b24, roughness: 0.7 })
      );
      awning.position.set(-opts.w / 2 - 0.7, 2.95, 0);
      awning.rotation.z = 0.22;
      awning.castShadow = true;
      bGroup.add(awning);
      const signMat = new THREE.MeshStandardMaterial({
        map: textures.dinerSign,
        emissiveMap: textures.dinerSign,
        emissive: new THREE.Color(0xffb56b),
        emissiveIntensity: 0.65,
        roughness: 0.45,
      });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 5.2), signMat);
      sign.position.set(-opts.w / 2 - 0.18, 3.85, 0);
      bGroup.add(sign);
    } else if (opts.furniture === 'safehouse') {
      addBoxProp(2.8, -2.2, 2.0, 0.82, 1.0, tableMat);
      addBoxProp(-2.5, 2.4, 1.8, 0.72, 1.1, metalCrateMat);
      addBoxProp(2.8, 2.5, 1.2, 0.88, 1.2, crateMat);
      addShelfRack(-3.4, -3.6, 0);
    } else if (opts.furniture === 'warehouse') {
      // Tactical stacks of illegal weapon & supply crates inside Dealer Meet Warehouse
      addBoxProp(-5.2, -4.6, 2.1, 1.45, 2.1, crateMat);
      addBoxProp(-3.0, -5.0, 1.5, 1.1, 1.5, metalCrateMat);
      addBoxProp(4.5, -3.2, 2.4, 1.55, 1.8, crateMat);
      addBoxProp(5.2, 3.0, 2.0, 1.3, 2.2, crateMat);
      addBoxProp(-0.5, 1.8, 1.8, 1.05, 1.2, metalCrateMat);
      addBoxProp(-5.0, 4.2, 1.6, 1.0, 1.6, crateMat);
      addShelfRack(-1.0, -6.5, 0);
      addShelfRack(2.8, -6.5, 0);
      addShelfRack(6.8, -0.5, Math.PI / 2);
      // Exchange table with silver briefcase
      addBoxProp(0.2, -0.8, 2.4, 0.84, 1.15, tableMat);
      const caseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.14, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xaab2ba, metalness: 0.82, roughness: 0.24 })
      );
      caseMesh.position.set(0.2, 1.05, -0.8);
      bGroup.add(caseMesh);
      // Weathered painted industrial sign above west bay door
      const dSignMat = new THREE.MeshStandardMaterial({
        map: textures.depotSign,
        emissiveMap: textures.depotSign,
        emissive: new THREE.Color(0xffc070),
        emissiveIntensity: 0.22,
        roughness: 0.55,
      });
      const dSign = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 5.6), dSignMat);
      dSign.position.set(-opts.w / 2 - 0.12, 3.85, 0);
      bGroup.add(dSign);
    }

    minimapRects.push({
      x: opts.cx,
      z: opts.cz,
      w: opts.w,
      d: opts.d,
      kind: 'enterable',
    });

    buildings.push({
      id: opts.id,
      name: opts.name,
      bounds: {
        minX: opts.cx - opts.w / 2,
        maxX: opts.cx + opts.w / 2,
        minZ: opts.cz - opts.d / 2,
        maxZ: opts.cz + opts.d / 2,
      },
      roofGroup,
      roofMaterials,
      floorY,
      doorPositions,
      doorLeaves,
    });
  }

  const brickMat = new THREE.MeshStandardMaterial({
    map: textures.brickWall,
    normalMap: textures.brickNormal,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughness: 0.86,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteWall,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.88,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    map: textures.woodCabin,
    normalMap: textures.woodCabinNormal,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughness: 0.84,
  });
  const metalWallMat = new THREE.MeshStandardMaterial({
    map: textures.corrugatedMetal,
    normalMap: textures.corrugatedNormal,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughness: 0.44,
    metalness: 0.72,
  });
  const woodFloorMat = new THREE.MeshStandardMaterial({ map: textures.woodFloor, roughness: 0.85 });
  const concreteFloorMat = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.9 });

  // Building 1: Forest Syndicate Hideout Cabin (Enterable)
  createEnterableBuilding({
    id: 'cabin',
    name: 'Forest Hideout Cabin',
    cx: -68,
    cz: -28,
    w: 11,
    d: 9,
    h: 3.9,
    wallMat: cabinMat,
    floorMat: woodFloorMat,
    roofColor: 0x2a211b,
    pitchedRoof: true,
    doors: [
      { side: 'e', offset: 0, width: 2.0, addLeaf: true },
      { side: 's', offset: 1.5, width: 1.9, addLeaf: true },
    ],
    lightColor: 0xffa64a,
    lightIntensity: 20,
    furniture: 'cabin',
  });

  // Building 2: Harbor Corner Diner (Enterable)
  createEnterableBuilding({
    id: 'diner',
    name: 'Harbor Corner Diner',
    cx: 38,
    cz: -26,
    w: 12,
    d: 11,
    h: 4.3,
    wallMat: brickMat,
    floorMat: concreteFloorMat,
    roofColor: 0x2c3035,
    doors: [
      { side: 'w', offset: 1.0, width: 2.2, addLeaf: true },
      { side: 's', offset: -1.2, width: 2.0, addLeaf: true },
    ],
    lightColor: 0xffcf88,
    lightIntensity: 24,
    furniture: 'diner',
  });

  // Building 3: Downtown Safe House (Enterable)
  createEnterableBuilding({
    id: 'safehouse',
    name: 'Downtown Safe House',
    cx: 38,
    cz: 20,
    w: 11,
    d: 10,
    h: 4.2,
    wallMat: concreteMat,
    floorMat: woodFloorMat,
    roofColor: 0x262a2e,
    doors: [
      { side: 'w', offset: 0, width: 2.0, addLeaf: true },
      { side: 'n', offset: -1.0, width: 2.0, addLeaf: true },
    ],
    lightColor: 0xaed2ff,
    lightIntensity: 19,
    furniture: 'safehouse',
  });

  // Building 4: Syndicate Warehouse Dealer Depot (Final Exchange Zone - Enterable!)
  createEnterableBuilding({
    id: 'warehouse',
    name: 'Syndicate Depot',
    cx: 82,
    cz: -26,
    w: 16,
    d: 15,
    h: 5.1,
    wallMat: metalWallMat,
    floorMat: concreteFloorMat,
    roofColor: 0x1f252b,
    doors: [
      { side: 'w', offset: 0, width: 4.0, addLeaf: true },
      { side: 's', offset: -1.5, width: 3.8, addLeaf: true },
      { side: 'n', offset: 2.5, width: 2.2, addLeaf: true },
    ],
    lightColor: 0xffb35c,
    lightIntensity: 32,
    furniture: 'warehouse',
  });

  // Building 5: Mercer Trade Tower Lobby (Big Enterable City Building with 3 Doors!)
  createEnterableBuilding({
    id: 'mercer_tower',
    name: 'Mercer Trade Tower',
    cx: 82,
    cz: 18,
    w: 16,
    d: 14,
    h: 5.4,
    wallMat: concreteMat,
    floorMat: concreteFloorMat,
    roofColor: 0x222831,
    doors: [
      { side: 'w', offset: 0, width: 3.2, addLeaf: true },
      { side: 'n', offset: -1.5, width: 2.2, addLeaf: true },
      { side: 's', offset: 1.5, width: 2.2, addLeaf: true },
    ],
    lightColor: 0xc2dfff,
    lightIntensity: 26,
    furniture: 'safehouse',
  });

  // Building 6: Northbridge Grand Hall (Big Enterable City Building with Double Doors!)
  createEnterableBuilding({
    id: 'grand_hall',
    name: 'Northbridge Grand Hall',
    cx: 38,
    cz: 56,
    w: 16,
    d: 12,
    h: 5.1,
    wallMat: brickMat,
    floorMat: woodFloorMat,
    roofColor: 0x2b2421,
    doors: [
      { side: 'n', offset: 0, width: 3.4, addLeaf: true },
      { side: 'w', offset: -0.5, width: 2.2, addLeaf: true },
      { side: 'e', offset: 0.5, width: 2.2, addLeaf: true },
    ],
    lightColor: 0xffd093,
    lightIntensity: 24,
    furniture: 'diner',
  });

  // =========================================================================
  // 5. CITY SKYLINE & NON-ENTERABLE BACKDROP BUILDINGS
  // =========================================================================
  const skylineMat = new THREE.MeshStandardMaterial({
    map: textures.windowFacade,
    emissiveMap: textures.windowFacade,
    emissive: new THREE.Color(0xffe0b0),
    emissiveIntensity: 0.45,
    roughness: 0.55,
    metalness: 0.35,
  });
  const skylineDefs = [
    { x: 112, z: -26, w: 18, d: 18, h: 32 },
    { x: 114, z: 12, w: 15, d: 14, h: 24 },
    { x: 86, z: 62, w: 18, d: 15, h: 28 },
    { x: 42, z: -76, w: 18, d: 14, h: 26 },
    { x: 84, z: -78, w: 20, d: 14, h: 34 },
    { x: 116, z: -64, w: 16, d: 16, h: 38 },
    { x: 116, z: 54, w: 16, d: 18, h: 29 },
    // Extended Far-East Industrial & Downtown Skyline
    { x: 158, z: -34, w: 20, d: 18, h: 36 },
    { x: 160, z: 22, w: 18, d: 20, h: 30 },
    { x: 156, z: 78, w: 18, d: 18, h: 24 },
  ];
  for (const b of skylineDefs) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), skylineMat);
    m.position.set(b.x, b.h / 2, b.z);
    m.castShadow = !isSoftwareGl;
    m.receiveShadow = true;
    group.add(m);
    const roofCap = new THREE.Mesh(
      new THREE.BoxGeometry(b.w + 0.5, 0.7, b.d + 0.5),
      new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.8 })
    );
    roofCap.position.set(b.x, b.h + 0.35, b.z);
    group.add(roofCap);
    colliders.push({
      minX: b.x - b.w / 2,
      maxX: b.x + b.w / 2,
      minZ: b.z - b.d / 2,
      maxZ: b.z + b.d / 2,
      minY: 0,
      maxY: b.h,
      isWall: true,
    });
    minimapRects.push({ x: b.x, z: b.z, w: b.w, d: b.d, kind: 'building' });
  }

  // =========================================================================
  // 5B. SUB-LEVEL 04 UNDERGROUND SYNDICATE BUNKER & DRIVABLE VEHICLE RAMP
  // =========================================================================
  {
    const bMinX = BUNKER_BOUNDS.minX;
    const bMaxX = BUNKER_BOUNDS.maxX;
    const bMinZ = BUNKER_BOUNDS.minZ;
    const bMaxZ = BUNKER_BOUNDS.maxZ;
    const bw = bMaxX - bMinX;
    const bd = bMaxZ - bMinZ;
    const bcx = (bMinX + bMaxX) / 2;
    const bcz = (bMinZ + bMaxZ) / 2;
    const fy = BUNKER_BOUNDS.floorY; // -6.8m
    const cy = BUNKER_BOUNDS.ceilingY; // -0.25m
    const wallH = cy - fy;

    const rMinX = RAMP_BOUNDS.minX;
    const rMaxX = RAMP_BOUNDS.maxX;
    const rMinZ = RAMP_BOUNDS.minZ;
    const rMaxZ = RAMP_BOUNDS.maxZ;
    const rw = rMaxX - rMinX;
    const rLen = rMaxZ - rMinZ;
    const rcx = (rMinX + rMaxX) / 2;

    const bFloorMat = new THREE.MeshStandardMaterial({
      map: textures.bunkerFloor,
      roughness: 0.62,
      metalness: 0.16,
    });
    const bWallMat = new THREE.MeshStandardMaterial({
      map: textures.concreteWall,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: 0x626a73,
      roughness: 0.84,
      metalness: 0.08,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: textures.hazardStripe,
      roughness: 0.6,
      metalness: 0.12,
    });
    const steelBeamMat = new THREE.MeshStandardMaterial({
      color: 0x262c34,
      roughness: 0.45,
      metalness: 0.78,
    });
    const tubeLightMat = new THREE.MeshBasicMaterial({ color: 0xffe4b2 });
    const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });

    // 1. Sloped Drivable Asphalt Ramp from Surface (z=58, y=0) to Bunker Floor (z=92, y=-6.8)
    const slopeLen = Math.hypot(rLen, Math.abs(fy));
    const slopeAngle = Math.atan2(Math.abs(fy), rLen);
    const rampDeck = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.6, 0.35, slopeLen + 0.8), asphaltMat);
    rampDeck.position.set(rcx, fy * 0.5 - 0.12, (rMinZ + rMaxZ) / 2);
    rampDeck.rotation.x = slopeAngle;
    rampDeck.receiveShadow = true;
    group.add(rampDeck);

    // Ramp center dashed yellow line
    for (let i = 0; i < 6; i++) {
      const f = (i + 0.5) / 6;
      const lz = rMinZ + f * rLen;
      const ly = fy * f + 0.05;
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 2.2), yellowLineMat);
      dash.position.set(rcx, ly, lz);
      dash.rotation.x = slopeAngle;
      group.add(dash);
    }

    // Ramp retaining concrete walls & hazard curbs
    for (const side of [-1, 1]) {
      const rx = rcx + side * (rw / 2 + 0.45);
      const rWall = new THREE.Mesh(new THREE.BoxGeometry(0.9, Math.abs(fy) + 1.2, rLen + 0.8), bWallMat);
      rWall.position.set(rx, fy * 0.5 + 0.2, (rMinZ + rMaxZ) / 2);
      rWall.receiveShadow = true;
      group.add(rWall);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.42, rLen), hazardMat);
      curb.position.set(rx, 0.62, (rMinZ + rMaxZ) / 2);
      group.add(curb);
      colliders.push({
        minX: rx - 0.5,
        maxX: rx + 0.5,
        minZ: rMinZ,
        maxZ: rMaxZ,
        minY: fy - 0.5,
        maxY: 1.5,
        isWall: true,
        isCover: true,
      });
    }

    // Overhead Entry Portal Arch & Illuminated Sign at z = 60 (visible from street!)
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.85, 4.6, 0.85), steelBeamMat);
      post.position.set(rcx + side * (rw / 2 + 0.45), 2.3, rMinZ + 0.8);
      post.castShadow = true;
      group.add(post);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), redBeaconMat);
      beacon.position.set(rcx + side * (rw / 2 + 0.45), 4.75, rMinZ + 0.8);
      group.add(beacon);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(rw + 2.2, 1.35, 0.9), steelBeamMat);
    header.position.set(rcx, 4.05, rMinZ + 0.8);
    group.add(header);
    const portalSign = new THREE.Mesh(
      new THREE.BoxGeometry(rw + 0.4, 1.15, 0.14),
      new THREE.MeshStandardMaterial({
        map: textures.bunkerSign,
        emissiveMap: textures.bunkerSign,
        emissive: new THREE.Color(0xfacc15),
        emissiveIntensity: 0.65,
        roughness: 0.4,
      })
    );
    portalSign.position.set(rcx, 4.05, rMinZ + 0.25);
    group.add(portalSign);

    // 2. Underground Concrete Hall Floor & Walkable Surface Roof Plaza Deck
    const bFloor = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.4, bd), bFloorMat);
    bFloor.position.set(bcx, fy - 0.2, bcz);
    bFloor.receiveShadow = true;
    group.add(bFloor);

    // Solid roof slab doubles as surface lot directly OVER the underground bunker!
    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(bw + 1.0, 0.42, bd + 1.0), sidewalkMat);
    roofSlab.position.set(bcx, -0.18, bcz);
    roofSlab.receiveShadow = true;
    group.add(roofSlab);

    // Painted underground parking bay lines
    for (let px = bMinX + 10; px < bMaxX - 10; px += 8) {
      const bay = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 6.2), whiteLineMat);
      bay.rotation.x = -Math.PI / 2;
      bay.position.set(px, fy + 0.03, bMaxZ - 7);
      group.add(bay);
    }

    // Bunker Perimeter Concrete Walls (north wall split open around ramp portal x=[54.5, 65.5])
    const addBWall = (wx: number, wz: number, w: number, d: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, wallH + 0.4, d), bWallMat);
      m.position.set(wx, fy + wallH / 2, wz);
      m.receiveShadow = true;
      group.add(m);
      colliders.push({
        minX: wx - w / 2,
        maxX: wx + w / 2,
        minZ: wz - d / 2,
        maxZ: wz + d / 2,
        minY: fy - 0.5,
        maxY: cy,
        isWall: true,
        isCover: true,
      });
    };
    addBWall(bcx, bMaxZ + 0.4, bw + 1.6, 0.85); // South wall
    addBWall(bMinX - 0.4, bcz, 0.85, bd + 1.6); // West wall
    addBWall(bMaxX + 0.4, bcz, 0.85, bd + 1.6); // East wall
    // North wall left & right of ramp portal
    const nLeftW = rMinX - bMinX;
    addBWall(bMinX + nLeftW / 2, bMinZ - 0.4, nLeftW, 0.85);
    const nRightW = bMaxX - rMaxX;
    addBWall(rMaxX + nRightW / 2, bMinZ - 0.4, nRightW, 0.85);

    // Steel ceiling I-beam girders & hanging industrial tube lights
    for (let gz = bMinZ + 10; gz <= bMaxZ - 8; gz += 12) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.55, 0.45), steelBeamMat);
      beam.position.set(bcx, cy - 0.45, gz);
      group.add(beam);
      for (let lx = bMinX + 12; lx <= bMaxX - 12; lx += 22) {
        const tube = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.28), tubeLightMat);
        tube.position.set(lx, cy - 0.78, gz);
        group.add(tube);
        virtualLights.push({
          x: lx,
          y: cy - 1.1,
          z: gz,
          color: 0xffd28a,
          baseIntensity: 28,
          distance: 32,
          decay: 1.45,
          phase: (lx + gz) * 0.1,
          flicker: gz === bMinZ + 22 && lx === bMinX + 34,
        });
      }
    }

    // 8 Reinforced Concrete Support Pillars with Hazard Bases (genuine cover!)
    for (const px of [48, 72, 92, 104]) {
      for (const pz of [106, 126]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(1.85, wallH, 1.85), bWallMat);
        pil.position.set(px, fy + wallH / 2, pz);
        pil.castShadow = !isSoftwareGl;
        pil.receiveShadow = true;
        group.add(pil);
        const baseBand = new THREE.Mesh(new THREE.BoxGeometry(1.94, 1.0, 1.94), hazardMat);
        baseBand.position.set(px, fy + 0.5, pz);
        group.add(baseBand);
        colliders.push({
          minX: px - 0.96,
          maxX: px + 0.96,
          minZ: pz - 0.96,
          maxZ: pz + 0.96,
          minY: fy - 0.2,
          maxY: cy,
          isWall: true,
          isCover: true,
        });
      }
    }

    // Underground Syndicate Supply Crates & Cover Barricades
    const bCrateMat = new THREE.MeshStandardMaterial({ color: 0x4b422d, roughness: 0.88 });
    const bDrumMat = new THREE.MeshStandardMaterial({ color: 0x7a2b20, roughness: 0.45, metalness: 0.5 });
    for (const [cx, cz, cw, cd, ch] of [
      [82, 114, 2.8, 1.4, 1.25],
      [96, 118, 2.2, 2.0, 1.45],
      [64, 118, 2.4, 1.2, 1.1],
      [54, 128, 2.6, 1.4, 1.3],
      [100, 132, 3.0, 1.4, 1.4],
    ]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), bCrateMat);
      crate.position.set(cx, fy + ch / 2, cz);
      crate.castShadow = true;
      crate.receiveShadow = true;
      group.add(crate);
      colliders.push({
        minX: cx - cw / 2,
        maxX: cx + cw / 2,
        minZ: cz - cd / 2,
        maxZ: cz + cd / 2,
        minY: fy,
        maxY: fy + ch,
        isCover: true,
      });
    }
    for (const [dx, dz] of [
      [78, 104],
      [79.2, 104.8],
      [98, 108],
      [42, 102],
    ]) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 10), bDrumMat);
      drum.position.set(dx, fy + 0.525, dz);
      drum.castShadow = true;
      group.add(drum);
      colliders.push({
        minX: dx - 0.38,
        maxX: dx + 0.38,
        minZ: dz - 0.38,
        maxZ: dz + 0.38,
        minY: fy,
        maxY: fy + 1.05,
        isCover: true,
      });
    }

    // Surface skylight vents & perimeter safety bollards marking the underground garage overhead
    for (let bx = bMinX + 4; bx <= bMaxX - 4; bx += 16) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.55, 2.0), steelBeamMat);
      vent.position.set(bx, 0.32, bMaxZ - 2.5);
      group.add(vent);
    }

    minimapRects.push({ x: rcx, z: (rMinZ + rMaxZ) / 2, w: rw, d: rLen, kind: 'underground' });
    minimapRects.push({ x: bcx, z: bcz, w: bw, d: bd, kind: 'underground' });
  }

  // =========================================================================
  // 6. DRIVABLE VEHICLES, STREETLAMPS, HYDRANTS, DUMPSTERS
  // =========================================================================
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.92 });
  const glassCarMat = new THREE.MeshStandardMaterial({ color: 0x1f2d38, roughness: 0.14, metalness: 0.85 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xaab4bd, roughness: 0.2, metalness: 0.9 });
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff0c4, emissive: 0xffd573, emissiveIntensity: 1.5 });
  const coneGeo = new THREE.ConeGeometry(2.6, 13, 12, 1, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, 6.5);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffe4a8,
    transparent: true,
    opacity: 0.11,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const spawnCar = (
    id: string,
    name: string,
    cx: number,
    cz: number,
    rotY: number,
    bodyHex: number,
    isSuv: boolean,
    spawnY?: number
  ) => {
    const car = new THREE.Group();
    const bodyGroup = new THREE.Group();
    car.add(bodyGroup);
    const len = isSuv ? 4.8 : 4.4;
    const width = isSuv ? 2.02 : 1.88;
    const bodyMat = new THREE.MeshStandardMaterial({
      color: bodyHex,
      roughness: 0.2,
      metalness: 0.82,
    });
    const brakeMat = new THREE.MeshStandardMaterial({
      color: 0xd9362b,
      emissive: 0xc22219,
      emissiveIntensity: 1.15,
    });

    // Sculpted aerodynamic side-profile extruded with bevels (no stacked boxes!)
    const prof = new THREE.Shape();
    const hl = len / 2;
    prof.moveTo(-hl, 0.34);
    prof.lineTo(-hl, 0.78);
    prof.lineTo(-hl + 0.35, 0.94);
    if (isSuv) {
      prof.lineTo(-hl + 0.5, 1.62);
      prof.lineTo(0.45, 1.64);
      prof.lineTo(1.15, 1.02);
    } else {
      prof.lineTo(-hl + 0.95, 0.98);
      prof.lineTo(-0.78, 1.44);
      prof.lineTo(0.32, 1.46);
      prof.lineTo(1.05, 0.96);
    }
    prof.lineTo(hl - 0.18, 0.82);
    prof.lineTo(hl, 0.62);
    prof.lineTo(hl, 0.34);
    prof.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(prof, {
      depth: width - 0.18,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.07,
      bevelSegments: 3,
    });
    bodyGeo.center();
    bodyGeo.rotateY(-Math.PI / 2);
    const chassis = new THREE.Mesh(bodyGeo, bodyMat);
    chassis.position.y = isSuv ? 0.99 : 0.9;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    bodyGroup.add(chassis);

    // Side dark reflective window band & mirrors
    const winH = isSuv ? 0.44 : 0.36;
    const winL = isSuv ? len * 0.54 : len * 0.42;
    const glassBand = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.02, winH, winL),
      glassCarMat
    );
    glassBand.position.set(0, isSuv ? 1.32 : 1.18, isSuv ? -0.18 : -0.1);
    bodyGroup.add(glassBand);

    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), bodyMat);
      mirror.position.set(side * (width / 2 + 0.08), 1.0, 0.7);
      bodyGroup.add(mirror);
    }

    // Articulated Steerable & Spinning Wheels!
    const wheels: THREE.Object3D[] = [];
    const frontPivots: THREE.Group[] = [];
    const wheelZPositions = [-len / 2 + 0.85, len / 2 - 0.85];
    for (const wz of wheelZPositions) {
      const isFront = wz > 0;
      for (const wx of [-width / 2 + 0.04, width / 2 - 0.04]) {
        const steerPivot = new THREE.Group();
        steerPivot.position.set(wx, 0.37, wz);
        const spinPivot = new THREE.Group();
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.26, 14), tireMat);
        w.rotation.z = Math.PI / 2;
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 12), chromeMat);
        rim.rotation.z = Math.PI / 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.36), bodyMat);
        spinPivot.add(w, rim, spoke);
        steerPivot.add(spinPivot);
        car.add(steerPivot);
        wheels.push(spinPivot);
        if (isFront) frontPivots.push(steerPivot);
      }
    }

    // Glowing headlights, taillights & subtle headlight light-cones
    const headlightCones: THREE.Mesh[] = [];
    for (const lx of [-width / 2 + 0.36, width / 2 - 0.36]) {
      const hlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), headlightMat);
      hlMesh.position.set(lx, 0.68, len / 2 + 0.03);
      bodyGroup.add(hlMesh);
      const tlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.08), brakeMat);
      tlMesh.position.set(lx, 0.72, -len / 2 - 0.03);
      bodyGroup.add(tlMesh);
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(lx, 0.56, len / 2 + 0.06);
      cone.rotation.x = 0.06;
      cone.visible = false;
      bodyGroup.add(cone);
      headlightCones.push(cone);
    }

    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.06), tireMat);
    grille.position.set(0, 0.54, len / 2 + 0.04);
    bodyGroup.add(grille);

    // 4 Glowing anti-gravity hover thruster cones for Fly Mode (hidden on ground!)
    const thrusters: THREE.Mesh[] = [];
    const thrusterGeo = new THREE.ConeGeometry(0.34, 0.95, 12, 1, true);
    const thrusterMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const tx = width * 0.42;
    const tz = len * 0.34;
    for (const [hx, hz] of [
      [-tx, tz],
      [tx, tz],
      [-tx, -tz],
      [tx, -tz],
    ]) {
      const th = new THREE.Mesh(thrusterGeo, thrusterMat);
      th.position.set(hx, -0.22, hz);
      th.rotation.x = Math.PI; // cone points down!
      th.visible = false;
      bodyGroup.add(th);
      thrusters.push(th);
    }

    const startY = spawnY !== undefined ? spawnY : groundHeightAt(cx, cz);
    car.position.set(cx, startY, cz);
    car.rotation.y = rotY;
    group.add(car);

    const cos = Math.abs(Math.cos(rotY));
    const hw = cos > 0.5 ? width / 2 : len / 2;
    const hd = cos > 0.5 ? len / 2 : width / 2;
    const collider: ColliderBox = {
      minX: cx - hw,
      maxX: cx + hw,
      minZ: cz - hd,
      maxZ: cz + hd,
      minY: startY,
      maxY: startY + 1.8,
      isCover: true,
    };
    colliders.push(collider);

    vehicles.push({
      id,
      name,
      root: car,
      bodyGroup,
      wheels,
      frontPivots,
      brakeMats: [brakeMat],
      headlightCones,
      bodyMat,
      originalBodyColor: bodyHex,
      thrusters,
      pos: new THREE.Vector3(cx, startY, cz),
      yaw: rotY,
      speed: 0,
      steerAngle: 0,
      halfWidth: width / 2,
      halfLength: len / 2,
      isSuv,
      maxSpeed: isSuv ? 26 : 31,
      accel: isSuv ? 15 : 19,
      occupied: false,
      collider,
    });
  };

  spawnCar('car_start', 'Trail Scout 4x4', -22.5, 0, Math.PI * 0.5, 0x3b4d3e, true); // Right beside Level 1 trail spawn!
  spawnCar('car_bridge', 'Interceptor Sedan', 12.5, 4.5, Math.PI * 0.5, 0x243b55, false); // Right near Level 2 / city start!
  spawnCar('car_ave', 'City Patrol Sedan', 14.5, -18, 0, 0x243447, false);
  spawnCar('car_suv_south', 'Tactical SUV', 21.5, 22, Math.PI, 0x3a3e42, true);
  spawnCar('car_syndicate', 'Syndicate SUV', 63.2, -14, Math.PI * 0.96, 0x181b1f, true);
  spawnCar('car_red', 'Crimson Coupe', 69.5, -42, Math.PI * 0.5, 0x6b201c, false);
  spawnCar('car_green', 'Ranger Sedan', 44, 39.2, Math.PI / 2, 0x294436, false);
  spawnCar('car_forest', 'Trail 4x4 SUV', -46, -24, 0.4, 0x2d3338, true);
  spawnCar('car_highway', 'East Highway Interceptor', 131, -18, 0, 0x454e58, false);
  // Parked getaway SUV inside Sub-Level 04 Underground Bunker!
  spawnCar('car_bunker', 'Armored Bunker SUV', 46, 114, -Math.PI * 0.35, 0x1e262e, true, BUNKER_BOUNDS.floorY);

  // Streetlamps casting warm twilight pools
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x252a30, metalness: 0.75, roughness: 0.4 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe4ad, emissive: 0xffb347, emissiveIntensity: 2.2 });
  const lampCoords: [number, number, number][] = [
    [11, -24, 1],
    [11, 14, 1],
    [25, -4, -1],
    [25, 30, -1],
    [53, -38, 1],
    [53, 8, 1],
    [66, -12, -1],
    [72, -39, 0],
    [32, 42, -1],
  ];
  lampCoords.forEach(([lx, lz, dir], idx) => {
    const lamp = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 6.2, 8), poleMat);
    pole.position.y = 3.1;
    lamp.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), poleMat);
    arm.position.set(dir * 0.68, 6.1, 0);
    lamp.add(arm);
    const globe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.28), bulbMat);
    globe.position.set(dir * 1.28, 5.95, 0);
    lamp.add(globe);
    lamp.position.set(lx, 0.04, lz);
    group.add(lamp);
    // Register warm sodium streetlamp in virtual light pool (zero shader bloat!)
    if (idx % 2 === 0 || idx === 6) {
      virtualLights.push({
        x: lx + dir * 1.28,
        y: 5.5,
        z: lz,
        color: 0xffb45c,
        baseIntensity: 26,
        distance: 26,
        decay: 1.5,
        phase: idx * 1.1,
        flicker: false,
      });
    }
  });

  // Campfire in forest clearing (-42, 6)
  const campfirePos = new THREE.Vector3(-42, groundHeightAt(-42, 6), 6);
  const fireGroup = new THREE.Group();
  fireGroup.position.copy(campfirePos);
  for (let i = 0; i < 6; i++) {
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.12, 1.15, 7),
      new THREE.MeshStandardMaterial({ color: 0x3b2617, roughness: 0.95 })
    );
    log.rotation.z = Math.PI / 2;
    log.rotation.y = (i / 6) * Math.PI * 2;
    log.position.y = 0.14;
    fireGroup.add(log);
  }
  const ember = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.85, 7),
    new THREE.MeshStandardMaterial({ color: 0xff8d24, emissive: 0xff5a0d, emissiveIntensity: 2.5 })
  );
  ember.position.y = 0.48;
  fireGroup.add(ember);
  virtualLights.push({
    x: campfirePos.x,
    y: campfirePos.y + 1.15,
    z: campfirePos.z,
    color: 0xff7722,
    baseIntensity: 32,
    distance: 24,
    decay: 1.5,
    phase: 0,
    flicker: true,
  });
  // Bench logs
  for (let b = 0; b < 2; b++) {
    const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.8, 8), postMat);
    bench.rotation.z = Math.PI / 2;
    bench.rotation.y = b === 0 ? 0.35 : -2.6;
    bench.position.set(b === 0 ? 0 : 0.4, 0.24, b === 0 ? -2.9 : 2.9);
    fireGroup.add(bench);
  }
  group.add(fireGroup);

  // Exterior crate cover clusters in forest & yard
  const extCrates: [number, number][] = [
    [-55, -24],
    [-38, 12],
    [70, -18],
    [74, -36],
    [28, -8],
    [51, -18],
  ];
  for (const [cx, cz] of extCrates) {
    const cy = groundHeightAt(cx, cz);
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.15, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x5c462c, roughness: 0.88 })
    );
    crate.position.set(cx, cy + 0.58, cz);
    crate.castShadow = true;
    crate.receiveShadow = true;
    group.add(crate);
    colliders.push({
      minX: cx - 0.72,
      maxX: cx + 0.72,
      minZ: cz - 0.72,
      maxZ: cz + 0.72,
      minY: cy,
      maxY: cy + 1.2,
      isCover: true,
    });
  }

  // Cast-iron manhole covers on asphalt avenues
  const manholeGeo = new THREE.CircleGeometry(0.62, 16);
  manholeGeo.rotateX(-Math.PI / 2);
  const manholeMat = new THREE.MeshStandardMaterial({
    map: textures.manhole,
    roughness: 0.42,
    metalness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  for (const [mx, mz] of [
    [18, -12],
    [18, 16],
    [60, -24],
    [60, 8],
    [40, 0],
    [36, 36],
  ] as [number, number][]) {
    const mh = new THREE.Mesh(manholeGeo, manholeMat);
    mh.position.set(mx, 0.04, mz);
    mh.receiveShadow = true;
    group.add(mh);
  }

  // Red cast-iron fire hydrants along North American city curbs
  const hydrantMat = new THREE.MeshStandardMaterial({ color: 0x9b221e, roughness: 0.48, metalness: 0.35 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x9ca3a8, roughness: 0.35, metalness: 0.8 });
  for (const [hx, hz] of [
    [11.4, -6.5],
    [24.6, -21],
    [24.6, 15],
    [53.4, -22],
    [53.4, 28],
  ] as [number, number][]) {
    const hyd = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.66, 10), hydrantMat);
    barrel.position.y = 0.33;
    barrel.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), hydrantMat);
    dome.position.y = 0.66;
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 6), capMat);
    nut.position.y = 0.81;
    const sideNoz = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8), capMat);
    sideNoz.rotation.z = Math.PI / 2;
    sideNoz.position.y = 0.46;
    hyd.add(barrel, dome, nut, sideNoz);
    hyd.position.set(hx, 0.05, hz);
    group.add(hyd);
  }

  // Industrial steel dumpsters tucked behind/beside buildings
  const dumpMat = new THREE.MeshStandardMaterial({ color: 0x263830, roughness: 0.62, metalness: 0.42 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.78 });
  for (const [dx, dz, rot] of [
    [45.6, -28, 0],
    [45.2, 22, 0],
    [72.5, -16.2, Math.PI / 2],
  ] as [number, number, number][]) {
    const dmp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.15, 1.25), dumpMat);
    body.position.y = 0.58;
    body.castShadow = true;
    body.receiveShadow = true;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.14, 1.32), lidMat);
    lid.position.set(0, 1.19, 0);
    lid.rotation.x = 0.08;
    dmp.add(body, lid);
    dmp.position.set(dx, 0.04, dz);
    dmp.rotation.y = rot;
    group.add(dmp);
    const isRot = Math.abs(Math.sin(rot)) > 0.5;
    const hw = isRot ? 0.66 : 0.96;
    const hd = isRot ? 0.96 : 0.66;
    colliders.push({ minX: dx - hw, maxX: dx + hw, minZ: dz - hd, maxZ: dz + hd, minY: 0, maxY: 1.3, isCover: true });
  }

  // Mossy fallen Douglas fir logs scattered along dark forest floor
  const logMat = new THREE.MeshStandardMaterial({
    map: textures.treeBark,
    normalMap: textures.treeBarkNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.95,
  });
  for (const [lx, lz, rot] of [
    [-36, -12, 0.55],
    [-51, 18, -0.4],
    [-28, 22, 1.15],
    [-64, -10, 0.18],
    [-72, 10, -0.75],
    [-22, -26, 0.88],
  ] as [number, number, number][]) {
    const ly = groundHeightAt(lx, lz);
    const fLog = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 5.2, 10), logMat);
    fLog.rotation.z = Math.PI / 2;
    fLog.rotation.y = rot;
    fLog.position.set(lx, ly + 0.18, lz);
    fLog.castShadow = !isSoftwareGl;
    fLog.receiveShadow = true;
    group.add(fLog);
  }

  // =========================================================================
  // 7. DENSE INSTANCED DOUGLAS FIR FOREST, GRASS TUFTS & ROCKS
  // =========================================================================
  const treeCoords: { x: number; z: number; scale: number }[] = [];
  const treeCountTarget = isSoftwareGl ? 190 : isMobileTier ? 235 : 310;
  let attempts = 0;
  while (treeCoords.length < treeCountTarget && attempts < 2200) {
    attempts++;
    const x = -158 + rng() * 150;
    const z = -158 + rng() * 316;
    if (x > -10) continue;
    // Keep clear of creek center, dirt trail, cabin, campfire, bridges
    const cc = -8 + Math.sin(z * 0.032) * 5.2;
    if (Math.abs(x - cc) < 6.8) continue;
    if (Math.hypot(x - -68, z - -28) < 12.5) continue;
    if (Math.hypot(x - -42, z - 6) < 8.5) continue;
    if (Math.abs(z) < 5.2 && x > -52) continue;
    if (Math.abs(z - 36) < 7.0 && x > -34) continue;
    // Check spacing
    let tooClose = false;
    for (let j = treeCoords.length - 1; j >= Math.max(0, treeCoords.length - 40); j--) {
      const t = treeCoords[j];
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < 24) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    treeCoords.push({ x, z, scale: 0.78 + rng() * 0.78 });
  }

  // Also sprinkle decorative pine trees along the outer northern/southern/far-east city edges
  for (let i = 0; i < 48; i++) {
    const x = 10 + rng() * 170;
    const z = (rng() < 0.5 ? -1 : 1) * (148 + rng() * 44);
    if (x > 120 && x < 144) continue;
    treeCoords.push({ x, z, scale: 0.85 + rng() * 0.55 });
  }

  const tc = treeCoords.length;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.44, 8.8, 10);
  trunkGeo.translate(0, 4.4, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.treeBark,
    normalMap: textures.treeBarkNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.94,
  });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, tc);
  trunkInst.castShadow = !isSoftwareGl;
  trunkInst.receiveShadow = true;

  // Helper to merge plain BufferGeometry arrays (pos/normal/uv) with zero extra imports
  const mergeGeoList = (geos: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    let totalVerts = 0;
    let totalIdx = 0;
    for (const g of geos) {
      totalVerts += g.attributes.position.count;
      totalIdx += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(totalVerts * 3);
    const norm = new Float32Array(totalVerts * 3);
    const uv = new Float32Array(totalVerts * 2);
    const idx = new Uint32Array(totalIdx);
    let vOff = 0;
    let iOff = 0;
    for (const g of geos) {
      const gp = g.attributes.position as THREE.BufferAttribute;
      const gn = g.attributes.normal as THREE.BufferAttribute;
      const gu = g.attributes.uv as THREE.BufferAttribute;
      pos.set(gp.array as Float32Array, vOff * 3);
      norm.set(gn.array as Float32Array, vOff * 3);
      uv.set(gu.array as Float32Array, vOff * 2);
      if (g.index) {
        for (let k = 0; k < g.index.count; k++) idx[iOff + k] = g.index.getX(k) + vOff;
        iOff += g.index.count;
      } else {
        for (let k = 0; k < gp.count; k++) idx[iOff + k] = k + vOff;
        iOff += gp.count;
      }
      vOff += gp.count;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    merged.setIndex(new THREE.BufferAttribute(idx, 1));
    return merged;
  };

  // Multi-tier asymmetric drooping alpha-cutout Douglas fir branch cards (single instanced draw call!)
  const makeDouglasCanopy = () => {
    const cards: THREE.BufferGeometry[] = [];
    const tiers = [
      { y: 3.7, span: 3.45, droop: 0.62, count: 5, off: 0.0 },
      { y: 5.5, span: 2.95, droop: 0.56, count: 5, off: 0.58 },
      { y: 7.2, span: 2.35, droop: 0.48, count: 4, off: 0.25 },
      { y: 8.75, span: 1.75, droop: 0.38, count: 4, off: 0.72 },
    ];
    for (const tr of tiers) {
      for (let k = 0; k < tr.count; k++) {
        const ang = (k / tr.count) * Math.PI * 2 + tr.off;
        const card = new THREE.PlaneGeometry(tr.span * 0.92, tr.span, 2, 2);
        const p = card.attributes.position as THREE.BufferAttribute;
        // Arch gently downward from stem (top uv.y=1 -> bottom tip uv.y=0)
        for (let vi = 0; vi < p.count; vi++) {
          const yNorm = 0.5 - p.getY(vi) / tr.span; // 0 at stem, 1 at outer tip
          p.setZ(vi, -yNorm * yNorm * 0.72);
        }
        // Shift stem to origin, rotate flat+droop, then around Y
        card.translate(0, -tr.span * 0.44, 0);
        card.rotateX(-Math.PI * 0.5 + tr.droop);
        card.rotateY(ang);
        card.translate(0, tr.y + (k % 2 === 0 ? 0.14 : -0.14), 0);
        card.computeVertexNormals();
        cards.push(card);
      }
    }
    // Crossed upright crown cards at the spire so treetop reads cleanly
    for (let c = 0; c < 2; c++) {
      const spire = new THREE.PlaneGeometry(1.65, 2.55, 1, 1);
      spire.rotateY((c * Math.PI) / 2 + 0.3);
      spire.translate(0, 10.1, 0);
      spire.computeVertexNormals();
      cards.push(spire);
    }
    return mergeGeoList(cards);
  };

  const windUniform = { value: 0 };
  const canopyGeo = makeDouglasCanopy();
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.pineBough,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.02,
  });
  foliageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hW = clamp((transformed.y - 3.2) / 7.5, 0.0, 1.0);
        float tPhase = instanceMatrix[3].x * 0.17 + instanceMatrix[3].z * 0.13;
        transformed.x += sin(uTime * 1.15 + tPhase) * hW * 0.22;
        transformed.z += cos(uTime * 0.92 + tPhase * 1.3) * hW * 0.16;`
      );
  };

  const boughInst = new THREE.InstancedMesh(canopyGeo, foliageMat, tc);
  const castCanopyShadow = !isSoftwareGl && !isMobileTier;
  boughInst.castShadow = castCanopyShadow;
  boughInst.receiveShadow = true;
  if (castCanopyShadow) {
    boughInst.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: textures.pineBough,
      alphaTest: 0.42,
    });
  }

  const dummy = new THREE.Object3D();
  const cPineA = new THREE.Color(0x88a885);
  const cPineB = new THREE.Color(0x739675);
  const cPineC = new THREE.Color(0x5e7d62);
  const instCol = new THREE.Color();

  treeCoords.forEach((t, i) => {
    const gy = groundHeightAt(t.x, t.z);
    dummy.position.set(t.x, gy - 0.18, t.z);
    dummy.rotation.set((rng() - 0.5) * 0.05, rng() * Math.PI * 2, (rng() - 0.5) * 0.05);
    dummy.scale.set(t.scale, t.scale * (0.94 + rng() * 0.24), t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    boughInst.setMatrixAt(i, dummy.matrix);

    const tone = rng();
    instCol.copy(tone < 0.35 ? cPineA : tone < 0.7 ? cPineB : cPineC);
    boughInst.setColorAt(i, instCol);

    if (Math.hypot(t.x, t.z) < 126) {
      colliders.push({
        minX: t.x - 0.36 * t.scale,
        maxX: t.x + 0.36 * t.scale,
        minZ: t.z - 0.36 * t.scale,
        maxZ: t.z + 0.36 * t.scale,
        minY: gy,
        maxY: gy + 6,
      });
    }
  });
  [trunkInst, boughInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
  });
  group.add(trunkInst, boughInst);

  // Wind-swaying alpha-cutout fern / tall grass tufts (crossed cards with vertex shader wind)
  const grassCount = isSoftwareGl ? 320 : isMobileTier ? 420 : 880;
  const gCardA = new THREE.PlaneGeometry(isMobileTier ? 1.15 : 0.95, isMobileTier ? 0.96 : 0.88, 1, 2);
  gCardA.translate(0, isMobileTier ? 0.48 : 0.44, 0);
  const gCardB = gCardA.clone();
  gCardB.rotateY(Math.PI / 2);
  const grassGeo = mergeGeoList([gCardA, gCardB]);
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.grassBlade,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float gBend = uv.y * uv.y;
        float gPhase = instanceMatrix[3].x * 0.29 + instanceMatrix[3].z * 0.23;
        transformed.x += sin(uTime * 1.9 + gPhase) * gBend * 0.22;
        transformed.z += cos(uTime * 1.45 + gPhase * 1.2) * gBend * 0.14;`
      );
  };
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  const gA = new THREE.Color(0x88a878);
  const gB = new THREE.Color(0xa6b984);
  for (let i = 0; i < grassCount; i++) {
    const gx = -125 + rng() * 124;
    const gz = -120 + rng() * 240;
    const gy = groundHeightAt(gx, gz);
    dummy.position.set(gx, gy - 0.04, gz);
    dummy.rotation.set((rng() - 0.5) * 0.18, rng() * Math.PI * 2, (rng() - 0.5) * 0.18);
    const gs = 0.7 + rng() * 1.05;
    dummy.scale.set(gs * 1.15, gs, gs * 1.15);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    instCol.copy(gA).lerp(gB, rng());
    grassInst.setColorAt(i, instCol);
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  group.add(grassInst);

  // Ground-hugging drifting forest mist planes
  const mistPlanes: { mesh: THREE.Mesh; baseX: number; baseZ: number; speed: number; phase: number; baseOpacity: number }[] = [];
  const mistMatBase = new THREE.MeshBasicMaterial({
    map: textures.mistPuff,
    color: 0x8ea9c4,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mistGeo = new THREE.PlaneGeometry(24, 24);
  mistGeo.rotateX(-Math.PI / 2);
  for (let m = 0; m < (isSoftwareGl ? 8 : isMobileTier ? 10 : 16); m++) {
    const mx = -95 + rng() * 94;
    const mz = -68 + rng() * 136;
    const my = groundHeightAt(mx, mz) + 0.65 + rng() * 1.6;
    const mMat = mistMatBase.clone();
    const bOp = 0.09 + rng() * 0.09;
    mMat.opacity = bOp;
    const mesh = new THREE.Mesh(mistGeo, mMat);
    mesh.position.set(mx, my, mz);
    mesh.rotation.y = rng() * Math.PI * 2;
    mesh.scale.setScalar(0.8 + rng() * 1.05);
    group.add(mesh);
    mistPlanes.push({ mesh, baseX: mx, baseZ: mz, speed: 0.35 + rng() * 0.45, phase: rng() * Math.PI * 2, baseOpacity: bOp });
  }

  // Subtle volumetric moonlight shafts slanting through canopy gaps
  const shaftGeo = new THREE.ConeGeometry(7.2, 28, 16, 1, true);
  const shaftMat = new THREE.MeshBasicMaterial({
    map: textures.mistPuff,
    color: 0x9bc2ea,
    transparent: true,
    opacity: 0.048,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const [sx, sz] of [
    [-48, -14],
    [-26, 2],
    [-10, 4],
    [-60, -24],
  ] as [number, number][]) {
    const sy = groundHeightAt(sx, sz);
    const shaft = new THREE.Mesh(shaftGeo, shaftMat);
    shaft.position.set(sx + 4.5, sy + 12.2, sz - 3.2);
    shaft.rotation.set(0.24, 0, -0.34);
    group.add(shaft);
  }

  // Instanced Mossy Boulders
  const rockCount = 48;
  const rockGeo = new THREE.DodecahedronGeometry(1.1, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x4b4f4d, roughness: 0.92 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  for (let i = 0; i < rockCount; i++) {
    const rx = -118 + rng() * 108;
    const rz = -110 + rng() * 220;
    if (Math.hypot(rx - -68, rz - -28) < 12) continue;
    const ry = groundHeightAt(rx, rz);
    const s = 0.7 + rng() * 1.25;
    dummy.position.set(rx, ry + s * 0.35, rz);
    dummy.rotation.set(rng(), rng() * Math.PI, rng());
    dummy.scale.set(s * 1.3, s * 0.75, s);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    if (s > 1.15 && Math.hypot(rx, rz) < 120) {
      colliders.push({
        minX: rx - s,
        maxX: rx + s,
        minZ: rz - s * 0.85,
        maxZ: rz + s * 0.85,
        minY: ry,
        maxY: ry + s * 1.2,
        isCover: true,
      });
    }
  }
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // =========================================================================
  // 8. STORY PATHS, SPAWNS & LIVING WORLD LOOPS
  // =========================================================================
  const supplierSpawn = new THREE.Vector3(-59, groundHeightAt(-59, -28), -28);
  const supplierPath = [
    new THREE.Vector3(-59, 0, -28), // Steps out of Forest Cabin hideout
    new THREE.Vector3(-48, 0, -14),
    new THREE.Vector3(-42, 0, 2), // Passes forest campfire
    new THREE.Vector3(-22, 0, 0),
    new THREE.Vector3(-8, 0, 0), // Crosses wooden creek bridge
    new THREE.Vector3(18, 0, 0), // Enters City Main Avenue
    new THREE.Vector3(36, 0, 0),
    new THREE.Vector3(60, 0, -6),
    new THREE.Vector3(64, 0, -26),
    new THREE.Vector3(79, 0, -26), // Meets Dealers inside Syndicate Depot!
  ].map((p) => new THREE.Vector3(p.x, groundHeightAt(p.x, p.z), p.z));

  const enemySpawns: BuiltWorld['enemySpawns'] = [
    // Forest Hideout Guards (2 patrolling outside & near campfire)
    {
      pos: new THREE.Vector3(-62, groundHeightAt(-62, -18), -18),
      role: 'guard',
      zone: 'forest',
      patrol: [
        new THREE.Vector3(-62, 0, -18),
        new THREE.Vector3(-50, 0, -24),
        new THREE.Vector3(-52, 0, -10),
      ],
    },
    {
      pos: new THREE.Vector3(-39, groundHeightAt(-39, 10), 10),
      role: 'guard',
      zone: 'forest',
      patrol: [
        new THREE.Vector3(-39, 0, 10),
        new THREE.Vector3(-31, 0, 4),
        new THREE.Vector3(-45, 0, 12),
      ],
    },
    {
      pos: new THREE.Vector3(-69, groundHeightAt(-69, -28), -28),
      role: 'heavy',
      zone: 'forest',
      patrol: [
        new THREE.Vector3(-69, 0, -28),
        new THREE.Vector3(-65, 0, -28),
      ],
    },
    // City Scouts / Lookouts
    {
      pos: new THREE.Vector3(24, 0, -18),
      role: 'guard',
      zone: 'city',
      patrol: [
        new THREE.Vector3(24, 0, -18),
        new THREE.Vector3(26, 0, -34),
      ],
    },
    {
      pos: new THREE.Vector3(52, 0, -10),
      role: 'guard',
      zone: 'city',
      patrol: [
        new THREE.Vector3(52, 0, -10),
        new THREE.Vector3(52, 0, 12),
      ],
    },
    // Dealer Exchange Crew at Syndicate Depot (Warehouse)
    {
      pos: new THREE.Vector3(76, 0, -22),
      role: 'dealer',
      zone: 'warehouse',
      patrol: [
        new THREE.Vector3(76, 0, -22),
        new THREE.Vector3(82, 0, -22),
      ],
    },
    {
      pos: new THREE.Vector3(84, 0, -29),
      role: 'dealer',
      zone: 'warehouse',
      patrol: [
        new THREE.Vector3(84, 0, -29),
        new THREE.Vector3(80, 0, -31),
      ],
    },
    {
      pos: new THREE.Vector3(72, 0, -26),
      role: 'heavy',
      zone: 'warehouse',
      patrol: [
        new THREE.Vector3(72, 0, -26),
        new THREE.Vector3(69, 0, -19),
      ],
    },
    {
      pos: new THREE.Vector3(78, 0, -15),
      role: 'guard',
      zone: 'warehouse',
      patrol: [
        new THREE.Vector3(78, 0, -15),
        new THREE.Vector3(66, 0, -15),
      ],
    },
    {
      pos: new THREE.Vector3(87, 0, -18),
      role: 'guard',
      zone: 'warehouse',
      patrol: [
        new THREE.Vector3(87, 0, -18),
        new THREE.Vector3(87, 0, -32),
      ],
    },
    // Sub-Level 04 Underground Syndicate Bunker Crew (5 armed enemies guarding secret garage & box!)
    {
      pos: new THREE.Vector3(60, BUNKER_BOUNDS.floorY, 106),
      role: 'guard',
      zone: 'underground',
      patrol: [
        new THREE.Vector3(60, BUNKER_BOUNDS.floorY, 106),
        new THREE.Vector3(74, BUNKER_BOUNDS.floorY, 106),
      ],
    },
    {
      pos: new THREE.Vector3(78, BUNKER_BOUNDS.floorY, 122),
      role: 'heavy',
      zone: 'underground',
      patrol: [
        new THREE.Vector3(78, BUNKER_BOUNDS.floorY, 122),
        new THREE.Vector3(96, BUNKER_BOUNDS.floorY, 122),
      ],
    },
    {
      pos: new THREE.Vector3(94, BUNKER_BOUNDS.floorY, 110),
      role: 'dealer',
      zone: 'underground',
      patrol: [
        new THREE.Vector3(94, BUNKER_BOUNDS.floorY, 110),
        new THREE.Vector3(106, BUNKER_BOUNDS.floorY, 118),
      ],
    },
    {
      pos: new THREE.Vector3(58, BUNKER_BOUNDS.floorY, 130),
      role: 'guard',
      zone: 'underground',
      patrol: [
        new THREE.Vector3(58, BUNKER_BOUNDS.floorY, 130),
        new THREE.Vector3(80, BUNKER_BOUNDS.floorY, 132),
      ],
    },
    {
      pos: new THREE.Vector3(102, BUNKER_BOUNDS.floorY, 130),
      role: 'dealer',
      zone: 'underground',
      patrol: [
        new THREE.Vector3(102, BUNKER_BOUNDS.floorY, 130),
        new THREE.Vector3(88, BUNKER_BOUNDS.floorY, 134),
      ],
    },
  ];

  const civilianLoops: THREE.Vector3[][] = [
    [new THREE.Vector3(11, 0, -40), new THREE.Vector3(11, 0, 28)],
    [new THREE.Vector3(25, 0, 26), new THREE.Vector3(25, 0, -28)],
    [new THREE.Vector3(30, 0, 31), new THREE.Vector3(66, 0, 31)],
    [new THREE.Vector3(53, 0, 12), new THREE.Vector3(53, 0, 48)],
  ];

  const deerHomes = [
    new THREE.Vector3(-48, groundHeightAt(-48, 36), 36),
    new THREE.Vector3(-76, groundHeightAt(-76, 18), 18),
    new THREE.Vector3(-56, groundHeightAt(-56, -54), -54),
    new THREE.Vector3(-82, groundHeightAt(-82, -6), -6),
  ];

  const wolfHomes = [
    new THREE.Vector3(-78, groundHeightAt(-78, 42), 42),
    new THREE.Vector3(-92, groundHeightAt(-92, -46), -46),
  ];

  const isAsphaltAt = (x: number, z: number) => {
    if (x >= RAMP_BOUNDS.minX && x <= RAMP_BOUNDS.maxX && z >= RAMP_BOUNDS.minZ && z <= RAMP_BOUNDS.maxZ) return true;
    if (Math.abs(x - 18) < 6.2 && Math.abs(z) < 150) return true;
    if (Math.abs(x - 60) < 5.6 && z > -108 && z < 60) return true;
    if (Math.abs(x - 132) < 6.2 && Math.abs(z) < 140) return true;
    if (Math.abs(z) < 6.2 && x > 10 && x < 140) return true;
    if (Math.abs(z - 36) < 5.2 && x > -2 && x < 140) return true;
    if (Math.abs(z - -56) < 5.2 && x > 10 && x < 140) return true;
    return false;
  };

  const isUndergroundAt = (x: number, z: number, y: number) => {
    if (
      x >= BUNKER_BOUNDS.minX - 0.5 &&
      x <= BUNKER_BOUNDS.maxX + 0.5 &&
      z >= BUNKER_BOUNDS.minZ - 0.5 &&
      z <= BUNKER_BOUNDS.maxZ + 0.5 &&
      y < -1.8
    ) {
      return true;
    }
    if (x >= RAMP_BOUNDS.minX && x <= RAMP_BOUNDS.maxX && z >= RAMP_BOUNDS.minZ + 12 && z <= RAMP_BOUNDS.maxZ && y < -1.6) {
      return true;
    }
    return false;
  };

  const walkableHeightAt = (x: number, z: number, currentY = 0): number => {
    // 1. Bridge decks
    if (x > -16.8 && x < 0.8 && (Math.abs(z) < 3.0 || Math.abs(z - 36) < 4.8)) {
      return 0.32;
    }
    // 2. Open-cut sloped ramp descending into Sub-Level 04 Underground Bunker
    if (x >= RAMP_BOUNDS.minX && x <= RAMP_BOUNDS.maxX && z >= RAMP_BOUNDS.minZ && z <= RAMP_BOUNDS.maxZ) {
      return rampHeightAtZ(z);
    }
    // 3. Multi-level Underground Bunker vs overhead surface plaza
    if (x >= BUNKER_BOUNDS.minX && x <= BUNKER_BOUNDS.maxX && z >= BUNKER_BOUNDS.minZ && z <= BUNKER_BOUNDS.maxZ) {
      return currentY < -1.8 ? BUNKER_BOUNDS.floorY : 0.04;
    }
    // 4. Enterable buildings (surface)
    const base = groundHeightAt(x, z);
    for (const b of buildings) {
      if (x >= b.bounds.minX && x <= b.bounds.maxX && z >= b.bounds.minZ && z <= b.bounds.maxZ) {
        return Math.max(base, b.floorY);
      }
    }
    return base;
  };

  const getZoneLabel = (x: number, z: number, y = 0) => {
    if (isUndergroundAt(x, z, y)) {
      return { label: 'Sub-Level 04 · Underground Bunker', insideBuilding: null, underground: true };
    }
    if (x >= RAMP_BOUNDS.minX && x <= RAMP_BOUNDS.maxX && z >= RAMP_BOUNDS.minZ && z <= RAMP_BOUNDS.maxZ) {
      return { label: 'Tunnel Access Ramp', insideBuilding: null, underground: y < -2.2 };
    }
    for (const b of buildings) {
      if (x >= b.bounds.minX && x <= b.bounds.maxX && z >= b.bounds.minZ && z <= b.bounds.maxZ) {
        return { label: b.name, insideBuilding: b, underground: false };
      }
    }
    if (x < -14) return { label: 'Timberline Dark Forest', insideBuilding: null, underground: false };
    if (x < 8) return { label: 'Blackwater Creek Crossing', insideBuilding: null, underground: false };
    if (x > 118) return { label: 'East Highway Outskirts', insideBuilding: null, underground: false };
    if (x > 64 && z < -6 && z > -48) return { label: 'Syndicate Depot Yard', insideBuilding: null, underground: false };
    return { label: 'Northbridge City District', insideBuilding: null, underground: false };
  };

  // Fixed hardware pool of ONLY 3 dynamic PointLights (Unity/Unreal Forward+ style light culling)
  const POOL_SIZE = 3;
  const lightPool: { light: THREE.PointLight; assigned: VirtualPointLight | null }[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    const pl = new THREE.PointLight(0xffb45c, 0, 26, 1.5);
    group.add(pl);
    lightPool.push({ light: pl, assigned: null });
  }
  let lampFactor = 1.0;
  let lightCullTimer = 0;
  let lastCullX = 99999;
  let lastCullZ = 99999;
  const pickedIdx = new Int32Array(POOL_SIZE);
  const pickedDist = new Float32Array(POOL_SIZE);

  // Freeze matrices for all static world meshes (huge CPU speedup every frame!)
  const dynamicSet = new Set<THREE.Object3D>([ember]);
  for (const mp of mistPlanes) dynamicSet.add(mp.mesh);
  for (const b of buildings) {
    for (const leaf of b.doorLeaves) dynamicSet.add(leaf.pivot);
  }
  // Keep every drivable vehicle hierarchy dynamic so steering, wheels & suspension animate cleanly!
  for (const v of vehicles) {
    v.root.traverse((o) => dynamicSet.add(o));
  }
  for (const p of lightPool) dynamicSet.add(p.light);
  group.traverse((obj) => {
    if (!dynamicSet.has(obj)) {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    }
  });
  group.updateMatrixWorld(true);

  const reassignLightPool = (px: number, pz: number) => {
    for (let k = 0; k < POOL_SIZE; k++) {
      pickedIdx[k] = -1;
      pickedDist[k] = Infinity;
    }
    for (let i = 0; i < virtualLights.length; i++) {
      const vl = virtualLights[i];
      const dx = vl.x - px;
      const dz = vl.z - pz;
      const d2 = dx * dx + dz * dz;
      for (let k = 0; k < POOL_SIZE; k++) {
        if (d2 < pickedDist[k]) {
          for (let s = POOL_SIZE - 1; s > k; s--) {
            pickedDist[s] = pickedDist[s - 1];
            pickedIdx[s] = pickedIdx[s - 1];
          }
          pickedDist[k] = d2;
          pickedIdx[k] = i;
          break;
        }
      }
    }
    for (let k = 0; k < POOL_SIZE; k++) {
      const slot = lightPool[k];
      const vi = pickedIdx[k];
      if (vi >= 0) {
        const vl = virtualLights[vi];
        slot.assigned = vl;
        slot.light.position.set(vl.x, vl.y, vl.z);
        slot.light.color.setHex(vl.color);
        slot.light.distance = vl.distance;
        slot.light.decay = vl.decay;
        slot.light.intensity = vl.baseIntensity * lampFactor;
      } else {
        slot.assigned = null;
        slot.light.intensity = 0;
      }
    }
  };
  reassignLightPool(-4, 2);

  const setLampFactor = (factor: number) => {
    lampFactor = factor;
    for (let k = 0; k < POOL_SIZE; k++) {
      const slot = lightPool[k];
      if (slot.assigned) {
        slot.light.intensity = slot.assigned.baseIntensity * lampFactor;
      }
    }
  };

  const update = (time: number, dt: number, playerPos: THREE.Vector3) => {
    // Wind animation uniform for tall grass, ferns & Douglas fir canopy
    windUniform.value = time;
    // Flowing creek normal ripples
    textures.waterNormal.offset.y = -time * 0.075;
    textures.waterNormal.offset.x = Math.sin(time * 0.32) * 0.06;

    // Gentle ground mist drift (skip opacity churn for distant planes)
    for (let i = 0; i < mistPlanes.length; i++) {
      const mp = mistPlanes[i];
      const mdx = mp.baseX - playerPos.x;
      const mdz = mp.baseZ - playerPos.z;
      if (mdx * mdx + mdz * mdz > 7600) continue;
      mp.mesh.position.x = mp.baseX + Math.sin(time * 0.14 * mp.speed + mp.phase) * 5.2;
      mp.mesh.position.z = mp.baseZ + Math.cos(time * 0.1 * mp.speed + mp.phase) * 3.4;
      (mp.mesh.material as THREE.MeshBasicMaterial).opacity =
        mp.baseOpacity * (0.85 + Math.sin(time * 0.35 + mp.phase) * 0.15);
    }

    // Re-cull closest 3 virtual lights when player moves > 1.2m or every 0.25s
    lightCullTimer += dt;
    const pdx = playerPos.x - lastCullX;
    const pdz = playerPos.z - lastCullZ;
    if (lightCullTimer > 0.25 || pdx * pdx + pdz * pdz > 1.44) {
      lightCullTimer = 0;
      lastCullX = playerPos.x;
      lastCullZ = playerPos.z;
      reassignLightPool(playerPos.x, playerPos.z);
    }

    // Flicker only active pooled lights
    for (let k = 0; k < POOL_SIZE; k++) {
      const slot = lightPool[k];
      const vl = slot.assigned;
      if (vl && vl.flicker) {
        const flick =
          Math.sin(time * 9.5 + vl.phase) * 0.14 +
          Math.sin(time * 19.3 + vl.phase * 2.1) * 0.08;
        slot.light.intensity = vl.baseIntensity * lampFactor * (1 + flick);
      }
    }
    ember.scale.y = 0.85 + Math.sin(time * 11) * 0.2;
    ember.rotation.y = time * 1.4;

    // Fade building roofs & swing doors (skip math once settled!)
    for (let bi = 0; bi < buildings.length; bi++) {
      const b = buildings[bi];
      const inside =
        playerPos.x >= b.bounds.minX + 0.1 &&
        playerPos.x <= b.bounds.maxX - 0.1 &&
        playerPos.z >= b.bounds.minZ + 0.1 &&
        playerPos.z <= b.bounds.maxZ - 0.1 &&
        playerPos.y < b.floorY + 3.8;
      const targetOpacity = inside ? 0.08 : 1.0;
      const firstOp = b.roofMaterials[0].opacity;
      if (Math.abs(firstOp - targetOpacity) > 0.005) {
        const nextOp = THREE.MathUtils.damp(firstOp, targetOpacity, 10, dt);
        const finalOp = Math.abs(nextOp - targetOpacity) <= 0.005 ? targetOpacity : nextOp;
        const dw = finalOp > 0.5;
        for (let mi = 0; mi < b.roofMaterials.length; mi++) {
          const m = b.roofMaterials[mi];
          m.opacity = finalOp;
          m.depthWrite = dw;
        }
        b.roofGroup.visible = finalOp > 0.1;
      }

      for (let li = 0; li < b.doorLeaves.length; li++) {
        const leaf = b.doorLeaves[li];
        const goal = leaf.isOpen ? leaf.openRot : leaf.closedRot;
        if (Math.abs(leaf.currentRot - goal) > 0.002) {
          const nextRot = THREE.MathUtils.damp(leaf.currentRot, goal, 9, dt);
          leaf.currentRot = Math.abs(nextRot - goal) <= 0.002 ? goal : nextRot;
          leaf.pivot.rotation.y = leaf.currentRot;
        }
      }
    }
  };

  return {
    group,
    colliders,
    buildings,
    vehicles,
    lightAnims,
    campfirePos,
    supplierPath,
    enemySpawns,
    supplierSpawn,
    civilianLoops,
    deerHomes,
    wolfHomes,
    groundHeightAt,
    walkableHeightAt,
    isUndergroundAt,
    isAsphaltAt,
    getZoneLabel,
    setLampFactor,
    update,
    minimapRects,
  };
}
