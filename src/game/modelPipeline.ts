import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { gunzipSync, unzipSync } from 'three/addons/libs/fflate.module.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { ModelDiagnosticsSummary, ModelFormatId } from './types';
import { prepareAndSettleGltf, SettledGltfInfo } from './gltfNormalize';
import { StoredModelBundle } from './modStorage';

export const ACCEPTED_MODEL_EXTENSIONS =
  '.glb,.gltf,.fbx,.obj,.mtl,.stl,.ply,.dae,.zip,.bin,.png,.jpg,.jpeg,.webp,.tga,.bmp';

const MODEL_PRIORITY: ModelFormatId[] = ['glb', 'gltf', 'fbx', 'dae', 'obj', 'ply', 'stl'];

const UNSUPPORTED_EXT_ADVICE: Record<string, string> = {
  blend: 'Blender project (.blend) cannot run directly in a browser. Open it in Blender -> File -> Export -> glTF 2.0 (.glb).',
  max: '3ds Max (.max) is proprietary. Export to .glb or .fbx from 3ds Max or convert via Blender.',
  c4d: 'Cinema 4D (.c4d) is proprietary. Export to .glb or .fbx first.',
  ma: 'Maya ASCII (.ma) is not supported. Export as .glb or .fbx first.',
  mb: 'Maya Binary (.mb) is not supported. Export as .glb or .fbx first.',
  usd: 'USD (.usd) needs conversion. Open in Blender and export as .glb.',
  usda: 'USDA (.usda) needs conversion. Open in Blender and export as .glb.',
  usdc: 'USDC (.usdc) needs conversion. Open in Blender and export as .glb.',
  usdz: 'USDZ (.usdz) is Apple AR format. Convert to .glb using Blender or gltf-transform.',
  rar: 'RAR archives cannot be unzipped in the browser. Re-pack the files as .zip or upload a single .glb.',
  '7z': '7-Zip archives cannot be unzipped in the browser. Re-pack the files as .zip or upload a single .glb.',
  '3ds': 'Legacy .3ds is unsupported. Convert to .glb in Blender.',
  x3d: '.x3d is unsupported. Convert to .glb in Blender.',
};

let sharedDracoWasm: DRACOLoader | null = null;
let sharedDracoJs: DRACOLoader | null = null;
let sharedKtx2: KTX2Loader | null = null;
let ktx2DetectedRenderer: WeakSet<THREE.WebGLRenderer> = new WeakSet();

function getDracoLoader(forceJs = false): DRACOLoader {
  if (forceJs) {
    if (!sharedDracoJs) {
      sharedDracoJs = new DRACOLoader();
      sharedDracoJs.setDecoderPath('/decoders/draco/');
      sharedDracoJs.setDecoderConfig({ type: 'js' });
    }
    return sharedDracoJs;
  }
  if (!sharedDracoWasm) {
    sharedDracoWasm = new DRACOLoader();
    sharedDracoWasm.setDecoderPath('/decoders/draco/');
    sharedDracoWasm.setDecoderConfig({ type: 'wasm' });
    try {
      sharedDracoWasm.preload();
    } catch {
      // ignore preload error
    }
  }
  return sharedDracoWasm;
}

function getKtx2Loader(renderer?: THREE.WebGLRenderer | null): KTX2Loader | null {
  if (!renderer) return null;
  try {
    if (!sharedKtx2) {
      sharedKtx2 = new KTX2Loader();
      sharedKtx2.setTranscoderPath('/decoders/basis/');
    }
    if (!ktx2DetectedRenderer.has(renderer)) {
      sharedKtx2.detectSupport(renderer);
      ktx2DetectedRenderer.add(renderer);
    }
    return sharedKtx2;
  } catch {
    return null;
  }
}

function normalizePathKey(raw: string): string {
  let clean = raw;
  try {
    clean = decodeURIComponent(raw);
  } catch {
    // leave raw
  }
  return clean
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/')
    .trim();
}

function getBaseName(path: string): string {
  const n = normalizePathKey(path);
  const idx = n.lastIndexOf('/');
  return idx >= 0 ? n.slice(idx + 1) : n;
}

function getExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function guessMime(name: string): string {
  const ext = getExtension(name);
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'bmp':
      return 'image/bmp';
    case 'gif':
      return 'image/gif';
    case 'tga':
      return 'image/x-tga';
    case 'bin':
      return 'application/octet-stream';
    case 'mtl':
      return 'text/plain';
    case 'gltf':
      return 'model/gltf+json';
    case 'glb':
      return 'model/gltf-binary';
    default:
      return 'application/octet-stream';
  }
}

