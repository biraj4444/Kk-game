import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';
import { BuiltWorld, ColliderBox } from './world';

export type SceneObjectKind =
  | 'cabin'
  | 'container'
  | 'tower'
  | 'tree'
  | 'lamp'
  | 'crate'
  | 'car'
  | 'wall';

export interface SceneObjectRecord {
  id: string;
  label: string;
  kind: SceneObjectKind;
  x: number;
  z: number;
  rotY: number; // degrees
  scale: number; // 0.4 .. 2.8
  color: string; // hex
  collide: boolean;
}

export interface SceneObjectCatalogEntry {
  kind: SceneObjectKind;
  name: string;
  defaultColor: string;
  footprintW: number;
  footprintD: number;
  height: number;
  minimapKind: BuiltWorld['minimapRects'][number]['kind'] | null;
}

export const SCENE_OBJECT_CATALOG: SceneObjectCatalogEntry[] = [
  { kind: 'cabin', name: 'Timber Cabin', defaultColor: '#5c422c', footprintW: 6.4, footprintD: 5.0, height: 4.2, minimapKind: 'building' },
  { kind: 'container', name: 'Cargo Container', defaultColor: '#364d5e', footprintW: 6.0, footprintD: 2.5, height: 2.7, minimapKind: 'building' },
  { kind: 'tower', name: 'Watchtower', defaultColor: '#4e3f30', footprintW: 3.4, footprintD: 3.4, height: 8.6, minimapKind: 'building' },
  { kind: 'tree', name: 'Douglas Fir', defaultColor: '#243a24', footprintW: 1.0, footprintD: 1.0, height: 9.0, minimapKind: null },
  { kind: 'lamp', name: 'Streetlamp', defaultColor: '#ffbf6e', footprintW: 0.6, footprintD: 0.6, height: 5.4, minimapKind: null },
  { kind: 'crate', name: 'Supply Crates', defaultColor: '#695338', footprintW: 2.2, footprintD: 1.6, height: 1.4, minimapKind: null },
  { kind: 'car', name: 'Sedan Vehicle', defaultColor: '#26384a', footprintW: 2.0, footprintD: 4.4, height: 1.6, minimapKind: null },
  { kind: 'wall', name: 'Concrete Barrier', defaultColor: '#596068', footprintW: 5.2, footprintD: 0.8, height: 1.7, minimapKind: 'building' },
];

const SCENE_OBJECTS_KEY = 'hidden_underworld_scene_objects_v1';

export function loadSceneObjects(): SceneObjectRecord[] {
  try {
    const raw = localStorage.getItem(SCENE_OBJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (o): o is SceneObjectRecord =>
        o &&
        typeof o.id === 'string' &&
        typeof o.label === 'string' &&
        typeof o.kind === 'string' &&
        typeof o.x === 'number' &&
        typeof o.z === 'number' &&
        typeof o.rotY === 'number' &&
        typeof o.scale === 'number' &&
        typeof o.color === 'string' &&
        typeof o.collide === 'boolean'
    );
  } catch {
    return [];
  }
}

export function saveSceneObjects(objects: SceneObjectRecord[]): void {
  try {
    localStorage.setItem(SCENE_OBJECTS_KEY, JSON.stringify(objects));
  } catch {
    // ignore storage quota errors
  }
}

