import {
  CustomModelRecord,
  DEFAULT_GRAPHICS_OVERRIDES,
  GraphicsOverrides,
  ModFileRecord,
  ModelFormatId,
} from './types';

const MODS_KEY = 'hidden_underworld_mods_v1';
const MODELS_META_KEY = 'hidden_underworld_models_meta_v1';
const ACTIVE_HERO_MODEL_KEY = 'hidden_underworld_active_hero_model_v1';
const GRAPHICS_KEY = 'hidden_underworld_graphics_v1';

const IDB_NAME = 'hidden_underworld_assets_db';
const IDB_VERSION = 2;
const IDB_STORE = 'models';

export interface StoredModelBundle {
  version: 2;
  main: ArrayBuffer;
  mainFileName: string;
  format: ModelFormatId;
  companions: Record<string, ArrayBuffer>;
  savedAt: number;
}

export function loadModFiles(): ModFileRecord[] {
  try {
    const raw = localStorage.getItem(MODS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ModFileRecord =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.code === 'string' &&
        typeof item.category === 'string'
    );
  } catch {
    return [];
  }
}

export function saveModFiles(mods: ModFileRecord[]): void {
  try {
    localStorage.setItem(MODS_KEY, JSON.stringify(mods));
  } catch {
    // ignore quota errors
  }
}

export function loadGraphicsOverrides(): GraphicsOverrides {
  try {
    const raw = localStorage.getItem(GRAPHICS_KEY);
    if (!raw) return { ...DEFAULT_GRAPHICS_OVERRIDES };
    const parsed = JSON.parse(raw) as Partial<GraphicsOverrides>;
    return {
      exposure: typeof parsed.exposure === 'number' ? parsed.exposure : DEFAULT_GRAPHICS_OVERRIDES.exposure,
      fogDensity: typeof parsed.fogDensity === 'number' ? parsed.fogDensity : DEFAULT_GRAPHICS_OVERRIDES.fogDensity,
      sunIntensity: typeof parsed.sunIntensity === 'number' ? parsed.sunIntensity : DEFAULT_GRAPHICS_OVERRIDES.sunIntensity,
      hemiIntensity: typeof parsed.hemiIntensity === 'number' ? parsed.hemiIntensity : DEFAULT_GRAPHICS_OVERRIDES.hemiIntensity,
      bloomStrength: typeof parsed.bloomStrength === 'number' ? parsed.bloomStrength : DEFAULT_GRAPHICS_OVERRIDES.bloomStrength,
      grainStrength: typeof parsed.grainStrength === 'number' ? parsed.grainStrength : DEFAULT_GRAPHICS_OVERRIDES.grainStrength,
      vignetteStrength: typeof parsed.vignetteStrength === 'number' ? parsed.vignetteStrength : DEFAULT_GRAPHICS_OVERRIDES.vignetteStrength,
      fogColor: typeof parsed.fogColor === 'string' ? parsed.fogColor : DEFAULT_GRAPHICS_OVERRIDES.fogColor,
    };
  } catch {
    return { ...DEFAULT_GRAPHICS_OVERRIDES };
  }
}

export function saveGraphicsOverrides(g: GraphicsOverrides): void {
  try {
    localStorage.setItem(GRAPHICS_KEY, JSON.stringify(g));
  } catch {
    // ignore quota errors
  }
}

export function loadCustomModelsMeta(): CustomModelRecord[] {
  try {
    const raw = localStorage.getItem(MODELS_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomModelRecord =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string')
    );
  } catch {
    return [];
  }
}