function readAsciiHead(buf: ArrayBuffer, maxBytes = 4096): string {
  const len = Math.min(buf.byteLength, maxBytes);
  const bytes = new Uint8Array(buf, 0, len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeText(buf: ArrayBuffer): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buf));
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(view.byteLength);
  new Uint8Array(copy).set(view);
  return copy;
}

export interface InspectedHeader {
  format: ModelFormatId;
  reason: string;
  isGzip?: boolean;
  isHtml?: boolean;
  gltfJson?: {
    extensionsUsed: string[];
    extensionsRequired: string[];
    externalUris: string[];
    generator?: string;
    animationCount: number;
    meshCount: number;
  };
}

/**
 * Inspects real magic bytes & structure (never trusts file extension alone).
 */
export function inspectModelBuffer(buffer: ArrayBuffer, fileName = ''): InspectedHeader {
  const ext = getExtension(fileName);
  if (buffer.byteLength === 0) {
    return { format: 'unknown', reason: 'File is empty (0 bytes).' };
  }

  const u8 = new Uint8Array(buffer);
  const dv = new DataView(buffer);

  // GZIP magic: 0x1F 0x8B
  if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
    return { format: 'unknown', isGzip: true, reason: 'GZIP-compressed file detected.' };
  }

  // ZIP magic: PK\x03\x04 or PK\x05\x06
  if (u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && (u8[2] === 0x03 || u8[2] === 0x05)) {
    return { format: 'zip', reason: 'ZIP archive detected.' };
  }

  // GLB magic: 0x46546C67 ("glTF" little-endian)
  if (buffer.byteLength >= 20 && dv.getUint32(0, true) === 0x46546c67) {
    const version = dv.getUint32(4, true);
    const totalLen = dv.getUint32(8, true);
    if (version !== 2) {
      return {
        format: 'glb',
        reason: `Legacy glTF v${version} GLB detected (Three.js requires glTF 2.0).`,
      };
    }
    if (totalLen > buffer.byteLength) {
      return {
        format: 'glb',
        reason: `GLB file is truncated/incomplete (header declares ${totalLen} bytes, file has ${buffer.byteLength} bytes).`,
      };
    }
    let gltfJson: InspectedHeader['gltfJson'];
    const chunk0Len = dv.getUint32(12, true);
    const chunk0Type = dv.getUint32(16, true);
    if (chunk0Type === 0x4e4f534a && 20 + chunk0Len <= buffer.byteLength) {
      try {
        const jsonText = new TextDecoder('utf-8').decode(new Uint8Array(buffer, 20, chunk0Len));
        gltfJson = extractGltfJsonInfo(JSON.parse(jsonText));
      } catch {
        // leave undefined; GLTFLoader will report detailed JSON error
      }
    }
    return { format: 'glb', reason: 'Binary glTF 2.0 (GLB) signature verified.', gltfJson };
  }

  // Binary FBX: "Kaydara FBX Binary"
  const head = readAsciiHead(buffer, 2048);
  const headTrim = head.trimStart();
  if (head.startsWith('Kaydara FBX Binary')) {
    return { format: 'fbx', reason: 'Binary FBX signature verified.' };
  }

  // HTML webpage accidentally saved as .glb/.obj
  if (/^<!doctype html|^<html|^<head|^<script/i.test(headTrim)) {
    return {
      format: 'unknown',
      isHtml: true,
      reason: 'File is an HTML webpage, not a 3D model (likely a login page or broken download link).',
    };
  }

  // ASCII FBX
  if (/^;\s*FBX/i.test(headTrim) || /FBXHeaderExtension/.test(head)) {
    return { format: 'fbx', reason: 'ASCII FBX header detected.' };
  }

  // Collada (.dae) XML
  if (/<COLLADA[\s>]/i.test(head)) {
    return { format: 'dae', reason: 'COLLADA (.dae) XML signature verified.' };
  }

  // PLY
  if (/^ply\r?\n/i.test(headTrim)) {
    return { format: 'ply', reason: 'PLY signature verified.' };
  }

  // JSON glTF
  if (headTrim.startsWith('{') || ext === 'gltf') {
    if (headTrim.startsWith('{')) {
      try {
        const parsed = JSON.parse(decodeText(buffer));
        if (parsed && typeof parsed === 'object' && parsed.asset && parsed.asset.version) {
          return {
            format: 'gltf',
            reason: `glTF ${parsed.asset.version} JSON verified.`,
            gltfJson: extractGltfJsonInfo(parsed),
          };
        }
      } catch {
        if (ext === 'gltf') {
          return { format: 'gltf', reason: 'Malformed JSON in .gltf file.' };
        }
      }
    }
  }

  // Binary STL exact length match: 80 byte header + 4 byte tri count + 50 * tri count
  if (buffer.byteLength >= 84) {
    const triCount = dv.getUint32(80, true);
    if (triCount > 0 && 84 + triCount * 50 === buffer.byteLength) {
      return { format: 'stl', reason: `Binary STL verified (${triCount} triangles).` };
    }
  }

  // ASCII STL
  if (/^solid\s/i.test(headTrim) && /facet\s+normal/i.test(head)) {
    return { format: 'stl', reason: 'ASCII STL header detected.' };
  }

  // OBJ
  if (
    ext === 'obj' ||
    /^(v|vn|vt|f|o|g|mtllib|usemtl)\s/m.test(head)
  ) {
    return { format: 'obj', reason: 'Wavefront OBJ geometry text detected.' };
  }

  // Fallback by extension if magic wasn't matched
  if (ext === 'glb') return { format: 'glb', reason: 'Extension is .glb, but glTF magic header is missing or corrupted.' };
  if (ext === 'fbx') return { format: 'fbx', reason: 'Extension is .fbx, but FBX header could not be verified.' };
  if (ext === 'stl') return { format: 'stl', reason: 'Extension is .stl, but STL structure is invalid.' };
  if (ext === 'ply') return { format: 'ply', reason: 'Extension is .ply, but PLY header is missing.' };
  if (ext === 'dae') return { format: 'dae', reason: 'Extension is .dae, but COLLADA XML root is missing.' };

  return { format: 'unknown', reason: `Unrecognized format (${ext ? `.${ext}` : 'no extension'}).` };
}

