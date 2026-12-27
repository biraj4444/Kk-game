import { CoreModuleInfo, ModFileRecord } from './types';

export const CORE_ENGINE_FILES: CoreModuleInfo[] = [
  { path: 'src/game/world.ts', category: 'map', role: 'Core forest, creek, Northbridge city, roads & 4 enterable buildings', status: 'running', protected: true },
  { path: 'src/game/textures.ts', category: 'graphics', role: 'Procedural PBR albedo, tangent-space normal, roughness & alpha-cutout maps', status: 'running', protected: true },
  { path: 'src/game/characters.ts', category: 'character', role: 'Anatomical Man/Woman rigs, 4 dress codes, weapons, deer, wolves & crows', status: 'running', protected: true },
  { path: 'src/game/vfx.ts', category: 'graphics', role: 'Pooled tracers, muzzle flashes, shell casings, barrel smoke & embers', status: 'running', protected: true },
  { path: 'src/game/engine.ts', category: 'core', role: 'Simulation loop, AI patrol/shadow/combat, physics, post-processing & camera', status: 'running', protected: true },
  { path: 'src/game/audio.ts', category: 'gameplay', role: 'Procedural Web Audio weapons, footsteps, wind & wildlife synthesizer', status: 'running', protected: true },
  { path: 'src/game/modRuntime.ts', category: 'core', role: 'Isolated non-destructive extension loader with automatic error quarantine', status: 'running', protected: true },
];