export function saveCustomModelsMeta(list: CustomModelRecord[]): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(MODELS_META_KEY, JSON.stringify(list));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Could not save model list to browser storage: ${err.message}`
          : 'Browser storage is full or blocked.',
    };
  }
}

export function loadActiveHeroModelId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_HERO_MODEL_KEY);
  } catch {
    return null;
  }
}

export function saveActiveHeroModelId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_HERO_MODEL_KEY, id);
    else localStorage.removeItem(ACTIVE_HERO_MODEL_KEY);
  } catch {
    // ignore quota errors
  }
}

function openModelDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser IndexedDB storage is unavailable (check private/incognito settings).'));
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Timed out opening local model storage. Close duplicate tabs and retry.'));
      }
    }, 6000);

    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onblocked = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error('Local model storage is locked by another open tab. Reload and try again.'));
      }
    };
    req.onsuccess = () => {
      if (settled) {
        req.result.close();
        return;
      }
      settled = true;
      clearTimeout(timer);
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(req.error ?? new Error('Failed to open local model database.'));
      }
    };
  });
}

function cloneBuffer(buf: ArrayBuffer): ArrayBuffer {
  return buf.slice(0);
}

/**
 * Stores a full model bundle (main binary + optional companion .bin/.mtl/texture files)
 * and verifies read-back integrity so broken/truncated writes are caught immediately.
 */
export async function saveModelBundle(id: string, bundle: StoredModelBundle): Promise<void> {
  const safeCompanions: Record<string, ArrayBuffer> = {};
  for (const [k, v] of Object.entries(bundle.companions)) {
    safeCompanions[k] = cloneBuffer(v);
  }
  const payload: StoredModelBundle = {
    version: 2,
    main: cloneBuffer(bundle.main),
    mainFileName: bundle.mainFileName,
    format: bundle.format,
    companions: safeCompanions,
    savedAt: Date.now(),
  };

  const db = await openModelDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(payload, id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      const err = tx.error;
      if (err && /quota/i.test(`${err.name} ${err.message}`)) {
        reject(new Error('Device storage quota exceeded. Delete unused saved models or optimize texture sizes.'));
      } else {
        reject(err ?? new Error('Failed to save 3D model into IndexedDB.'));
      }
    };
    tx.onabort = () => {
      db.close();
      const err = tx.error;
      if (err && /quota/i.test(`${err.name} ${err.message}`)) {
        reject(new Error('Device storage quota exceeded. Delete unused saved models or compress textures.'));
      } else {
        reject(err ?? new Error('Saving 3D model was aborted by the browser.'));
      }
    };
  });

  // Integrity verification read-back check
  const check = await loadModelBundle(id);
  if (!check || check.main.byteLength !== payload.main.byteLength) {
    throw new Error('Model write verification failed in browser storage. Try again or free device storage.');
  }
}

export async function saveModelBinary(id: string, data: ArrayBuffer, fileName = 'model.glb'): Promise<void> {
  await saveModelBundle(id, {
    version: 2,
    main: data,
    mainFileName: fileName,
    format: /\.gltf$/i.test(fileName) ? 'gltf' : 'glb',
    companions: {},
    savedAt: Date.now(),
  });
}

function isStoredBundle(val: unknown): val is StoredModelBundle {
  return Boolean(
    val &&
      typeof val === 'object' &&
      'main' in val &&
      (val as StoredModelBundle).main instanceof ArrayBuffer
  );
}

/**
 * Loads either a v2 StoredModelBundle or a legacy raw ArrayBuffer seamlessly.
 */
export async function loadModelBundle(
  id: string,
  fallbackName = 'model.glb'
): Promise<StoredModelBundle | null> {
  try {
    const db = await openModelDb();
    return await new Promise<StoredModelBundle | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => {
        db.close();
        const res = req.result;
        if (!res) {
          resolve(null);
          return;
        }
        if (isStoredBundle(res)) {
          resolve({
            version: 2,
            main: cloneBuffer(res.main),
            mainFileName: res.mainFileName || fallbackName,
            format: res.format || 'glb',
            companions: res.companions || {},
            savedAt: res.savedAt || 0,
          });
          return;
        }
        if (res instanceof ArrayBuffer) {
          resolve({
            version: 2,
            main: cloneBuffer(res),
            mainFileName: fallbackName,
            format: /\.gltf$/i.test(fallbackName) ? 'gltf' : 'glb',
            companions: {},
            savedAt: 0,
          });
          return;
        }
        resolve(null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function loadModelBinary(id: string): Promise<ArrayBuffer | null> {
  const bundle = await loadModelBundle(id);
  return bundle ? bundle.main : null;
}

export async function deleteModelBinary(id: string): Promise<void> {
  try {
    const db = await openModelDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore cleanup failure
  }
}

export async function listStoredModelIds(): Promise<string[]> {
  try {
    const db = await openModelDb();
    return await new Promise<string[]>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAllKeys();
      req.onsuccess = () => {
        db.close();
        resolve((req.result as IDBValidKey[]).map(String));
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

export async function getStorageEstimate(): Promise<{ usedMB: number; quotaMB: number } | null> {
  try {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    const est = await navigator.storage.estimate();
    if (typeof est.usage !== 'number' || typeof est.quota !== 'number') return null;
    return {
      usedMB: est.usage / (1024 * 1024),
      quotaMB: est.quota / (1024 * 1024),
    };
  } catch {
    return null;
  }
}
