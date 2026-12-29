import type { StudioSnapshotEntry } from 'virtual:studio-snapshot';

export interface DeviceWorkspaceFile {
  path: string;
  name: string;
  folder: string;
  size: number;
  ext: string;
  protectedDelete: boolean;
  modifiedLocally?: boolean;
}

const OVERRIDES_KEY = 'hidden_underworld_device_files_v1';
const DELETED_KEY = 'hidden_underworld_device_deleted_v1';
const PROTECTED_DELETE = new Set(['src/main.tsx', 'src/App.tsx', 'src/index.css']);

let cachedSnapshot: Record<string, StudioSnapshotEntry> | null = null;

async function getSnapshot(): Promise<Record<string, StudioSnapshotEntry>> {
  if (cachedSnapshot) return cachedSnapshot;
  try {
    const mod = await import('virtual:studio-snapshot');
    cachedSnapshot = mod.STUDIO_SNAPSHOT ?? {};
  } catch {
    cachedSnapshot = {};
  }
  return cachedSnapshot;
}

function loadOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveOverrides(map: Record<string, string>): void {
  try {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(map));
  } catch {
    // storage quota reached; caller reports failure if needed
  }
}

function loadDeleted(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveDeleted(list: string[]): void {
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function makeMeta(relPath: string, content: string, modifiedLocally: boolean): DeviceWorkspaceFile {
  const clean = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = clean.split('/');
  const name = parts[parts.length - 1] || clean;
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : 'src';
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '.ts';
  return {
    path: clean,
    name,
    folder,
    size: new Blob([content]).size,
    ext,
    protectedDelete: PROTECTED_DELETE.has(clean),
    modifiedLocally,
  };
}

export async function listDeviceFiles(): Promise<DeviceWorkspaceFile[]> {
  const snap = await getSnapshot();
  const overrides = loadOverrides();
  const deleted = new Set(loadDeleted());
  const out = new Map<string, DeviceWorkspaceFile>();

  for (const [p, entry] of Object.entries(snap)) {
    if (deleted.has(p)) continue;
    const isMod = Object.prototype.hasOwnProperty.call(overrides, p);
    const content = isMod ? overrides[p] : entry.content;
    out.set(p, {
      path: p,
      name: entry.name,
      folder: entry.folder,
      size: new Blob([content]).size,
      ext: entry.ext,
      protectedDelete: entry.protectedDelete,
      modifiedLocally: isMod,
    });
  }

  for (const [p, content] of Object.entries(overrides)) {
    if (deleted.has(p) || out.has(p)) continue;
    out.set(p, makeMeta(p, content, true));
  }

  return Array.from(out.values()).sort((a, b) => a.path.localeCompare(b.path));
}

export async function readDeviceFile(relPath: string): Promise<{ ok: boolean; content?: string; modifiedLocally?: boolean; hasOriginal?: boolean; error?: string }> {
  const snap = await getSnapshot();
  const overrides = loadOverrides();
  const hasOverride = Object.prototype.hasOwnProperty.call(overrides, relPath);
  const hasOriginal = Object.prototype.hasOwnProperty.call(snap, relPath);
  if (hasOverride) {
    return { ok: true, content: overrides[relPath], modifiedLocally: true, hasOriginal };
  }
  if (hasOriginal) {
    return { ok: true, content: snap[relPath].content, modifiedLocally: false, hasOriginal: true };
  }
  return { ok: false, error: 'File not found on device storage.' };
}

export function writeDeviceFile(relPath: string, content: string): { ok: boolean; size: number; error?: string } {
  const clean = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean.startsWith('src/') || clean.includes('..')) {
    return { ok: false, size: 0, error: 'File path must stay inside src/.' };
  }
  try {
    const overrides = loadOverrides();
    overrides[clean] = content;
    saveOverrides(overrides);
    const deleted = loadDeleted().filter((p) => p !== clean);
    saveDeleted(deleted);
    return { ok: true, size: new Blob([content]).size };
  } catch (err) {
    return { ok: false, size: 0, error: err instanceof Error ? err.message : 'Device storage quota exceeded.' };
  }
}

export function deleteDeviceFile(relPath: string): { ok: boolean; error?: string } {
  if (PROTECTED_DELETE.has(relPath)) {
    return { ok: false, error: 'Core bootstrap file cannot be deleted.' };
  }
  const overrides = loadOverrides();
  delete overrides[relPath];
  saveOverrides(overrides);
  const deleted = new Set(loadDeleted());
  deleted.add(relPath);
  saveDeleted(Array.from(deleted));
  return { ok: true };
}

export async function resetDeviceFile(relPath: string): Promise<string | null> {
  const overrides = loadOverrides();
  delete overrides[relPath];
  saveOverrides(overrides);
  const deleted = loadDeleted().filter((p) => p !== relPath);
  saveDeleted(deleted);
  const snap = await getSnapshot();
  return snap[relPath]?.content ?? null;
}

export function getLocalEditsBundle(): Record<string, string> {
  return loadOverrides();
}

export function getLocalEditsCount(): number {
  return Object.keys(loadOverrides()).length;
}

export async function checkStoragePermission(): Promise<{ persisted: boolean; supported: boolean }> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return { persisted: false, supported: false };
  }
  try {
    const persisted = await navigator.storage.persisted();
    return { persisted, supported: true };
  } catch {
    return { persisted: false, supported: false };
  }
}

export async function requestStoragePermission(): Promise<{ granted: boolean; supported: boolean }> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { granted: false, supported: false };
  }
  try {
    const granted = await navigator.storage.persist();
    return { granted, supported: true };
  } catch {
    return { granted: false, supported: false };
  }
}
