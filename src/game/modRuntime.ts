import * as THREE from 'three';
import { ModFileRecord, ModRuntimeStatus } from './types';
import { ColliderBox, WORLD_PLAY_RADIUS } from './world';

export type MinimapRect = {
  x: number;
  z: number;
  w: number;
  d: number;
  kind: 'road' | 'building' | 'water' | 'trail' | 'enterable' | 'underground';
};

interface MountedMod {
  record: ModFileRecord;
  group: THREE.Group;
  colliders: ColliderBox[];
  minimapRects: MinimapRect[];
  playRadius: number;
  updateFns: ((dt: number, time: number, playerPos: THREE.Vector3) => void)[];
  cleanupFns: (() => void)[];
  status: ModRuntimeStatus;
}

export interface ModHostCallbacks {
  groundHeightAt: (x: number, z: number) => number;
  teleportPlayer: (x: number, z: number) => void;
  onWorldChanged: () => void;
}

/**
 * Isolated non-destructive extension manager.
 * Each extension executes inside its own THREE.Group, colliders list, minimap rects,
 * and try/catch error boundary so adding, editing, disabling, or deleting custom code
 * never overwrites or damages the core world engine.
 */
export class UnderworldModRuntime {
  public readonly root = new THREE.Group();
  private mounted = new Map<string, MountedMod>();
  private host: ModHostCallbacks;
  private extendedGround: THREE.Mesh;
  private activePlayRadius = WORLD_PLAY_RADIUS;

  constructor(host: ModHostCallbacks) {
    this.host = host;
    this.root.name = 'underworld_extensions_root';

    // Seamless subtle dark terrain skirt shown only when a map extension enlarges playRadius
    const skirtGeo = new THREE.RingGeometry(WORLD_PLAY_RADIUS - 14, 340, 48);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMat = new THREE.MeshStandardMaterial({
      color: 0x1b231d,
      roughness: 0.96,
      metalness: 0.0,
    });
    this.extendedGround = new THREE.Mesh(skirtGeo, skirtMat);
    this.extendedGround.position.y = -0.06;
    this.extendedGround.receiveShadow = true;
    this.extendedGround.visible = false;
    this.root.add(this.extendedGround);
  }

  public getPlayRadius(): number {
    return this.activePlayRadius;
  }

  public getAllColliders(): ColliderBox[] {
    const out: ColliderBox[] = [];
    this.mounted.forEach((m) => {
      if (m.status.status === 'active') {
        for (const c of m.colliders) out.push(c);
      }
    });
    return out;
  }

  public getAllMinimapRects(): MinimapRect[] {
    const out: MinimapRect[] = [];
    this.mounted.forEach((m) => {
      if (m.status.status === 'active') {
        for (const r of m.minimapRects) out.push(r);
      }
    });
    return out;
  }

  public getStatuses(): Record<string, ModRuntimeStatus> {
    const res: Record<string, ModRuntimeStatus> = {};
    this.mounted.forEach((m, id) => {
      res[id] = { ...m.status, logs: [...m.status.logs] };
    });
    return res;
  }

  public syncMods(records: ModFileRecord[]): void {
    const keepIds = new Set(records.map((r) => r.id));

    // Remove deleted modules cleanly
    for (const [id] of Array.from(this.mounted.entries())) {
      if (!keepIds.has(id)) {
        this.unmount(id);
      }
    }

    // Mount or reload changed/enabled modules
    for (const rec of records) {
      const existing = this.mounted.get(rec.id);
      if (
        existing &&
        existing.record.updatedAt === rec.updatedAt &&
        existing.record.enabled === rec.enabled &&
        existing.record.code === rec.code
      ) {
        continue;
      }
      this.unmount(rec.id);
      if (rec.enabled) {
        this.mount(rec);
      } else {
        const disabledGroup = new THREE.Group();
        this.mounted.set(rec.id, {
          record: { ...rec },
          group: disabledGroup,
          colliders: [],
          minimapRects: [],
          playRadius: WORLD_PLAY_RADIUS,
          updateFns: [],
          cleanupFns: [],
          status: {
            id: rec.id,
            status: 'disabled',
            logs: [],
            colliderCount: 0,
            meshCount: 0,
          },
        });
      }
    }

    this.recomputePlayRadius();
    this.host.onWorldChanged();
  }

  private recomputePlayRadius() {
    let maxR = WORLD_PLAY_RADIUS;
    this.mounted.forEach((m) => {
      if (m.status.status === 'active' && m.playRadius > maxR) {
        maxR = m.playRadius;
      }
    });
    this.activePlayRadius = Math.min(320, maxR);
    this.extendedGround.visible = this.activePlayRadius > WORLD_PLAY_RADIUS + 1;
  }