export const STARTER_MOD_TEMPLATES: Omit<ModFileRecord, 'id' | 'updatedAt'>[] = [
  {
    name: 'north_dock_extension.js',
    category: 'map',
    enabled: true,
    description: 'Extends world radius to 190m and adds a lit North Dock Outpost with containers and access road.',
    teleportTarget: { x: 18, z: -136, label: 'North Dock Outpost' },
    code: `// Isolated Map Extension — adds North Dock Outpost beyond the core city!
// Safe to edit, disable, or delete anytime without touching core world code.
api.setPlayRadius(190);

const roadY = 0.05;
// Extended asphalt access road north from Main Ave
api.addBox({ x: 18, y: roadY, z: -124, w: 11, h: 0.1, d: 34, color: '#24282d', roughness: 0.88, collide: false });
api.addMinimapRect({ x: 18, z: -124, w: 11, d: 34, kind: 'road' });

// Elevated concrete outpost yard
api.addBox({ x: 18, y: 0.12, z: -152, w: 38, h: 0.24, d: 28, color: '#3b4147', roughness: 0.84, collide: false });
api.addMinimapRect({ x: 18, z: -152, w: 38, d: 28, kind: 'enterable' });

// Shipping containers with cover colliders
api.addBox({ x: 6, y: 1.55, z: -149, w: 3.2, h: 2.9, d: 8.5, color: '#2b4759', roughness: 0.55, metalness: 0.45, collide: true, isCover: true });
api.addBox({ x: 30, y: 1.55, z: -147, w: 3.2, h: 2.9, d: 8.5, color: '#6b3228', roughness: 0.58, metalness: 0.42, collide: true, isCover: true });
api.addBox({ x: 18, y: 1.55, z: -161, w: 9.5, h: 2.9, d: 3.2, color: '#364d38', roughness: 0.56, metalness: 0.4, collide: true, isCover: true });

// Security beacon floodlights
api.addLight({ x: 18, y: 7.5, z: -144, color: '#ffbd69', intensity: 42, distance: 38 });
api.addLight({ x: 18, y: 7.0, z: -158, color: '#78b4ff', intensity: 28, distance: 34 });

// Simple watchtower frame
api.addBox({ x: 32, y: 3.5, z: -160, w: 0.35, h: 7, d: 0.35, color: '#23282d', collide: true });
api.addBox({ x: 26, y: 3.5, z: -160, w: 0.35, h: 7, d: 0.35, color: '#23282d', collide: true });
api.addBox({ x: 29, y: 7.1, z: -160, w: 6.8, h: 0.35, d: 4.5, color: '#353c42', collide: false });

api.log('North Dock Outpost mounted at (18, -152). Play radius expanded to 190m.');`,
  },
  {
    name: 'forest_watchtower.js',
    category: 'map',
    enabled: true,
    description: 'Places a glowing timber lookout tower on the western forest ridge.',
    teleportTarget: { x: -88, z: 8, label: 'Forest Ridge Tower' },
    code: `// Forest Ridge Fire Lookout Extension
const baseX = -88;
const baseZ = 14;
const y0 = api.groundHeightAt(baseX, baseZ);

// 4 timber stilts
for (const ox of [-2.4, 2.4]) {
  for (const oz of [-2.4, 2.4]) {
    api.addBox({ x: baseX + ox, y: y0 + 4.0, z: baseZ + oz, w: 0.42, h: 8.2, d: 0.42, color: '#463222', roughness: 0.9, collide: true });
  }
}
// Lookout deck & pitched roof
api.addBox({ x: baseX, y: y0 + 8.1, z: baseZ, w: 6.2, h: 0.35, d: 6.2, color: '#5c412a', roughness: 0.85, collide: false });
api.addBox({ x: baseX, y: y0 + 10.9, z: baseZ, w: 6.6, h: 0.4, d: 6.6, color: '#283028', roughness: 0.8, collide: false });
api.addLight({ x: baseX, y: y0 + 9.4, z: baseZ, color: '#ffb15a', intensity: 40, distance: 35 });

api.addMinimapRect({ x: baseX, z: baseZ, w: 6.5, d: 6.5, kind: 'enterable' });
api.log('Forest Ridge Tower erected at (' + baseX + ', ' + baseZ + ').');`,
  },
  {
    name: 'storm_rain_atmosphere.js',
    category: 'graphics',
    enabled: true,
    description: 'Adds animated falling Pacific-Northwest rain streaks that follow the operative.',
    code: `// Non-destructive rainfall VFX extension (GPU-light Points buffer)
const THREE = api.THREE;
const count = 900;
const positions = new Float32Array(count * 3);
for (let i = 0; i < count; i++) {
  positions[i * 3] = (Math.random() - 0.5) * 60;
  positions[i * 3 + 1] = Math.random() * 26;
  positions[i * 3 + 2] = (Math.random() - 0.5) * 60;
}
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
const mat = new THREE.PointsMaterial({
  color: 0xaad0f0,
  size: 0.14,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});
const rain = new THREE.Points(geo, mat);
api.group.add(rain);

api.onUpdate((dt, _time, playerPos) => {
  const attr = geo.attributes.position;
  for (let i = 0; i < count; i++) {
    let y = attr.getY(i) - dt * 24;
    if (y < 0) y = 26;
    attr.setY(i, y);
  }
  attr.needsUpdate = true;
  rain.position.set(playerPos.x, 0, playerPos.z);
});

api.log('Pacific-Northwest rainfall layer active (900 particles).');`,
  },
  {
    name: 'depot_beacon_crates.js',
    category: 'gameplay',
    enabled: true,
    description: 'Spawns extra tactical cover crates and pulsing amber beacon near Blackwater Bridge.',
    teleportTarget: { x: 4, z: -8, label: 'Bridge Checkpoint' },
    code: `// Extra Checkpoint Prop Pack near Blackwater Bridge
const THREE = api.THREE;
api.addBox({ x: 3.5, y: 0.62, z: -9.5, w: 2.2, h: 1.24, d: 1.1, color: '#39424a', roughness: 0.62, metalness: 0.4, collide: true, isCover: true });
api.addBox({ x: 6.2, y: 0.55, z: -10.8, w: 1.2, h: 1.1, d: 1.2, color: '#5b4630', roughness: 0.85, collide: true, isCover: true });

const orb = new THREE.Mesh(
  new THREE.SphereGeometry(0.16, 12, 12),
  new THREE.MeshBasicMaterial({ color: 0xffaa33 })
);
orb.position.set(3.5, 1.55, -9.5);
api.group.add(orb);
const beacon = api.addLight({ x: 3.5, y: 2.1, z: -9.5, color: '#ff9922', intensity: 14, distance: 16 });

api.onUpdate((_dt, time) => {
  const pulse = 0.65 + Math.sin(time * 4.5) * 0.35;
  beacon.intensity = 16 * pulse;
  orb.scale.setScalar(0.85 + pulse * 0.35);
});

api.log('Bridge checkpoint cover and amber beacon spawned.');`,
  },
];

export const PLUGIN_API_REFERENCE = `api.THREE            // Full Three.js namespace
api.group            // Isolated THREE.Group owned by this file
api.addBox({ x, y, z, w, h, d, color, roughness, metalness, collide, isCover })
api.addLight({ x, y, z, color, intensity, distance })
api.addCollider({ minX, maxX, minZ, maxZ, minY, maxY, isWall, isCover })
api.addMinimapRect({ x, z, w, d, kind })  // 'road'|'building'|'enterable'|'water'
api.setPlayRadius(radius)                 // Expand playable map boundary
api.groundHeightAt(x, z)                  // Query world terrain elevation
api.teleportPlayer(x, z)                  // Move hero to inspect new area
api.onUpdate((dt, time, playerPos) => {}) // Safe per-frame hook
api.onCleanup(() => {})                   // Optional disposal callback
api.log(message)                          // Logs shown inside Admin Studio`;