function extractGltfJsonInfo(json: Record<string, unknown>): InspectedHeader['gltfJson'] {
  const extensionsUsed = Array.isArray(json.extensionsUsed)
    ? json.extensionsUsed.filter((x): x is string => typeof x === 'string')
    : [];
  const extensionsRequired = Array.isArray(json.extensionsRequired)
    ? json.extensionsRequired.filter((x): x is string => typeof x === 'string')
    : [];
  const externalUris: string[] = [];
  for (const field of ['buffers', 'images'] as const) {
    const arr = json[field];
    if (!Array.isArray(arr)) continue;
    for (const entry of arr) {
      if (entry && typeof entry === 'object' && typeof (entry as { uri?: unknown }).uri === 'string') {
        const uri = (entry as { uri: string }).uri;
        if (!uri.startsWith('data:') && !uri.startsWith('blob:')) {
          externalUris.push(uri);
        }
      }
    }
  }
  const asset = json.asset as { generator?: string } | undefined;
  return {
    extensionsUsed,
    extensionsRequired,
    externalUris,
    generator: typeof asset?.generator === 'string' ? asset.generator : undefined,
    animationCount: Array.isArray(json.animations) ? json.animations.length : 0,
    meshCount: Array.isArray(json.meshes) ? json.meshes.length : 0,
  };
}

export interface BundlePrepareResult {
  ok: boolean;
  bundle?: StoredModelBundle;
  error?: string;
  advice?: string[];
}

/**
 * Accepts 1 file, multiple companion files (.gltf+.bin+textures / .obj+.mtl+textures),
 * a .zip archive, or even a gzip-wrapped model, and builds a self-contained StoredModelBundle.
 */