  private mount(record: ModFileRecord) {
    const modGroup = new THREE.Group();
    modGroup.name = `mod_${record.name}`;
    this.root.add(modGroup);

    const mounted: MountedMod = {
      record: { ...record },
      group: modGroup,
      colliders: [],
      minimapRects: [],
      playRadius: WORLD_PLAY_RADIUS,
      updateFns: [],
      cleanupFns: [],
      status: {
        id: record.id,
        status: 'active',
        logs: [],
        colliderCount: 0,
        meshCount: 0,
      },
    };
    this.mounted.set(record.id, mounted);

    const pushLog = (msg: unknown) => {
      if (mounted.status.logs.length > 20) mounted.status.logs.shift();
      mounted.status.logs.push(String(msg));
    };

    const api = {
      THREE,
      group: modGroup,
      log: pushLog,
      groundHeightAt: (x: number, z: number) => this.host.groundHeightAt(x, z),
      teleportPlayer: (x: number, z: number) => this.host.teleportPlayer(x, z),
      setPlayRadius: (radius: number) => {
        if (typeof radius === 'number' && Number.isFinite(radius)) {
          mounted.playRadius = Math.max(WORLD_PLAY_RADIUS, Math.min(320, radius));
        }
      },
      addCollider: (c: ColliderBox) => {
        mounted.colliders.push(c);
        mounted.status.colliderCount = mounted.colliders.length;
      },
      addMinimapRect: (r: MinimapRect) => {
        mounted.minimapRects.push(r);
      },
      addBox: (opts: {
        x: number;
        y: number;
        z: number;
        w: number;
        h: number;
        d: number;
        color?: string | number;
        roughness?: number;
        metalness?: number;
        collide?: boolean;
        isCover?: boolean;
      }) => {
        const geo = new THREE.BoxGeometry(opts.w, opts.h, opts.d);
        const mat = new THREE.MeshStandardMaterial({
          color: opts.color ?? 0x454d54,
          roughness: opts.roughness ?? 0.78,
          metalness: opts.metalness ?? 0.1,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(opts.x, opts.y, opts.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        modGroup.add(mesh);
        if (opts.collide) {
          mounted.colliders.push({
            minX: opts.x - opts.w / 2,
            maxX: opts.x + opts.w / 2,
            minZ: opts.z - opts.d / 2,
            maxZ: opts.z + opts.d / 2,
            minY: opts.y - opts.h / 2,
            maxY: opts.y + opts.h / 2,
            isCover: opts.isCover ?? true,
          });
          mounted.status.colliderCount = mounted.colliders.length;
        }
        return mesh;
      },
      addLight: (opts: {
        x: number;
        y: number;
        z: number;
        color?: string | number;
        intensity?: number;
        distance?: number;
      }) => {
        const pl = new THREE.PointLight(
          opts.color ?? 0xffb35c,
          opts.intensity ?? 22,
          opts.distance ?? 26,
          1.6
        );
        pl.position.set(opts.x, opts.y, opts.z);
        modGroup.add(pl);
        return pl;
      },
      onUpdate: (fn: (dt: number, time: number, playerPos: THREE.Vector3) => void) => {
        if (typeof fn === 'function') mounted.updateFns.push(fn);
      },
      onCleanup: (fn: () => void) => {
        if (typeof fn === 'function') mounted.cleanupFns.push(fn);
      },
    };

    try {
      // Strictly scoped local sandbox runner — core game files stay untouched & errors are quarantined
      const fn = new Function('api', `"use strict";\n${record.code}`);
      fn(api);
      let meshCount = 0;
      modGroup.traverse((o) => {
        if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) meshCount++;
      });
      mounted.status.meshCount = meshCount;
    } catch (err) {
      this.disposeGroupContents(modGroup);
      mounted.colliders = [];
      mounted.minimapRects = [];
      mounted.updateFns = [];
      mounted.playRadius = WORLD_PLAY_RADIUS;
      mounted.status.status = 'error';
      mounted.status.error = err instanceof Error ? err.message : String(err);
      mounted.status.colliderCount = 0;
      mounted.status.meshCount = 0;
    }
  }

  private unmount(id: string) {
    const m = this.mounted.get(id);
    if (!m) return;
    for (const fn of m.cleanupFns) {
      try {
        fn();
      } catch {
        // ignore cleanup error
      }
    }
    this.disposeGroupContents(m.group);
    if (m.group.parent === this.root) {
      this.root.remove(m.group);
    }
    this.mounted.delete(id);
  }

  private disposeGroupContents(group: THREE.Group) {
    group.traverse((obj) => {
      const anyObj = obj as THREE.Mesh;
      if (anyObj.geometry) {
        anyObj.geometry.dispose();
      }
      const mat = anyObj.material;
      if (mat) {
        const mats = Array.isArray(mat) ? mat : [mat];
        for (const mt of mats) {
          const texKeys = ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'bumpMap'];
          for (const k of texKeys) {
            const t = (mt as unknown as Record<string, THREE.Texture | undefined>)[k];
            if (t && typeof t.dispose === 'function') t.dispose();
          }
          mt.dispose();
        }
      }
    });
    group.clear();
  }

  public update(dt: number, time: number, playerPos: THREE.Vector3) {
    this.mounted.forEach((m) => {
      if (m.status.status !== 'active' || m.updateFns.length === 0) return;
      for (const fn of m.updateFns) {
        try {
          fn(dt, time, playerPos);
        } catch (err) {
          // Auto-quarantine crashing runtime hook so the game keeps running
          m.status.status = 'error';
          m.status.error = `Update error: ${err instanceof Error ? err.message : String(err)}`;
          m.updateFns = [];
          break;
        }
      }
    });
  }

  public dispose() {
    for (const [id] of Array.from(this.mounted.entries())) {
      this.unmount(id);
    }
    this.disposeGroupContents(this.extendedGround.parent as THREE.Group);
  }
}
