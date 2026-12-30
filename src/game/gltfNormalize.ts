import * as THREE from 'three';

export interface SettledGltfInfo {
  baseScale: number;
  baseMinY: number;
  centerX: number;
  centerZ: number;
  originalHeight: number;
  originalSize: [number, number, number];
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  texturedMaterials: number;
  repairedNormals: number;
  repairedMaterials: number;
}

function isFinitePositive(n: number): boolean {
  return Number.isFinite(n) && n > 0;
}

/**
 * Shared 3D model ground-settlement, geometry repair & PBR material normalizer.
 * Works across GLB, GLTF, FBX, OBJ, STL, PLY, and Collada imports.
 */
export function prepareAndSettleGltf(
  root: THREE.Object3D,
  targetHeight: number,
  options: { castShadow?: boolean; maxAnisotropy?: number } = {}
): SettledGltfInfo {
  const { castShadow = true, maxAnisotropy = 4 } = options;

  let meshCount = 0;
  let vertexCount = 0;
  let triangleCount = 0;
  let texturedMaterials = 0;
  let repairedNormals = 0;
  let repairedMaterials = 0;
  const seenMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // Skinned rigs can pop out if bind-pose bounds differ

    const geom = mesh.geometry;
    if (geom) {
      const posAttr = geom.getAttribute('position');
      if (posAttr) {
        vertexCount += posAttr.count;
        if (geom.index) {
          triangleCount += Math.floor(geom.index.count / 3);
        } else {
          triangleCount += Math.floor(posAttr.count / 3);
        }
      }
      if (!geom.getAttribute('normal') && posAttr && posAttr.count > 0) {
        try {
          geom.computeVertexNormals();
          repairedNormals++;
        } catch {
          // ignore invalid geometry
        }
      }
    }

    // Ensure every mesh has at least one valid material (STL/OBJ/untextured imports)
    if (!mesh.material || (Array.isArray(mesh.material) && mesh.material.length === 0)) {
      mesh.material = new THREE.MeshStandardMaterial({
        color: 0x9aa4b2,
        roughness: 0.62,
        metalness: 0.12,
      });
      repairedMaterials++;
    }

    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const hasVertexColors = Boolean(geom?.getAttribute('color'));

    for (let i = 0; i < rawMats.length; i++) {
      const rawMat = rawMats[i];
      if (!rawMat) continue;

      // Upgrade basic/lambert/phong legacy imports only when needed for PBR safety
      if (seenMats.has(rawMat)) continue;
      seenMats.add(rawMat);

      const m = rawMat as THREE.MeshStandardMaterial;

      if (hasVertexColors && !m.map) {
        m.vertexColors = true;
      }

      // Ensure embedded color textures render accurately in linear/ACES pipeline
      if (m.map) {
        m.map.colorSpace = THREE.SRGBColorSpace;
        m.map.anisotropy = maxAnisotropy;
        texturedMaterials++;
      }
      if (m.emissiveMap) {
        m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        m.emissiveMap.anisotropy = maxAnisotropy;
      }
      if (m.normalMap) m.normalMap.anisotropy = maxAnisotropy;
      if (m.roughnessMap) m.roughnessMap.anisotropy = maxAnisotropy;
      if (m.metalnessMap) m.metalnessMap.anisotropy = maxAnisotropy;
      if (m.aoMap) m.aoMap.anisotropy = maxAnisotropy;

      // Fix invisible fully-transparent FBX/GLTF materials exported with opacity=0 by mistake
      if (typeof m.opacity === 'number' && m.opacity <= 0.01 && !m.map && !m.alphaMap) {
        m.opacity = 1;
        m.transparent = false;
        repairedMaterials++;
      }

      // Guard against alpha-masked hair/foliage sorting artifacts on uploaded models
      if (m.alphaTest > 0) {
        m.side = THREE.DoubleSide;
        m.depthWrite = true;
      } else if (m.transparent && m.opacity >= 0.96) {
        m.transparent = false;
        m.depthWrite = true;
      }

      // Prevent completely flat dead-plastic shading when exports omit roughness
      if (typeof m.roughness === 'number' && m.roughness > 0.98 && !m.roughnessMap) {
        m.roughness = 0.84;
      }

      // Guard against pitch-black untextured FBX/OBJ exports (color 0x000000 with no map/emissive)
      if (
        m.color &&
        !m.map &&
        (!m.emissive || m.emissive.getHex() === 0) &&
        m.color.r < 0.01 &&
        m.color.g < 0.01 &&
        m.color.b < 0.01 &&
        (m.metalness ?? 0) > 0.8
      ) {
        m.color.setHex(0x6e7884);
        repairedMaterials++;
      }

      // Double-sided fallback for thin-walled OBJ/STL/PLY exports
      if (!m.side) {
        m.side = THREE.DoubleSide;
      }

      m.needsUpdate = true;
    }
  });

  // Reset local transform before measuring native bounds
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.setScalar(1);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry) return;
    if (!mesh.geometry.getAttribute('position')) return;
    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox || mesh.geometry.boundingBox.isEmpty()) return;
    meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    if (
      Number.isFinite(meshBox.min.x) &&
      Number.isFinite(meshBox.min.y) &&
      Number.isFinite(meshBox.min.z) &&
      Number.isFinite(meshBox.max.x) &&
      Number.isFinite(meshBox.max.y) &&
      Number.isFinite(meshBox.max.z)
    ) {
      box.union(meshBox);
    }
  });

  if (box.isEmpty()) {
    box.setFromObject(root);
  }

  const size = new THREE.Vector3(1, 1, 1);
  const center = new THREE.Vector3(0, 0.5, 0);
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
  }

  // Handle centimeter/millimeter/giant/tiny exports smoothly.
  // Pick height as the dominant vertical measure, falling back to max axis if flat.
  const maxDim = Math.max(size.x, size.y, size.z);
  const originalHeight = isFinitePositive(size.y)
    ? size.y
    : isFinitePositive(maxDim)
    ? maxDim
    : 1;
  let baseScale = targetHeight / originalHeight;

  // Guard extreme pathological aspect ratios so giant wings/floors don't vanish
  if (isFinitePositive(maxDim) && maxDim * baseScale > targetHeight * 4.5) {
    baseScale = (targetHeight * 4.5) / maxDim;
  }
  if (!Number.isFinite(baseScale) || baseScale <= 0) {
    baseScale = 1;
  }

  return {
    baseScale,
    baseMinY: Number.isFinite(box.min.y) ? box.min.y : 0,
    centerX: Number.isFinite(center.x) ? center.x : 0,
    centerZ: Number.isFinite(center.z) ? center.z : 0,
    originalHeight,
    originalSize: [
      Number.isFinite(size.x) ? Number(size.x.toFixed(3)) : 0,
      Number.isFinite(size.y) ? Number(size.y.toFixed(3)) : 0,
      Number.isFinite(size.z) ? Number(size.z.toFixed(3)) : 0,
    ],
    meshCount,
    vertexCount,
    triangleCount,
    materialCount: seenMats.size,
    texturedMaterials,
    repairedNormals,
    repairedMaterials,
  };
}