export async function buildBundleFromFiles(files: File[]): Promise<BundlePrepareResult> {
  if (!files || files.length === 0) {
    return { ok: false, error: 'No files selected.' };
  }

  const fileEntries: Array<{ path: string; buffer: ArrayBuffer }> = [];
  const warnings: string[] = [];

  for (const file of files) {
    const ext = getExtension(file.name);
    if (ext in UNSUPPORTED_EXT_ADVICE) {
      return {
        ok: false,
        error: `Unsupported file format ".${ext}" (${file.name}).`,
        advice: [UNSUPPORTED_EXT_ADVICE[ext]],
      };
    }

    let rawBuf: ArrayBuffer;
    try {
      rawBuf = await file.arrayBuffer();
    } catch (err) {
      return {
        ok: false,
        error: `Could not read file "${file.name}" from device storage.`,
        advice: [
          err instanceof Error ? err.message : 'Check device file permissions and re-select the file.',
          'Avoid selecting cloud-only placeholder files (download locally to device first).',
        ],
      };
    }

    // Check GZIP and decompress automatically if possible
    const header = inspectModelBuffer(rawBuf, file.name);
    if (header.isGzip) {
      try {
        const unzipped = gunzipSync(new Uint8Array(rawBuf));
        rawBuf = toArrayBuffer(unzipped);
        warnings.push(`Auto-decompressed GZIP stream in ${file.name}.`);
      } catch {
        return {
          ok: false,
          error: `GZIP decompression failed for "${file.name}".`,
          advice: ['Decompress the file on your computer and upload the raw .glb / .gltf file.'],
        };
      }
    }

    if (header.isHtml) {
      return {
        ok: false,
        error: `"${file.name}" is an HTML webpage, not a 3D model.`,
        advice: [
          'This usually happens when a download link redirected to a login/preview page.',
          'Re-download the actual .glb file from the source site and verify its size is realistic.',
        ],
      };
    }

    // Auto-extract ZIP archives (e.g. Sketchfab / Poly Pizza / Blender zip bundles)
    if (header.format === 'zip' || ext === 'zip') {
      try {
        const extracted = unzipSync(new Uint8Array(rawBuf));
        for (const [entryPath, bytes] of Object.entries(extracted)) {
          // Skip folders & macOS metadata junk
          if (entryPath.endsWith('/') || entryPath.includes('__MACOSX/') || getBaseName(entryPath).startsWith('._')) {
            continue;
          }
          if (bytes.byteLength === 0) continue;
          fileEntries.push({
            path: normalizePathKey(entryPath),
            buffer: toArrayBuffer(bytes),
          });
        }
      } catch (err) {
        return {
          ok: false,
          error: `Could not extract ZIP archive "${file.name}".`,
          advice: [
            err instanceof Error ? err.message : 'Archive may be corrupted or password-protected.',
            'Unzip locally and upload the .glb (or select all .gltf + .bin + texture files together).',
          ],
        };
      }
    } else {
      const rel =
        'webkitRelativePath' in file && typeof (file as File & { webkitRelativePath?: string }).webkitRelativePath === 'string' && (file as File & { webkitRelativePath: string }).webkitRelativePath
          ? normalizePathKey((file as File & { webkitRelativePath: string }).webkitRelativePath)
          : normalizePathKey(file.name);
      fileEntries.push({ path: rel, buffer: rawBuf });
    }
  }

  if (fileEntries.length === 0) {
    return {
      ok: false,
      error: 'The selected file/archive contained no usable files.',
      advice: ['Make sure the ZIP is not empty or password-protected.'],
    };
  }

  // Pick the primary 3D model file by format priority
  let primaryIdx = -1;
  let primaryFormat: ModelFormatId = 'unknown';
  let bestScore = 999;

  for (let i = 0; i < fileEntries.length; i++) {
    const entry = fileEntries[i];
    const ext = getExtension(entry.path);
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tga', 'bin', 'mtl', 'txt', 'md', 'pdf'].includes(ext)) {
      continue;
    }
    const info = inspectModelBuffer(entry.buffer, entry.path);
    const rank = MODEL_PRIORITY.indexOf(info.format);
    if (rank >= 0 && rank < bestScore) {
      bestScore = rank;
      primaryIdx = i;
      primaryFormat = info.format;
    }
  }

  if (primaryIdx === -1) {
    const names = fileEntries.slice(0, 6).map((e) => getBaseName(e.path)).join(', ');
    return {
      ok: false,
      error: 'No supported 3D model found in the upload.',
      advice: [
        `Files found: ${names || 'none'}.`,
        'Supported formats: .glb (best), .gltf (+ .bin/textures), .fbx, .obj (+ .mtl), .stl, .ply, .dae, or .zip containing any of those.',
      ],
    };
  }

  const primary = fileEntries[primaryIdx];
  const companions: Record<string, ArrayBuffer> = {};
  for (let i = 0; i < fileEntries.length; i++) {
    if (i === primaryIdx) continue;
    companions[normalizePathKey(fileEntries[i].path)] = fileEntries[i].buffer;
  }

  return {
    ok: true,
    bundle: {
      version: 2,
      main: primary.buffer,
      mainFileName: getBaseName(primary.path),
      format: primaryFormat,
      companions,
      savedAt: Date.now(),
    },
    advice: warnings.length > 0 ? warnings : undefined,
  };
}

export interface ParsedModelResult {
  ok: boolean;
  root?: THREE.Group;
  animations?: THREE.AnimationClip[];
  settled?: SettledGltfInfo;
  diagnostics?: ModelDiagnosticsSummary;
  error?: string;
  advice?: string[];
}

