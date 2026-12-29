import * as THREE from 'three';

export interface SettledGltfInfo {
  baseScale: number;
  baseMinY: number;
  centerX: number;
  centerZ: number;
  originalHeight: number;
  meshCount: number;
  texturedMaterials: number;
}

/**
 * Shared GLB/GLTF ground-settlement & embedded PBR material normalizer.
 * - Forces matrix update before measuring exact Box3 (works on Blender rotated exports & rigs).
 * - Uniformly scales model to natural target height (1.80m man / 1.68m woman).
 * - Horizontally centers X/Z around pivot so character aligns with collider & shadow disc.
 * - Seats bottom strictly flush on y = 0 so feet never float or sink into terrain.
 * - Properly configures embedded textures (SRGB albedo/emissive, linear data maps, anisotropy, shadows).
 */
export function prepareAndSettleGltf(
  root: THREE.Object3D,
  targetHeight: number,
  options: { castShadow?: boolean; maxAnisotropy?: number } = {}
): SettledGltfInfo {
  const { castShadow = true, maxAnisotropy = 4 } = options;

  let meshCount = 0;
  let texturedMaterials = 0;
  const seenMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // Skinned GLB rigs can pop out if bind-pose bounds differ

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const rawMat of mats) {
      if (!rawMat || seenMats.has(rawMat)) continue;
      seenMats.add(rawMat);
      const m = rawMat as THREE.MeshStandardMaterial;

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

      // Guard against alpha-masked hair/foliage sorting artifacts on uploaded GLBs
      if (m.alphaTest > 0) {
        m.side = THREE.DoubleSide;
        m.depthWrite = true;
      } else if (m.transparent && m.opacity >= 0.96) {
        m.transparent = false;
        m.depthWrite = true;
      }

      // Prevent completely flat dead-plastic shading when GLB exports omit roughness
      if (typeof m.roughness === 'number' && m.roughness > 0.98 && !m.roughnessMap) {
        m.roughness = 0.85;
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
    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    box.union(meshBox);
  });

  if (box.isEmpty()) {
    box.setFromObject(root);
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const originalHeight = size.y > 0.001 ? size.y : 1;
  const baseScale = targetHeight / originalHeight;

  return {
    baseScale,
    baseMinY: Number.isFinite(box.min.y) ? box.min.y : 0,
    centerX: Number.isFinite(center.x) ? center.x : 0,
    centerZ: Number.isFinite(center.z) ? center.z : 0,
    originalHeight,
    meshCount,
    texturedMaterials,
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
  const s = info.baseScale * Math.max(0.2, Math.min(4, userScale));
  const yawRad = (yawOffsetDeg * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  model.scale.setScalar(s);
  model.rotation.set(0, yawRad, 0);

  // Rotate horizontal center offset around Y so model pivots strictly around its center!
  const cx = info.centerX * s;
  const cz = info.centerZ * s;
  model.position.x = -(cx * cosY + cz * sinY);
  model.position.z = -(-cx * sinY + cz * cosY);
  model.position.y = -info.baseMinY * s + yOffset;
}