export function createDefaultSceneObject(kind: SceneObjectKind, count: number): SceneObjectRecord {
  const entry = SCENE_OBJECT_CATALOG.find((c) => c.kind === kind) ?? SCENE_OBJECT_CATALOG[0];
  return {
    id: `obj_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    label: `${entry.name} ${count + 1}`,
    kind,
    x: 6 + (count % 4) * 5,
    z: -12 - Math.floor(count / 4) * 6,
    rotY: 0,
    scale: 1,
    color: entry.defaultColor,
    collide: kind !== 'lamp',
  };
}

/**
 * Shared builder used by BOTH UnderworldEngine (in-game) and MiniPreview3D (Admin Studio).
 * Keeps custom world placement visually identical in preview and live gameplay.
 */
export function buildSceneObjectMesh(
  obj: SceneObjectRecord,
  textures: ProceduralTexturePack,
  groundY = 0
): {
  group: THREE.Group;
  colliderBox: ColliderBox | null;
  minimapRect: BuiltWorld['minimapRects'][number] | null;
} {
  const group = new THREE.Group();
  group.name = `scene_obj_${obj.id}`;
  const s = Math.max(0.4, Math.min(2.8, obj.scale));
  const tint = new THREE.Color(obj.color || '#5c6773');

  if (obj.kind === 'cabin') {
    const wallMat = new THREE.MeshStandardMaterial({
      map: textures.woodCabin,
      normalMap: textures.woodCabinNormal,
      color: tint.clone().lerp(new THREE.Color('#ffffff'), 0.45),
      roughness: 0.86,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.0, 5.0), wallMat);
    body.position.y = 1.5;
    group.add(body);

    const roofMat = new THREE.MeshStandardMaterial({ color: 0x26201b, roughness: 0.86 });
    const rL = new THREE.Mesh(new THREE.BoxGeometry(7.1, 0.22, 3.3), roofMat);
    rL.position.set(0, 3.45, -1.35);
    rL.rotation.x = -0.34;
    const rR = rL.clone();
    rR.position.z = 1.35;
    rR.rotation.x = 0.34;
    group.add(rL, rR);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 1.95, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x3b281a, roughness: 0.78 })
    );
    door.position.set(0, 0.98, 2.52);
    group.add(door);

    const winMat = new THREE.MeshStandardMaterial({
      color: 0x1b2732,
      emissive: 0xffb35c,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    for (const wx of [-1.8, 1.8]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.88, 0.14), winMat);
      win.position.set(wx, 1.65, 2.52);
      group.add(win);
    }

    const porch = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 0.14, 1.4),
      new THREE.MeshStandardMaterial({ map: textures.woodFloor, roughness: 0.88 })
    );
    porch.position.set(0, 0.07, 3.2);
    group.add(porch);
  } else if (obj.kind === 'container') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 2.6, 2.45),
      new THREE.MeshStandardMaterial({ color: tint, roughness: 0.56, metalness: 0.48 })
    );
    body.position.y = 1.3;
    group.add(body);

    const ribMat = new THREE.MeshStandardMaterial({
      color: tint.clone().multiplyScalar(0.78),
      roughness: 0.6,
      metalness: 0.55,
    });
    for (let i = -2.4; i <= 2.4; i += 0.6) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.4, 2.54), ribMat);
      rib.position.set(i, 1.3, 0);
      group.add(rib);
    }
  } else if (obj.kind === 'tower') {
    const legMat = new THREE.MeshStandardMaterial({
      map: textures.woodCabin,
      color: tint.clone().lerp(new THREE.Color('#c8b8a6'), 0.35),
      roughness: 0.9,
    });
    for (const lx of [-1.25, 1.25]) {
      for (const lz of [-1.25, 1.25]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.0, 0.28), legMat);
        leg.position.set(lx, 3.0, lz);
        group.add(leg);
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 3.4), legMat);
    deck.position.y = 6.0;
    group.add(deck);

    const railMat = new THREE.MeshStandardMaterial({ color: 0x3b3026, roughness: 0.85 });
    for (const side of [-1.6, 1.6]) {
      const rX = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 0.14), railMat);
      rX.position.set(0, 6.55, side);
      const rZ = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 3.4), railMat);
      rZ.position.set(side, 6.55, 0);
      group.add(rX, rZ);
    }
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(2.75, 1.3, 4),
      new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.8 })
    );
    roof.position.y = 8.45;
    roof.rotation.y = Math.PI / 4;
    group.add(roof);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xffc66b, emissive: 0xff9f38, emissiveIntensity: 2.2 })
    );
    beacon.position.y = 7.4;
    group.add(beacon);
  } else if (obj.kind === 'tree') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.42, 8.2, 9),
      new THREE.MeshStandardMaterial({
        map: textures.treeBark,
        normalMap: textures.treeBarkNormal,
        roughness: 0.94,
      })
    );
    trunk.position.y = 4.1;
    group.add(trunk);

    const bMat = new THREE.MeshStandardMaterial({
      map: textures.pineBough,
      color: tint.clone().lerp(new THREE.Color('#d2e6c8'), 0.45),
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.88,
    });
    const tiers = [
      { y: 3.4, span: 3.3, count: 5, off: 0 },
      { y: 5.1, span: 2.8, count: 5, off: 0.5 },
      { y: 6.7, span: 2.2, count: 4, off: 0.25 },
      { y: 8.1, span: 1.5, count: 4, off: 0.7 },
    ];
    for (const tr of tiers) {
      for (let k = 0; k < tr.count; k++) {
        const card = new THREE.PlaneGeometry(tr.span * 0.9, tr.span);
        card.translate(0, -tr.span * 0.44, 0);
        card.rotateX(-Math.PI * 0.5 + 0.52);
        card.rotateY((k / tr.count) * Math.PI * 2 + tr.off);
        const m = new THREE.Mesh(card, bMat);
        m.position.y = tr.y;
        group.add(m);
      }
    }
  } else if (obj.kind === 'lamp') {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.5, metalness: 0.75 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 5.2, 8), poleMat);
    pole.position.y = 2.6;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.12), poleMat);
    arm.position.set(0.45, 5.1, 0);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: 2.4 })
    );
    bulb.position.set(0.9, 4.96, 0);
    const light = new THREE.PointLight(tint.getHex(), 18, 18);
    light.position.set(0.9, 4.75, 0);
    group.add(pole, arm, bulb, light);
  } else if (obj.kind === 'crate') {
    const crateMat = new THREE.MeshStandardMaterial({
      map: textures.woodFloor,
      color: tint.clone().lerp(new THREE.Color('#e6d4be'), 0.4),
      roughness: 0.85,
    });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 1.0), crateMat);
    c1.position.set(-0.52, 0.425, 0);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.7, 0.95), crateMat);
    c2.position.set(0.55, 0.35, 0.15);
    c2.rotation.y = 0.22;
    const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.58, 0.75), crateMat);
    c3.position.set(-0.35, 1.14, 0.05);
    c3.rotation.y = -0.18;
    group.add(c1, c2, c3);
  } else if (obj.kind === 'car') {
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: tint,
      roughness: 0.24,
      metalness: 0.65,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.4), bodyMat);
    lower.position.y = 0.65;
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.56, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x16222c, roughness: 0.12, metalness: 0.8 })
    );
    cab.position.set(0, 1.22, -0.2);
    group.add(lower, cab);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.85 });
    for (const wx of [-0.95, 0.95]) {
      for (const wz of [-1.4, 1.4]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14), wheelMat);
        wh.rotation.z = Math.PI / 2;
        wh.position.set(wx, 0.36, wz);
        group.add(wh);
      }
    }
    const hlMat = new THREE.MeshStandardMaterial({ color: 0xfff0c2, emissive: 0xffe099, emissiveIntensity: 1.8 });
    for (const hx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.08), hlMat);
      hl.position.set(hx, 0.68, 2.22);
      group.add(hl);
    }
  } else {
    // Concrete barrier wall
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 1.55, 0.72),
      new THREE.MeshStandardMaterial({ color: tint, roughness: 0.9, metalness: 0.05 })
    );
    wall.position.y = 0.775;
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(5.28, 0.14, 0.82),
      new THREE.MeshStandardMaterial({ color: tint.clone().multiplyScalar(0.8), roughness: 0.88 })
    );
    cap.position.y = 1.62;
    group.add(wall, cap);
  }

  group.scale.setScalar(s);
  group.position.set(obj.x, groundY, obj.z);
  const rad = (obj.rotY * Math.PI) / 180;
  group.rotation.y = rad;

  const entry = SCENE_OBJECT_CATALOG.find((c) => c.kind === obj.kind) ?? SCENE_OBJECT_CATALOG[0];
  const hw = (entry.footprintW * s) / 2;
  const hd = (entry.footprintD * s) / 2;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const rx = hw * cos + hd * sin;
  const rz = hw * sin + hd * cos;

  const colliderBox: ColliderBox | null = obj.collide
    ? {
        minX: obj.x - rx,
        maxX: obj.x + rx,
        minZ: obj.z - rz,
        maxZ: obj.z + rz,
        minY: groundY,
        maxY: groundY + entry.height * s,
        isWall: obj.kind === 'cabin' || obj.kind === 'container' || obj.kind === 'wall',
        isCover: obj.kind === 'crate' || obj.kind === 'car' || obj.kind === 'wall' || obj.kind === 'container',
      }
    : null;

  const minimapRect: BuiltWorld['minimapRects'][number] | null = entry.minimapKind
    ? { x: obj.x, z: obj.z, w: rx * 2, d: rz * 2, kind: entry.minimapKind }
    : null;

  return { group, colliderBox, minimapRect };
}

/**
 * Converts visually placed Scene Builder objects into a clean standalone JS Extension file.
 */
export function exportSceneObjectsAsModCode(objects: SceneObjectRecord[]): string {
  const lines: string[] = [
    '// Exported from Hidden Underworld Admin Studio — Scene Builder',
    `// Total placed objects: ${objects.length}`,
    '',
  ];
  for (const o of objects) {
    const entry = SCENE_OBJECT_CATALOG.find((c) => c.kind === o.kind) ?? SCENE_OBJECT_CATALOG[0];
    const h = +(entry.height * o.scale).toFixed(2);
    const w = +(entry.footprintW * o.scale).toFixed(2);
    const d = +(entry.footprintD * o.scale).toFixed(2);
    lines.push(
      `// ${o.label} (${o.kind})`,
      `api.addBox({ x: ${o.x.toFixed(1)}, y: api.groundHeightAt(${o.x.toFixed(1)}, ${o.z.toFixed(1)}) + ${(h / 2).toFixed(2)}, z: ${o.z.toFixed(1)}, w: ${w}, h: ${h}, d: ${d}, color: '${o.color}', collide: ${o.collide} });`
    );
    if (entry.minimapKind) {
      lines.push(
        `api.addMinimapRect({ x: ${o.x.toFixed(1)}, z: ${o.z.toFixed(1)}, w: ${w}, d: ${d}, kind: '${entry.minimapKind}' });`
      );
    }
    if (o.kind === 'lamp') {
      lines.push(
        `api.addLight({ x: ${o.x.toFixed(1)}, y: api.groundHeightAt(${o.x.toFixed(1)}, ${o.z.toFixed(1)}) + ${h}, z: ${o.z.toFixed(1)}, color: '${o.color}', intensity: 18, distance: 18 });`
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}