function buildCompanionResolver(companions: Record<string, ArrayBuffer>) {
  const urlMap = new Map<string, string>();
  const lowerMap = new Map<string, string>();
  const baseMap = new Map<string, string>();
  const createdUrls: string[] = [];
  const missingAssets = new Set<string>();

  for (const [rawKey, buf] of Object.entries(companions)) {
    const key = normalizePathKey(rawKey);
    const blobUrl = URL.createObjectURL(new Blob([buf], { type: guessMime(key) }));
    createdUrls.push(blobUrl);
    urlMap.set(key, blobUrl);
    lowerMap.set(key.toLowerCase(), blobUrl);
    const base = getBaseName(key).toLowerCase();
    if (!baseMap.has(base)) baseMap.set(base, blobUrl);
  }

  const lookup = (requestedUrl: string): string | null => {
    if (!requestedUrl || requestedUrl.startsWith('data:') || requestedUrl.startsWith('blob:')) {
      return requestedUrl;
    }
    if (requestedUrl.startsWith('/decoders/')) {
      return requestedUrl;
    }
    const clean = normalizePathKey(requestedUrl.replace(/^https?:\/\/[^/]+\//i, ''));
    const lower = clean.toLowerCase();
    if (urlMap.has(clean)) return urlMap.get(clean)!;
    if (lowerMap.has(lower)) return lowerMap.get(lower)!;
    // Try suffix match for nested archive folders (e.g. "hero/textures/skin.png" vs "textures/skin.png")
    for (const [k, v] of lowerMap.entries()) {
      if (k.endsWith('/' + lower) || lower.endsWith('/' + k)) {
        return v;
      }
    }
    const base = getBaseName(clean).toLowerCase();
    if (baseMap.has(base)) return baseMap.get(base)!;
    return null;
  };

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    const found = lookup(url);
    if (found) return found;
    // Don't record decoder files or absolute http URLs unless external asset
    if (!url.startsWith('/decoders/') && !url.startsWith('data:') && !url.startsWith('blob:')) {
      missingAssets.add(getBaseName(url) || url);
    }
    return url;
  });

  const revokeAll = () => {
    // Wait a tick so ImageBitmap/texture decode finishes cleanly before revoking
    window.setTimeout(() => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
    }, 1500);
  };

  return { manager, lookup, missingAssets, revokeAll };
}

function formatErrorAdvice(rawError: string, header: InspectedHeader, missing: string[]): string[] {
  const tips: string[] = [];
  const lower = rawError.toLowerCase();

  if (missing.length > 0) {
    tips.push(`Missing companion file(s): ${missing.slice(0, 6).join(', ')}.`);
    tips.push('Upload as a single self-contained .glb, a .zip containing all files, or select all .gltf + .bin + texture files together.');
  }
  if (lower.includes('draco') || header.gltfJson?.extensionsUsed.includes('KHR_draco_mesh_compression')) {
    tips.push('Draco compression detected. Our built-in decoder retried automatically; if it still failed, export with Draco OFF in Blender or run: npx @gltf-transform/cli decompress in.glb out.glb');
  }
  if (lower.includes('meshopt') || header.gltfJson?.extensionsUsed.includes('EXT_meshopt_compression')) {
    tips.push('Meshopt compression detected. If version mismatch occurs, run: npx @gltf-transform/cli copy in.glb out.glb');
  }
  if (lower.includes('ktx2') || lower.includes('basis') || header.gltfJson?.extensionsUsed.includes('KHR_texture_basisu')) {
    tips.push('KTX2/Basis textures detected. Convert textures to embedded PNG/JPEG using: npx @gltf-transform/cli png in.glb out.glb');
  }
  if (lower.includes('truncated') || lower.includes('byte length') || lower.includes('rangeerror') || lower.includes('offset is outside')) {
    tips.push('The binary buffer looks corrupted or cut off mid-download. Re-download or re-export the model.');
  }
  if (lower.includes('unexpected token') || lower.includes('json')) {
    tips.push('The file does not contain valid glTF JSON. Verify it is not an HTML error page or renamed FBX/OBJ.');
  }
  if (lower.includes('memory') || lower.includes('array buffer allocation')) {
    tips.push('Model file is too large for mobile browser memory. Simplify mesh (< 40k tris) and resize textures to 1024px.');
  }
  if (header.format === 'fbx') {
    tips.push('FBX files with embedded media or newer Autodesk versions sometimes fail in browsers. Convert to .glb in Blender for 100% compatibility.');
  }
  if (tips.length === 0) {
    tips.push('Re-export the model as a single binary glTF 2.0 (.glb) with PNG/JPEG embedded textures and compression turned OFF.');
    tips.push('Check the Model Guide below for exact Blender & gltf-transform commands.');
  }
  return tips;
}

function createPlaceholderMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x9aa6b4,
    roughness: 0.62,
    metalness: 0.14,
  });
}

/**
 * Parses any supported StoredModelBundle into a grounded, normalized THREE.Group
 * with full diagnostics & automatic decoder fallbacks (Draco WASM/JS, Meshopt, KTX2).
 */
export async function parseModelBundle(
  bundle: StoredModelBundle,
  options: {
    targetHeight: number;
    renderer?: THREE.WebGLRenderer | null;
    castShadow?: boolean;
    maxAnisotropy?: number;
  }
): Promise<ParsedModelResult> {
  const { targetHeight, renderer = null, castShadow = true, maxAnisotropy = 4 } = options;

  const header = inspectModelBuffer(bundle.main, bundle.mainFileName);
  const effectiveFormat: ModelFormatId =
    header.format !== 'unknown' ? header.format : bundle.format;

  if (effectiveFormat === 'unknown') {
    return {
      ok: false,
      error: header.reason || 'Unrecognized 3D model format.',
      advice: formatErrorAdvice(header.reason, header, []),
    };
  }

  const warnings: string[] = [];
  const decodersUsed: string[] = [];
  const detectedExtensions = header.gltfJson?.extensionsUsed ?? [];

  if (header.gltfJson?.externalUris.length) {
    const missingPre = header.gltfJson.externalUris.filter((uri) => {
      const clean = normalizePathKey(uri).toLowerCase();
      const base = getBaseName(clean);
      return !Object.keys(bundle.companions).some((k) => {
        const nk = normalizePathKey(k).toLowerCase();
        return nk === clean || nk.endsWith('/' + clean) || getBaseName(nk) === base;
      });
    });
    if (missingPre.length > 0 && effectiveFormat === 'gltf') {
      return {
        ok: false,
        error: `External file(s) missing for "${bundle.mainFileName}": ${missingPre.slice(0, 5).join(', ')}.`,
        advice: [
          'This .gltf points to separate .bin or texture files that were not included in the upload.',
          'Best fix: Export as a single self-contained .glb (embeds geometry + textures inside one file).',
          'Or select the .gltf + .bin + texture files together (or zip them into one .zip) and upload again.',
        ],
      };
    }
  }

  const resolver = buildCompanionResolver(bundle.companions);

  const finalize = (
    rootObj: THREE.Object3D,
    animations: THREE.AnimationClip[],
    extraWarnings: string[] = []
  ): ParsedModelResult => {
    const wrapper = new THREE.Group();
    wrapper.name = `parsed_${bundle.mainFileName}`;
    wrapper.add(rootObj);

    const settled = prepareAndSettleGltf(wrapper, targetHeight, {
      castShadow,
      maxAnisotropy,
    });

    if (settled.meshCount === 0 || settled.vertexCount === 0) {
      resolver.revokeAll();
      return {
        ok: false,
        error: 'Model loaded, but contains zero visible 3D meshes.',
        advice: [
          'Make sure the mesh was selected/visible when exporting (not just cameras, lights, or empty armatures).',
          'In Blender export settings, uncheck "Limit to Selected Objects" or select the mesh + armature first.',
        ],
      };
    }

    const allWarnings = [...warnings, ...extraWarnings];
    if (settled.triangleCount > 120000) {
      allWarnings.push(`High polygon count (${settled.triangleCount.toLocaleString()} tris) may slow down mobile FPS. Target 5k–35k tris.`);
    }
    if (settled.repairedNormals > 0) {
      allWarnings.push(`Auto-generated missing vertex normals on ${settled.repairedNormals} mesh(es).`);
    }
    if (settled.repairedMaterials > 0) {
      allWarnings.push(`Auto-repaired ${settled.repairedMaterials} blank/black/transparent material(s).`);
    }
    if (resolver.missingAssets.size > 0) {
      allWarnings.push(`Missing optional asset(s): ${Array.from(resolver.missingAssets).slice(0, 5).join(', ')}.`);
    }

    resolver.revokeAll();
    return {
      ok: true,
      root: wrapper,
      animations,
      settled,
      diagnostics: {
        format: effectiveFormat,
        detectedExtensions,
        decodersUsed,
        meshCount: settled.meshCount,
        vertexCount: settled.vertexCount,
        triangleCount: settled.triangleCount,
        materialCount: settled.materialCount,
        textureCount: settled.texturedMaterials,
        animationCount: animations.length,
        animationNames: animations.slice(0, 12).map((a) => a.name || 'Unnamed'),
        originalDimensions: settled.originalSize,
        warnings: allWarnings,
        missingAssets: Array.from(resolver.missingAssets),
        companionCount: Object.keys(bundle.companions).length,
        generator: header.gltfJson?.generator,
      },
    };
  };

  try {
    if (effectiveFormat === 'glb' || effectiveFormat === 'gltf') {
      const parseGltfAttempt = (useDracoJs: boolean) =>
        new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((resolve, reject) => {
          const loader = new GLTFLoader(resolver.manager);

          const hasDraco =
            detectedExtensions.includes('KHR_draco_mesh_compression') ||
            (header.gltfJson?.extensionsRequired ?? []).includes('KHR_draco_mesh_compression');
          const hasMeshopt =
            detectedExtensions.includes('EXT_meshopt_compression') ||
            (header.gltfJson?.extensionsRequired ?? []).includes('EXT_meshopt_compression');
          const hasKtx2 =
            detectedExtensions.includes('KHR_texture_basisu') ||
            (header.gltfJson?.extensionsRequired ?? []).includes('KHR_texture_basisu');

          // Always attach Draco & Meshopt so even mislabeled/nested extensions decode cleanly
          try {
            loader.setDRACOLoader(getDracoLoader(useDracoJs));
            if (hasDraco && !decodersUsed.includes(useDracoJs ? 'Draco (JS)' : 'Draco (WASM)')) {
              decodersUsed.push(useDracoJs ? 'Draco (JS)' : 'Draco (WASM)');
            }
          } catch {
            if (hasDraco) warnings.push('Draco decoder could not initialize on this browser.');
          }

          try {
            loader.setMeshoptDecoder(MeshoptDecoder);
            if (hasMeshopt && !decodersUsed.includes('Meshopt')) {
              decodersUsed.push('Meshopt');
            }
          } catch {
            if (hasMeshopt) warnings.push('Meshopt decoder could not initialize.');
          }

          if (hasKtx2) {
            const ktx2 = getKtx2Loader(renderer);
            if (ktx2) {
              loader.setKTX2Loader(ktx2);
              if (!decodersUsed.includes('KTX2/Basis')) decodersUsed.push('KTX2/Basis');
            } else {
              warnings.push('Model uses KTX2/Basis textures. In-game loader will transcode them; preview may skip KTX2 without a GPU context.');
            }
          }

          try {
            const input: ArrayBuffer | string =
              effectiveFormat === 'gltf' ? decodeText(bundle.main) : bundle.main.slice(0);
            loader.parse(
              input,
              '',
              (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }),
              (err) => reject(err)
            );
          } catch (err) {
            reject(err);
          }
        });

      // Ensure Meshopt WASM is ready before parsing
      try {
        if (MeshoptDecoder && 'ready' in MeshoptDecoder) {
          await MeshoptDecoder.ready;
        }
      } catch {
        // continue gracefully
      }

      try {
        const gltf = await parseGltfAttempt(false);
        return finalize(gltf.scene, gltf.animations);
      } catch (firstErr) {
        // Retry Draco with pure-JS decoder in case WASM is blocked by strict WebView/CSP
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (/draco|wasm|compile|instantiate|worker/i.test(msg) || detectedExtensions.includes('KHR_draco_mesh_compression')) {
          warnings.push('Retried Draco decoding using JS fallback.');
          const gltf = await parseGltfAttempt(true);
          return finalize(gltf.scene, gltf.animations);
        }
        throw firstErr;
      }
    }

    if (effectiveFormat === 'fbx') {
      decodersUsed.push('FBXLoader');
      const loader = new FBXLoader(resolver.manager);
      const group = loader.parse(bundle.main.slice(0), '');
      return finalize(group, group.animations || []);
    }

    if (effectiveFormat === 'obj') {
      decodersUsed.push('OBJLoader');
      const objText = decodeText(bundle.main);
      const objLoader = new OBJLoader(resolver.manager);

      // Auto-load bundled .mtl material library if present
      const mtlKey = Object.keys(bundle.companions).find((k) => getExtension(k) === 'mtl');
      if (mtlKey) {
        try {
          const mtlLoader = new MTLLoader(resolver.manager);
          const mtlCreator = mtlLoader.parse(decodeText(bundle.companions[mtlKey]), '');
          mtlCreator.preload();
          objLoader.setMaterials(mtlCreator);
          decodersUsed.push('MTLLoader');
        } catch {
          warnings.push(`Could not parse companion material file (${getBaseName(mtlKey)}); using default clay material.`);
        }
      } else if (/^mtllib\s+/m.test(objText)) {
        warnings.push('OBJ references an external .mtl material file that was not uploaded. Showing default material.');
      }

      const group = objLoader.parse(objText);
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && !mesh.material) {
          mesh.material = createPlaceholderMaterial();
        }
      });
      return finalize(group, []);
    }

    if (effectiveFormat === 'stl') {
      decodersUsed.push('STLLoader');
      const loader = new STLLoader();
      const geom = loader.parse(bundle.main.slice(0));
      if (!geom.getAttribute('normal')) geom.computeVertexNormals();
      const mesh = new THREE.Mesh(geom, createPlaceholderMaterial());
      const group = new THREE.Group();
      group.add(mesh);
      return finalize(group, [], ['STL files do not store colors, textures, or animations. Convert to .glb for PBR textures.']);
    }

    if (effectiveFormat === 'ply') {
      decodersUsed.push('PLYLoader');
      const loader = new PLYLoader();
      const geom = loader.parse(bundle.main.slice(0));
      if (!geom.getAttribute('normal')) geom.computeVertexNormals();
      const mat = createPlaceholderMaterial();
      if (geom.getAttribute('color')) mat.vertexColors = true;
      const mesh = new THREE.Mesh(geom, mat);
      const group = new THREE.Group();
      group.add(mesh);
      return finalize(group, []);
    }

    if (effectiveFormat === 'dae') {
      decodersUsed.push('ColladaLoader');
      const loader = new ColladaLoader(resolver.manager);
      const dae = loader.parse(decodeText(bundle.main), '');
      if (!dae || !dae.scene) {
        throw new Error('COLLADA (.dae) file parsed empty or contained invalid XML.');
      }
      const anims = (dae.scene as unknown as { animations?: THREE.AnimationClip[] }).animations ?? [];
      return finalize(dae.scene, anims);
    }

    resolver.revokeAll();
    return {
      ok: false,
      error: `Format "${effectiveFormat}" is not yet supported by the runtime loader.`,
      advice: ['Export the model as binary glTF 2.0 (.glb).'],
    };
  } catch (err) {
    resolver.revokeAll();
    const msg =
      err instanceof Error
        ? err.message
        : typeof err === 'object' && err && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err);
    return {
      ok: false,
      error: msg || `Failed to parse ${effectiveFormat.toUpperCase()} model.`,
      advice: formatErrorAdvice(msg, header, Array.from(resolver.missingAssets)),
    };
  }
}

