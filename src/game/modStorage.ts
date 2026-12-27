import {
  CustomModelRecord,
  DEFAULT_GRAPHICS_OVERRIDES,
  GraphicsOverrides,
  ModFileRecord,
} from './types';

const MODS_KEY = 'hidden_underworld_mods_v1';
const MODELS_META_KEY = 'hidden_underworld_models_meta_v1';
const ACTIVE_HERO_MODEL_KEY = 'hidden_underworld_active_hero_model_v1';
const GRAPHICS_KEY = 'hidden_underworld_graphics_v1';

const IDB_NAME = 'hidden_underworld_assets_db';
const IDB_STORE = 'models';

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
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomModelsMeta(list: CustomModelRecord[]): void {
  try {
    localStorage.setItem(MODELS_META_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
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
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open asset DB'));
  });
}

export async function saveModelBinary(id: string, data: ArrayBuffer): Promise<void> {
  const db = await openModelDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(data, id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to store 3D model'));
    };
  });
}

export async function loadModelBinary(id: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openModelDb();
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as ArrayBuffer | undefined) ?? null);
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

export async function deleteModelBinary(id: string): Promise<void> {
  try {
    const db = await openModelDb();
    return new Promise((resolve) => {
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