/**
 * Applies user scale, yaw rotation, and vertical nudge while keeping the model
 * centered on X/Z and strictly grounded flush on y = 0.
 */
export function applySettledGltfTransform(
  model: THREE.Object3D,
  info: SettledGltfInfo,
  userScale: number,
  yOffset: number,
  yawOffsetDeg: number
) {
  const safeScale = Number.isFinite(userScale) ? userScale : 1;
  const safeY = Number.isFinite(yOffset) ? yOffset : 0;
  const safeYaw = Number.isFinite(yawOffsetDeg) ? yawOffsetDeg : 0;

  const s = info.baseScale * Math.max(0.1, Math.min(5, safeScale));
  const yawRad = (safeYaw * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  model.scale.setScalar(s);
  model.rotation.set(0, yawRad, 0);

  // Rotate horizontal center offset around Y so model pivots strictly around its center!
  const cx = info.centerX * s;
  const cz = info.centerZ * s;
  model.position.x = -(cx * cosY + cz * sinY);
  model.position.z = -(-cx * sinY + cz * cosY);
  model.position.y = -info.baseMinY * s + safeY;
}

const TEXTURE_KEYS: Array<keyof THREE.MeshStandardMaterial> = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'envMap',
];

/**
 * Thoroughly disposes all geometries, materials, and embedded textures under a 3D object
 * to prevent WebGL memory leaks on mobile/Android devices when switching models.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    if (mesh.material) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of list) {
        if (!mat) continue;
        materials.add(mat);
        const rec = mat as unknown as Record<string, unknown>;
        for (const key of TEXTURE_KEYS) {
          const val = rec[key];
          if (val instanceof THREE.Texture) {
            textures.add(val);
          }
        }
      }
    }
  });

  textures.forEach((tex) => {
    try {
      tex.dispose();
    } catch {
      // ignore
    }
  });
  materials.forEach((mat) => {
    try {
      mat.dispose();
    } catch {
      // ignore
    }
  });
  geometries.forEach((geom) => {
    try {
      geom.dispose();
    } catch {
      // ignore
    }
  });
}