export const BLENDER_EXPORT_SCRIPT = `# Blender 3.x / 4.x Python script -> Exports a guaranteed game-ready .GLB
# Run inside Blender: Scripting tab -> New -> Paste -> Run Script
import bpy, os

# Optional: join/apply transforms so facing & scale are clean
bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.data.objects:
    if obj.type in {'MESH', 'ARMATURE'}:
        obj.select_set(True)

out_path = os.path.join(bpy.path.abspath("//") or os.path.expanduser("~"), "hero_game_ready.glb")
bpy.ops.export_scene.gltf(
    filepath=out_path,
    export_format='GLB',
    use_selection=True,
    export_yup=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
    export_image_format='AUTO',   # Embeds PNG/JPEG directly (no external files)
    export_draco_mesh_compression_enable=False,  # Universal compatibility
    export_animations=True
)
print("Exported:", out_path)`;

export const GLTF_TRANSFORM_COMMANDS = `# 1) Fix broken/compressed GLB into clean universal GLB (removes Draco/KTX2 issues)
npx @gltf-transform/cli decompress broken.glb fixed.glb

# 2) Convert KTX2/WebP textures to standard PNG inside GLB
npx @gltf-transform/cli png fixed.glb fixed_png.glb

# 3) Optimize & resize huge textures to 1024px for fast mobile FPS
npx @gltf-transform/cli resize --width 1024 --height 1024 fixed_png.glb mobile_ready.glb

# 4) Inspect errors, extensions, triangle counts & missing assets
npx @gltf-transform/cli inspect mobile_ready.glb`;

export const THREE_LOADER_SNIPPET = `// Direct Three.js setup supporting GLB + Draco + Meshopt + KTX2 offline
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const draco = new DRACOLoader().setDecoderPath('/decoders/draco/');
const ktx2 = new KTX2Loader().setTranscoderPath('/decoders/basis/').detectSupport(renderer);

const loader = new GLTFLoader()
  .setDRACOLoader(draco)
  .setKTX2Loader(ktx2)
  .setMeshoptDecoder(MeshoptDecoder);

loader.parse(arrayBuffer, '', (gltf) => {
  scene.add(gltf.scene);
});`;
