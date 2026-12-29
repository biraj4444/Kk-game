import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Code2,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  Layers,
  Minus,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  WrapText,
  X,
} from 'lucide-react';
import { MiniPreview3D, PreviewSubject } from '../components/MiniPreview3D';
import {
  BalanceSettings,
  CameraPerspective,
  DEFAULT_BALANCE_SETTINGS,
  DEFAULT_EDITOR_SETTINGS,
  DEFAULT_MOTION_SETTINGS,
  DEFAULT_WORLD_MOOD,
  loadEditorSettings,
  MotionSettings,
  saveEditorSettings,
  StudioEditorSettings,
  TimeOfDayPreset,
  WorldMoodSettings,
} from '../game/gameConfig';
import { PLUGIN_API_REFERENCE, STARTER_MOD_TEMPLATES } from '../game/modTemplates';
import {
  createDefaultSceneObject,
  exportSceneObjectsAsModCode,
  SCENE_OBJECT_CATALOG,
  SceneObjectKind,
  SceneObjectRecord,
} from '../game/sceneObjects';
import {
  checkStoragePermission,
  deleteDeviceFile,
  DeviceWorkspaceFile,
  getLocalEditsBundle,
  getLocalEditsCount,
  listDeviceFiles,
  readDeviceFile,
  requestStoragePermission,
  resetDeviceFile,
  writeDeviceFile,
} from '../game/studioDeviceStore';
import {
  CharacterGender,
  CustomModelRecord,
  DEFAULT_GRAPHICS_OVERRIDES,
  DressCodeId,
  GraphicsOverrides,
  ModCategory,
  ModFileRecord,
} from '../game/types';

type StudioSection = 'files' | 'extensions' | 'builder' | 'motion';

type WorkspaceFile = DeviceWorkspaceFile;

interface AdminStudioPageProps {
  gender: CharacterGender;
  dressCode: DressCodeId;
  activeCustomHero: CustomModelRecord | null;
  mods: ModFileRecord[];
  onSaveMod: (m: ModFileRecord) => void;
  onToggleMod: (id: string) => void;
  onDeleteMod: (id: string) => void;
  onReplaceMods: (next: ModFileRecord[]) => void;
  sceneObjects: SceneObjectRecord[];
  onSceneObjectsChange: (next: SceneObjectRecord[]) => void;
  balanceSettings: BalanceSettings;
  onBalanceChange: (b: BalanceSettings) => void;
  motionSettings: MotionSettings;
  onMotionChange: (m: MotionSettings) => void;
  worldMood: WorldMoodSettings;
  onWorldMoodChange: (w: WorldMoodSettings) => void;
  graphics: GraphicsOverrides;
  onGraphicsChange: (g: GraphicsOverrides) => void;
  onBackHome: () => void;
  onOpenAssets: () => void;
  onStartGame: () => void;
}

const FILE_ROLE_HINTS: Record<string, string> = {
  'src/game/world.ts': 'Map, trees, roads, creek & buildings',
  'src/game/characters.ts': 'Man, woman, outfits & animals',
  'src/game/engine.ts': 'Core 3D loop, AI, shooting & FPP/TPP',
  'src/game/gameConfig.ts': 'Motion, Day/Night & combat balance',
  'src/game/types.ts': 'Weapons, stats & shared types',
  'src/game/textures.ts': 'PBR bark, grass, wall & sign textures',
  'src/game/vfx.ts': 'Tracers, muzzle flash, smoke & shells',
  'src/game/audio.ts': 'Gunshots, ambience & footsteps audio',
  'src/game/sceneObjects.ts': 'Scene Builder object presets',
  'src/game/modRuntime.ts': 'Runtime plugin/extension loader',
  'src/game/modStorage.ts': 'Saved mods, models & settings storage',
  'src/game/modTemplates.ts': 'Starter JS extension templates',
  'src/components/GameHud.tsx': 'HUD, buttons, crosshair & ammo',
  'src/components/FreehandJoystick.tsx': 'Circle movement joystick',
  'src/components/Minimap.tsx': 'Circular radar minimap',
  'src/components/MiniPreview3D.tsx': '360° 3D mini preview turntable',
  'src/components/ModalOverlays.tsx': 'Pause, victory & game over screens',
  'src/components/LandscapeGuard.tsx': 'Horizontal screen rotation prompt',
  'src/pages/HomePage.tsx': 'Game homepage & menu',
  'src/pages/LoadingPage.tsx': 'Boot loading screen',
  'src/pages/AssetsPage.tsx': '3D hero & dress code uploader',
  'src/pages/AdminStudioPage.tsx': 'This Admin Studio editor',
  'src/App.tsx': 'Page router & app state',
  'src/index.css': 'Global Tailwind styles & fonts',
  'src/main.tsx': 'React entry point',
};

function getCursorLineCol(text: string, pos: number): { line: number; col: number } {
  const safePos = Math.max(0, Math.min(text.length, pos));
  const slice = text.slice(0, safePos);
  const lastNl = slice.lastIndexOf('\n');
  let line = 1;
  for (let i = 0; i < slice.length; i++) {
    if (slice.charCodeAt(i) === 10) line++;
  }
  const col = safePos - lastNl;
  return { line, col };
}

export const AdminStudioPage: React.FC<AdminStudioPageProps> = ({
  gender,
  dressCode,
  activeCustomHero,
  mods,
  onSaveMod,
  onToggleMod,
  onDeleteMod,
  onReplaceMods,
  sceneObjects,
  onSceneObjectsChange,
  balanceSettings,
  onBalanceChange,
  motionSettings,
  onMotionChange,
  worldMood,
  onWorldMoodChange,
  graphics,
  onGraphicsChange,
  onBackHome,
  onOpenAssets,
  onStartGame,
}) => {
  const [section, setSection] = useState<StudioSection>('files');
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [storageMode, setStorageMode] = useState<'server' | 'device'>('server');
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [showPermissions, setShowPermissions] = useState(false);
  const [localFolderLabel, setLocalFolderLabel] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [showFileDrawer, setShowFileDrawer] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string>('src/game/gameConfig.ts');
  const [editorCode, setEditorCode] = useState('');
  const [savedCode, setSavedCode] = useState('');
  const [dirty, setDirty] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [newFileName, setNewFileName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const importCodeInputRef = useRef<HTMLInputElement | null>(null);

  // Persisted editor screen settings
  const [editorSettings, setEditorSettings] = useState<StudioEditorSettings>(() => loadEditorSettings());
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  // Editor find bar
  const [showFind, setShowFind] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findCursor, setFindCursor] = useState(0);
  const codeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  // Extension editor state
  const [activeMod, setActiveMod] = useState<ModFileRecord | null>(mods[0] ?? null);
  const [savedModCode, setSavedModCode] = useState<string>(mods[0]?.code ?? '');

  // Scene Builder state
  const [selectedObjId, setSelectedObjId] = useState<string | null>(sceneObjects[0]?.id ?? null);
  const selectedSceneObj = sceneObjects.find((o) => o.id === selectedObjId) ?? null;

  // 3D Mini Preview state
  const [previewSubject, setPreviewSubject] = useState<PreviewSubject>('hero');
  const [previewTime, setPreviewTime] = useState<TimeOfDayPreset>(worldMood.timeOfDay);

  const updateEditorSettings = (patch: Partial<StudioEditorSettings>) => {
    setEditorSettings((prev) => {
      const next = { ...prev, ...patch };
      saveEditorSettings(next);
      return next;
    });
  };

  const activeEditorText =
    section === 'files' ? editorCode : section === 'extensions' ? (activeMod?.code ?? '') : '';
  const activeIsDirty =
    section === 'files'
      ? dirty
      : section === 'extensions' && activeMod
        ? activeMod.code !== savedModCode
        : false;

  const totalLines = useMemo(() => {
    if (!activeEditorText) return 1;
    let count = 1;
    for (let i = 0; i < activeEditorText.length; i++) {
      if (activeEditorText.charCodeAt(i) === 10) count++;
    }
    return count;
  }, [activeEditorText]);

  const activeBytes = useMemo(() => new Blob([activeEditorText]).size, [activeEditorText]);

  const findMatches = useMemo(() => {
    const q = findQuery;
    if (!q) return [];
    const haystack = activeEditorText.toLowerCase();
    const needle = q.toLowerCase();
    const hits: number[] = [];
    let idx = haystack.indexOf(needle, 0);
    while (idx !== -1 && hits.length < 500) {
      hits.push(idx);
      idx = haystack.indexOf(needle, idx + Math.max(1, needle.length));
    }
    return hits;
  }, [activeEditorText, findQuery]);

  const jumpToMatch = (matchIdx: number) => {
    if (!findMatches.length || !codeTextareaRef.current) return;
    const wrapped = ((matchIdx % findMatches.length) + findMatches.length) % findMatches.length;
    setFindCursor(wrapped);
    const start = findMatches[wrapped];
    const end = start + findQuery.length;
    const ta = codeTextareaRef.current;
    ta.focus();
    ta.setSelectionRange(start, end);
    setCursorPos(getCursorLineCol(activeEditorText, start));
  };

  const handleEditorKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    value: string,
    onChange: (nextVal: string) => void
  ) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const indent = ' '.repeat(editorSettings.tabSize);
      const next = value.slice(0, start) + indent + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = start + indent.length;
        ta.selectionEnd = start + indent.length;
        setCursorPos(getCursorLineCol(next, start + indent.length));
      });
    }
  };

  const syncGutterScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    if (gutterRef.current) {
      gutterRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  };

  const loadTree = async () => {
    try {
      const res = await fetch('/api/studio/tree');
      if (!res.ok) throw new Error('API unavailable');
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) throw new Error('Not JSON');
      const data = (await res.json()) as { ok: boolean; files?: WorkspaceFile[]; error?: string };
      if (data.ok && Array.isArray(data.files) && data.files.length > 0) {
        setStorageMode('server');
        setFiles(data.files);
        return 'server' as const;
      }
      throw new Error(data.error ?? 'Empty file list');
    } catch {
      const localList = await listDeviceFiles();
      setStorageMode('device');
      setFiles(localList);
      return 'device' as const;
    }
  };

  const openFile = async (relPath: string, forceMode?: 'server' | 'device') => {
    setLoadingFile(true);
    const activeMode = forceMode ?? storageMode;
    try {
      if (activeMode === 'server') {
        const res = await fetch(`/api/studio/file?path=${encodeURIComponent(relPath)}`);
        if (!res.ok) throw new Error('Read failed');
        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) throw new Error('Not JSON');
        const data = (await res.json()) as { ok: boolean; content?: string; error?: string };
        if (data.ok && typeof data.content === 'string') {
          setSelectedPath(relPath);
          setEditorCode(data.content);
          setSavedCode(data.content);
          setDirty(false);
          setCursorPos({ line: 1, col: 1 });
          return;
        }
        throw new Error(data.error ?? 'Failed to read file.');
      }
      throw new Error('Use device fallback');
    } catch {
      const local = await readDeviceFile(relPath);
      if (local.ok && typeof local.content === 'string') {
        setStorageMode('device');
        setSelectedPath(relPath);
        setEditorCode(local.content);
        setSavedCode(local.content);
        setDirty(false);
        setCursorPos({ line: 1, col: 1 });
      } else {
        setStatusMsg({ kind: 'err', text: local.error ?? 'Could not open file on this device.' });
      }
    } finally {
      setLoadingFile(false);
    }
  };

  const saveCurrentFile = async () => {
    if (storageMode === 'server') {
      try {
        const res = await fetch('/api/studio/file', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: selectedPath, content: editorCode }),
        });
        const contentType = res.headers.get('content-type') ?? '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { ok: boolean; error?: string; size?: number };
          if (data.ok) {
            setSavedCode(editorCode);
            setDirty(false);
            setStatusMsg({ kind: 'ok', text: `Saved ${selectedPath} (${data.size ?? 0} bytes).` });
            void loadTree();
            return;
          }
        }
      } catch {
        // fall through to device save
      }
    }
    const localRes = writeDeviceFile(selectedPath, editorCode);
    if (localRes.ok) {
      setStorageMode('device');
      setSavedCode(editorCode);
      setDirty(false);
      setFiles(await listDeviceFiles());
      setStatusMsg({ kind: 'ok', text: `Saved ${selectedPath} locally on device (${localRes.size} bytes).` });
    } else {
      setStatusMsg({ kind: 'err', text: localRes.error ?? 'Could not save file on device.' });
    }
  };

  const revertActive = () => {
    if (section === 'files') {
      setEditorCode(savedCode);
      setDirty(false);
      setStatusMsg({ kind: 'ok', text: `Reverted ${selectedPath} to last saved version.` });
    } else if (section === 'extensions' && activeMod) {
      setActiveMod({ ...activeMod, code: savedModCode });
      setStatusMsg({ kind: 'ok', text: `Reverted ${activeMod.name} to last saved code.` });
    }
  };

  const saveCurrentMod = () => {
    if (!activeMod) return;
    onSaveMod({ ...activeMod, updatedAt: Date.now() });
    setSavedModCode(activeMod.code);
    setPreviewSubject('custom_code');
    setStatusMsg({ kind: 'ok', text: `Saved ${activeMod.name} — active on next game launch.` });
  };

  const createNewFile = async () => {
    const clean = newFileName.trim().replace(/^\/+/, '');
    if (!clean) return;
    const targetPath = clean.startsWith('src/') ? clean : `src/game/custom/${clean}`;
    const template = `// Created in Underworld Admin Studio\nexport const moduleInfo = {\n  name: '${clean}',\n  createdAt: '${new Date().toISOString()}',\n};\n`;
    if (storageMode === 'server') {
      try {
        const res = await fetch('/api/studio/file', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: targetPath, content: template }),
        });
        const contentType = res.headers.get('content-type') ?? '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { ok: boolean; error?: string };
          if (data.ok) {
            setShowNewFile(false);
            setNewFileName('');
            await loadTree();
            await openFile(targetPath, 'server');
            setStatusMsg({ kind: 'ok', text: `Created ${targetPath}` });
            return;
          }
        }
      } catch {
        // fall through to device store
      }
    }
    const localRes = writeDeviceFile(targetPath, template);
    if (localRes.ok) {
      setStorageMode('device');
      setShowNewFile(false);
      setNewFileName('');
      setFiles(await listDeviceFiles());
      await openFile(targetPath, 'device');
      setStatusMsg({ kind: 'ok', text: `Created ${targetPath} locally on device.` });
    } else {
      setStatusMsg({ kind: 'err', text: localRes.error ?? 'Failed to create file.' });
    }
  };

  const deleteCurrentFile = async () => {
    const info = files.find((f) => f.path === selectedPath);
    if (!info || info.protectedDelete) return;
    if (storageMode === 'server') {
      try {
        const res = await fetch(`/api/studio/file?path=${encodeURIComponent(selectedPath)}`, { method: 'DELETE' });
        const contentType = res.headers.get('content-type') ?? '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { ok: boolean; error?: string };
          if (data.ok) {
            setStatusMsg({ kind: 'ok', text: `Deleted ${selectedPath}` });
            setEditorCode('');
            setSavedCode('');
            setDirty(false);
            await loadTree();
            return;
          }
        }
      } catch {
        // fall through
      }
    }
    const res = deleteDeviceFile(selectedPath);
    if (res.ok) {
      setStatusMsg({ kind: 'ok', text: `Removed ${selectedPath} from device view.` });
      setEditorCode('');
      setSavedCode('');
      setDirty(false);
      setFiles(await listDeviceFiles());
    } else {
      setStatusMsg({ kind: 'err', text: res.error ?? 'Delete failed.' });
    }
  };

  const handleGrantStoragePermission = async () => {
    const result = await requestStoragePermission();
    setStoragePersisted(result.granted);
    setStatusMsg({
      kind: result.granted ? 'ok' : 'err',
      text: result.granted
        ? 'Persistent device storage permission granted — edits & 3D models are protected.'
        : result.supported
          ? 'Browser kept standard storage mode (you can still use Backup/Export anytime).'
          : 'Persistent storage API not exposed on this WebView — localStorage & backups still work.',
    });
  };

  const handleRequestFolderAccess = async () => {
    const w = window as Window & { showDirectoryPicker?: () => Promise<{ name: string }> };
    if (!w.showDirectoryPicker) {
      importCodeInputRef.current?.click();
      return;
    }
    try {
      const dir = await w.showDirectoryPicker();
      setLocalFolderLabel(dir.name);
      setStatusMsg({ kind: 'ok', text: `Folder access granted for "${dir.name}". Use Import to load files.` });
    } catch {
      setStatusMsg({ kind: 'err', text: 'Folder permission cancelled or not permitted on this device.' });
    }
  };

  const handleImportCodeFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;
    let imported = 0;
    let lastPath = '';
    for (const file of picked) {
      const text = await file.text();
      const targetPath = `src/game/custom/${file.name}`;
      const r = writeDeviceFile(targetPath, text);
      if (r.ok) {
        imported++;
        lastPath = targetPath;
      }
    }
    setStorageMode('device');
    setFiles(await listDeviceFiles());
    if (lastPath) {
      await openFile(lastPath, 'device');
    }
    setStatusMsg({ kind: 'ok', text: `Imported ${imported} file(s) from device into src/game/custom/.` });
  };

  const handleResetDeviceFile = async () => {
    const orig = await resetDeviceFile(selectedPath);
    if (orig !== null) {
      setEditorCode(orig);
      setSavedCode(orig);
      setDirty(false);
      setFiles(await listDeviceFiles());
      setStatusMsg({ kind: 'ok', text: `Restored original snapshot of ${selectedPath}.` });
    }
  };

  const exportLocalEditsJson = () => {
    const edits = getLocalEditsBundle();
    const blob = new Blob([JSON.stringify({ app: 'Hidden Underworld', edits }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `underworld-code-edits-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg({ kind: 'ok', text: `Exported ${Object.keys(edits).length} locally edited file(s).` });
  };

  const downloadFileCopy = () => {
    const text = section === 'extensions' && activeMod ? activeMod.code : editorCode;
    const filename =
      section === 'extensions' && activeMod
        ? activeMod.name
        : selectedPath.split('/').pop() || 'file.ts';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportFullBackup = () => {
    const bundle = {
      app: 'Hidden Underworld',
      version: 1,
      exportedAt: new Date().toISOString(),
      mods,
      sceneObjects,
      motionSettings,
      worldMood,
      graphics,
      balanceSettings,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `underworld-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg({ kind: 'ok', text: 'Exported full studio backup (mods, scene layout, settings & balance).' });
  };

  const importFullBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        mods?: ModFileRecord[];
        sceneObjects?: SceneObjectRecord[];
        motionSettings?: MotionSettings;
        worldMood?: WorldMoodSettings;
        graphics?: GraphicsOverrides;
        balanceSettings?: BalanceSettings;
      };
      if (Array.isArray(parsed.mods)) {
        const cleanMods = parsed.mods.filter(
          (m) => m && typeof m.id === 'string' && typeof m.name === 'string' && typeof m.code === 'string'
        );
        onReplaceMods(cleanMods);
        setActiveMod(cleanMods[0] ?? null);
        setSavedModCode(cleanMods[0]?.code ?? '');
      }
      if (Array.isArray(parsed.sceneObjects)) {
        const cleanObjs = parsed.sceneObjects.filter(
          (o) => o && typeof o.id === 'string' && typeof o.kind === 'string' && typeof o.x === 'number' && typeof o.z === 'number'
        );
        onSceneObjectsChange(cleanObjs);
        setSelectedObjId(cleanObjs[0]?.id ?? null);
      }
      if (parsed.motionSettings) onMotionChange({ ...DEFAULT_MOTION_SETTINGS, ...parsed.motionSettings });
      if (parsed.worldMood) onWorldMoodChange({ ...DEFAULT_WORLD_MOOD, ...parsed.worldMood });
      if (parsed.graphics) onGraphicsChange({ ...DEFAULT_GRAPHICS_OVERRIDES, ...parsed.graphics });
      if (parsed.balanceSettings) onBalanceChange({ ...DEFAULT_BALANCE_SETTINGS, ...parsed.balanceSettings });
      setStatusMsg({ kind: 'ok', text: `Imported backup from ${file.name}.` });
    } catch {
      setStatusMsg({ kind: 'err', text: 'Invalid backup JSON file.' });
    }
  };

  // Scene Builder actions
  const addSceneObject = (kind: SceneObjectKind) => {
    const created = createDefaultSceneObject(kind, sceneObjects.length);
    const next = [...sceneObjects, created];
    onSceneObjectsChange(next);
    setSelectedObjId(created.id);
    setPreviewSubject('scene_object');
    setStatusMsg({ kind: 'ok', text: `Placed ${created.label} at (${created.x}, ${created.z}).` });
  };

  const updateSelectedSceneObject = (patch: Partial<SceneObjectRecord>) => {
    if (!selectedSceneObj) return;
    const next = sceneObjects.map((o) => (o.id === selectedSceneObj.id ? { ...o, ...patch } : o));
    onSceneObjectsChange(next);
  };

  const duplicateSelectedSceneObject = () => {
    if (!selectedSceneObj) return;
    const copy: SceneObjectRecord = {
      ...selectedSceneObj,
      id: `obj_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      label: `${selectedSceneObj.label} Copy`,
      x: +(selectedSceneObj.x + 4).toFixed(1),
      z: +(selectedSceneObj.z + 2).toFixed(1),
    };
    onSceneObjectsChange([...sceneObjects, copy]);
    setSelectedObjId(copy.id);
    setPreviewSubject('scene_object');
  };

  const deleteSceneObject = (id: string) => {
    const next = sceneObjects.filter((o) => o.id !== id);
    onSceneObjectsChange(next);
    if (selectedObjId === id) setSelectedObjId(next[0]?.id ?? null);
  };

  const exportBuilderToExtension = () => {
    if (sceneObjects.length === 0) {
      setStatusMsg({ kind: 'err', text: 'Place at least one object before exporting.' });
      return;
    }
    const mod: ModFileRecord = {
      id: `mod_scene_${Date.now()}`,
      name: `scene_layout_${mods.length + 1}.js`,
      category: 'map',
      enabled: false, // off by default so objects aren't doubled while still in Scene Builder
      description: `Converted from ${sceneObjects.length} Scene Builder objects`,
      updatedAt: Date.now(),
      code: exportSceneObjectsAsModCode(sceneObjects),
    };
    onSaveMod(mod);
    setActiveMod(mod);
    setSavedModCode(mod.code);
    setSection('extensions');
    setPreviewSubject('custom_code');
    setStatusMsg({ kind: 'ok', text: `Converted layout to ${mod.name} (disabled to avoid duplicates).` });
  };

  useEffect(() => {
    void (async () => {
      const detected = await loadTree();
      await openFile('src/game/gameConfig.ts', detected);
      const perm = await checkStoragePermission();
      setStoragePersisted(perm.persisted);
    })();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (section === 'files') {
          e.preventDefault();
          void saveCurrentFile();
        } else if (section === 'extensions' && activeMod) {
          e.preventDefault();
          saveCurrentMod();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (section === 'files' || section === 'extensions') {
          e.preventDefault();
          setShowFind(true);
          requestAnimationFrame(() => findInputRef.current?.focus());
        }
      } else if (e.key === 'Escape') {
        setShowFind(false);
        setShowSettingsMenu(false);
        setShowFileDrawer(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const folderList = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) set.add(f.folder);
    return Array.from(set).sort();
  }, [files]);

  const groupedFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = files.filter((f) => {
      if (folderFilter !== 'all' && f.folder !== folderFilter) return false;
      if (!q) return true;
      const hint = (FILE_ROLE_HINTS[f.path] ?? '').toLowerCase();
      return f.path.toLowerCase().includes(q) || hint.includes(q);
    });
    const map = new Map<string, WorkspaceFile[]>();
    for (const f of filtered) {
      const list = map.get(f.folder) ?? [];
      list.push(f);
      map.set(f.folder, list);
    }
    return Array.from(map.entries());
  }, [files, search, folderFilter]);

  const selectedFileMeta = files.find((f) => f.path === selectedPath);
  const isCodeSection = section === 'files' || section === 'extensions';

  // Compute responsive main workspace layout smoothly based on collapsed panels
  const leftOpen = editorSettings.showSidebar && (isCodeSection || section === 'builder');
  const rightOpen = editorSettings.showPreview;

  const lineNumberText = useMemo(() => {
    if (!editorSettings.showLineNumbers) return '';
    const maxShow = Math.min(totalLines, 4000);
    const arr: string[] = new Array(maxShow);
    for (let i = 0; i < maxShow; i++) arr[i] = String(i + 1);
    return arr.join('\n');
  }, [editorSettings.showLineNumbers, totalLines]);

  const renderFindBar = () =>
    showFind ? (
      <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-[#101823] px-3 py-1.5 text-xs">
        <Search className="h-3.5 w-3.5 text-amber-300" />
        <input
          ref={findInputRef}
          type="text"
          value={findQuery}
          onChange={(e) => {
            setFindQuery(e.target.value);
            setFindCursor(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              jumpToMatch(findCursor + (e.shiftKey ? -1 : 1));
            }
          }}
          placeholder="Find in file... (Enter next, Shift+Enter prev)"
          className="min-w-0 flex-1 rounded border border-white/15 bg-black/50 px-2 py-1 font-mono-num text-[11px] text-white focus:border-amber-400 focus:outline-none"
        />
        <span className="shrink-0 font-mono-num text-[10px] text-slate-400">
          {findMatches.length > 0 ? `${findCursor + 1}/${findMatches.length}` : findQuery ? '0 hits' : ''}
        </span>
        <button
          type="button"
          onClick={() => jumpToMatch(findCursor - 1)}
          className="rounded border border-white/12 px-2 py-0.5 text-[10px] text-slate-200 hover:border-amber-400/50"
        >
          Prev
        </button>
        <button
          type="button"
          onClick={() => jumpToMatch(findCursor + 1)}
          className="rounded border border-white/12 px-2 py-0.5 text-[10px] text-slate-200 hover:border-amber-400/50"
        >
          Next
        </button>
        <button
          type="button"
          onClick={() => setShowFind(false)}
          className="rounded p-0.5 text-slate-400 hover:text-white"
          aria-label="Close find"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    ) : null;

  return (
    <div className="studio-interactive flex h-[100dvh] w-full flex-col overflow-hidden bg-[#070b10] text-slate-100">
      <input
        ref={backupInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => void importFullBackup(e)}
      />
      <input
        ref={importCodeInputRef}
        type="file"
        multiple
        accept=".ts,.tsx,.js,.jsx,.css,.json,.md,.txt"
        className="hidden"
        onChange={(e) => void handleImportCodeFiles(e)}
      />

      {/* Top Studio Navigation Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/12 bg-[#0b1118] px-3 py-2 sm:px-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-400/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Home</span>
          </button>
          <div className="hidden xl:block">
            <div className="font-display text-base font-bold leading-tight tracking-wide text-white">
              Admin Studio
            </div>
            <div className="text-[10px] text-slate-400">
              Code · Extensions · Scene Builder · Balance
            </div>
          </div>
        </div>

        {/* Center section switcher */}
        <nav className="flex gap-1 overflow-x-auto rounded-lg border border-white/10 bg-black/45 p-1">
          {(
            [
              { id: 'files', label: 'Files', icon: Code2 },
              { id: 'extensions', label: 'Extensions', icon: Sparkles },
              { id: 'builder', label: 'Scene Builder', icon: Layers },
              { id: 'motion', label: 'World & Balance', icon: Sliders },
            ] as { id: StudioSection; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSection(s.id);
                  if (s.id === 'builder' && selectedSceneObj) {
                    setPreviewSubject('scene_object');
                  }
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 ${
                  section === s.id
                    ? 'bg-[#e28d34] text-[#0c1014]'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenAssets}
            className="hidden items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-400/50 md:flex"
          >
            <Box className="h-3.5 w-3.5 text-amber-300" />
            3D Assets
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            title="Import backup JSON"
            className="hidden items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:border-amber-400/50 lg:flex"
          >
            <Upload className="h-3.5 w-3.5" />
            Import
          </button>
          <button
            type="button"
            onClick={onStartGame}
            className="flex items-center gap-1.5 rounded-lg bg-[#e28d34] px-3 py-1.5 text-xs font-bold text-[#0c1014] transition-colors hover:bg-[#f0a04a]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Test Game</span>
          </button>
        </div>
      </header>

      {/* Status notification strip */}
      {statusMsg && (
        <div
          className={`flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-1.5 text-xs ${
            statusMsg.kind === 'ok' ? 'bg-emerald-950/45 text-emerald-200' : 'bg-red-950/45 text-red-200'
          }`}
        >
          <span className="truncate pr-4">{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Flexible Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* ================= SECTION 1: PROJECT FILES ================= */}
        {section === 'files' && (
          <>
            {leftOpen && (
              <aside className="flex w-72 shrink-0 flex-col overflow-hidden border-r border-white/10 bg-[#0a1017]">
                <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    All Files ({files.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowNewFile((v) => !v)}
                      title="Create new file"
                      className="rounded border border-white/12 bg-white/5 p-1 text-amber-300 hover:bg-amber-500/15"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadTree()}
                      title="Refresh file list"
                      className="rounded border border-white/12 bg-white/5 p-1 text-slate-300 hover:text-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2 border-b border-white/10 p-2.5">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search file or feature (e.g. world, hero)..."
                    className="w-full rounded border border-white/12 bg-black/45 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setFolderFilter('all')}
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        folderFilter === 'all' ? 'bg-[#e28d34] text-[#0c1014]' : 'bg-white/5 text-slate-300 hover:text-white'
                      }`}
                    >
                      All
                    </button>
                    {folderList.map((folder) => {
                      const shortName = folder === 'src' ? 'src/' : folder.replace('src/', '');
                      return (
                        <button
                          key={folder}
                          type="button"
                          onClick={() => setFolderFilter(folder)}
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            folderFilter === folder ? 'bg-[#e28d34] text-[#0c1014]' : 'bg-white/5 text-slate-300 hover:text-white'
                          }`}
                        >
                          {shortName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {showNewFile && (
                  <div className="flex gap-1 border-b border-white/10 bg-black/40 p-2">
                    <input
                      type="text"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void createNewFile();
                      }}
                      placeholder="src/game/custom/newZone.ts"
                      className="min-w-0 flex-1 rounded border border-white/15 bg-[#070b10] px-2 py-1 font-mono-num text-[11px] text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void createNewFile()}
                      className="rounded bg-[#e28d34] px-2.5 py-1 text-[11px] font-bold text-[#0c1014]"
                    >
                      Add
                    </button>
                  </div>
                )}

                <div className="flex-1 space-y-3 overflow-y-auto p-2.5">
                  {groupedFiles.length === 0 ? (
                    <div className="rounded-lg border border-white/10 bg-black/30 p-3 text-center text-[11px] leading-relaxed text-slate-400">
                      <p>No files matched or the Studio File API is unavailable on this link.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setFolderFilter('all');
                          void loadTree();
                        }}
                        className="mt-2 rounded bg-[#e28d34] px-3 py-1 text-[11px] font-bold text-[#0c1014]"
                      >
                        Reload Files
                      </button>
                    </div>
                  ) : (
                    groupedFiles.map(([folder, list]) => (
                      <div key={folder}>
                        <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          <span className="flex items-center gap-1.5">
                            <FolderOpen className="h-3 w-3 text-amber-400/80" />
                            {folder}
                          </span>
                          <span className="font-mono-num text-[9px] text-slate-500">{list.length}</span>
                        </div>
                        <div className="space-y-0.5">
                          {list.map((f) => (
                            <button
                              key={f.path}
                              type="button"
                              onClick={() => void openFile(f.path)}
                              className={`block w-full rounded-md px-2 py-1.5 text-left transition-colors ${
                                f.path === selectedPath
                                  ? 'bg-amber-500/20 text-amber-100'
                                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 font-mono-num text-[11px]">
                                <span className="truncate font-semibold">{f.name}</span>
                                <span className="shrink-0 text-[9px] text-slate-500">
                                  {(f.size / 1024).toFixed(1)}k
                                </span>
                              </div>
                              {FILE_ROLE_HINTS[f.path] && (
                                <div className="truncate text-[10px] text-slate-400">
                                  {FILE_ROLE_HINTS[f.path]}
                                </div>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </aside>
            )}

            <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#06090e]">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#0d141d] px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFileDrawer(true)}
                    className="flex shrink-0 items-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>All Files ({files.length})</span>
                  </button>
                  <span className="truncate font-mono-num text-xs text-slate-100">{selectedPath}</span>
                  {dirty && (
                    <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                      Modified
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowPermissions(true)}
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold ${
                      storageMode === 'server'
                        ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                        : 'border-sky-400/45 bg-sky-500/15 text-sky-200'
                    }`}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    <span className="hidden sm:inline">
                      {storageMode === 'server' ? 'Server R/W' : 'Device Mode'}
                    </span>
                  </button>
                  {storageMode === 'device' && selectedFileMeta?.modifiedLocally && (
                    <button
                      type="button"
                      onClick={() => void handleResetDeviceFile()}
                      title="Restore original file snapshot"
                      className="rounded border border-white/15 px-2 py-1 text-[10px] text-slate-200 hover:border-amber-400/50"
                    >
                      Original
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={downloadFileCopy}
                    title="Download file copy"
                    className="rounded border border-white/15 p-1.5 text-slate-300 hover:border-white/30 hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  {selectedFileMeta && !selectedFileMeta.protectedDelete && (
                    <button
                      type="button"
                      onClick={() => void deleteCurrentFile()}
                      title="Delete file"
                      className="rounded border border-white/15 p-1.5 text-slate-400 hover:border-red-400/50 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {renderFindBar()}

              <div className="relative flex min-h-0 flex-1 overflow-hidden">
                {editorSettings.showLineNumbers && (
                  <div
                    ref={gutterRef}
                    aria-hidden="true"
                    className="select-none overflow-hidden border-r border-white/10 bg-[#080d14] px-2.5 py-4 text-right font-mono-num text-slate-600"
                    style={{ fontSize: `${editorSettings.fontSize}px`, lineHeight: 1.6 }}
                  >
                    <pre className="m-0">{lineNumberText}</pre>
                  </div>
                )}
                <textarea
                  ref={codeTextareaRef}
                  value={loadingFile ? '// Loading file...' : editorCode}
                  onChange={(e) => {
                    setEditorCode(e.target.value);
                    setDirty(true);
                    setCursorPos(getCursorLineCol(e.target.value, e.target.selectionStart));
                  }}
                  onKeyDown={(e) =>
                    handleEditorKeyDown(e, editorCode, (next) => {
                      setEditorCode(next);
                      setDirty(true);
                    })
                  }
                  onClick={(e) => setCursorPos(getCursorLineCol(editorCode, e.currentTarget.selectionStart))}
                  onKeyUp={(e) => setCursorPos(getCursorLineCol(editorCode, e.currentTarget.selectionStart))}
                  onScroll={syncGutterScroll}
                  wrap={editorSettings.wordWrap ? 'soft' : 'off'}
                  spellCheck={false}
                  style={{ fontSize: `${editorSettings.fontSize}px`, lineHeight: 1.6 }}
                  className="studio-selectable min-w-0 flex-1 resize-none overflow-auto bg-[#06090e] p-4 font-mono-num text-emerald-100 focus:outline-none"
                />
              </div>
            </section>
          </>
        )}

        {/* ================= SECTION 2: EXTENSIONS ================= */}
        {section === 'extensions' && (
          <>
            {leftOpen && (
              <aside className="flex w-64 shrink-0 flex-col overflow-hidden border-r border-white/10 bg-[#0a1017]">
                <div className="flex items-center justify-between border-b border-white/10 p-3">
                  <span className="text-xs font-semibold text-slate-200">Runtime Mods ({mods.length})</span>
                  <button
                    type="button"
                    onClick={() => {
                      const m: ModFileRecord = {
                        id: `mod_${Date.now()}`,
                        name: `custom_extension_${mods.length + 1}.js`,
                        category: 'map',
                        enabled: true,
                        description: 'Isolated module with live mini preview',
                        updatedAt: Date.now(),
                        code: `// Design a new landmark, prop, or building & preview it live!\napi.addBox({ x: 0, y: 1.5, z: 0, w: 4, h: 3, d: 4, color: '#4f5d6b', collide: true });\napi.addBox({ x: 0, y: 3.3, z: 0, w: 4.5, h: 0.4, d: 4.5, color: '#2b3238' });\napi.addLight({ x: 0, y: 2.2, z: 2.8, color: '#ffbb66', intensity: 22, distance: 18 });`,
                      };
                      onSaveMod(m);
                      setActiveMod(m);
                      setSavedModCode(m.code);
                      setPreviewSubject('custom_code');
                    }}
                    className="flex items-center gap-1 rounded bg-[#e28d34] px-2 py-1 text-[10px] font-bold text-[#0c1014] hover:bg-[#f0a04a]"
                  >
                    <Plus className="h-3 w-3" /> New
                  </button>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
                  {mods.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => {
                        setActiveMod(m);
                        setSavedModCode(m.code);
                        setPreviewSubject('custom_code');
                      }}
                      className={`cursor-pointer rounded-lg border p-2.5 transition-colors ${
                        activeMod?.id === m.id
                          ? 'border-amber-400/65 bg-amber-500/10'
                          : 'border-white/10 bg-black/30 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono-num text-[11px] font-semibold text-white">{m.name}</span>
                        <input
                          type="checkbox"
                          checked={m.enabled}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => onToggleMod(m.id)}
                          className="accent-amber-400"
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="uppercase">{m.category}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteMod(m.id);
                            if (activeMod?.id === m.id) {
                              setActiveMod(null);
                              setSavedModCode('');
                            }
                          }}
                          className="text-slate-500 hover:text-red-300"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="pt-2">
                    <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Starter Templates
                    </div>
                    {STARTER_MOD_TEMPLATES.map((tpl, idx) => (
                      <button
                        key={tpl.name}
                        type="button"
                        onClick={() => {
                          const created: ModFileRecord = {
                            ...tpl,
                            id: `mod_${Date.now()}_${idx}`,
                            updatedAt: Date.now(),
                          };
                          onSaveMod(created);
                          setActiveMod(created);
                          setSavedModCode(created.code);
                          setPreviewSubject('custom_code');
                          setStatusMsg({ kind: 'ok', text: `Added template ${tpl.name}` });
                        }}
                        className="mb-1.5 block w-full rounded border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-left transition-colors hover:border-amber-400/50"
                      >
                        <div className="truncate font-mono-num text-[11px] text-amber-200">{tpl.name}</div>
                        <div className="truncate text-[10px] text-slate-400">{tpl.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </aside>
            )}

            <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#06090e]">
              {activeMod ? (
                <>
                  <div className="flex items-center gap-2 border-b border-white/10 bg-[#0d141d] px-3 py-2">
                    <input
                      type="text"
                      value={activeMod.name}
                      onChange={(e) => setActiveMod({ ...activeMod, name: e.target.value })}
                      className="min-w-0 flex-1 rounded border border-white/12 bg-black/45 px-2.5 py-1 font-mono-num text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                    <select
                      value={activeMod.category}
                      onChange={(e) => setActiveMod({ ...activeMod, category: e.target.value as ModCategory })}
                      className="rounded border border-white/12 bg-black/55 px-2 py-1 text-xs text-slate-100"
                    >
                      <option value="map">map</option>
                      <option value="graphics">graphics</option>
                      <option value="gameplay">gameplay</option>
                      <option value="character">character</option>
                    </select>
                    <button
                      type="button"
                      onClick={downloadFileCopy}
                      title="Download JS file"
                      className="rounded border border-white/15 p-1.5 text-slate-300 hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {renderFindBar()}

                  <div className="relative flex min-h-0 flex-1 overflow-hidden">
                    {editorSettings.showLineNumbers && (
                      <div
                        ref={gutterRef}
                        aria-hidden="true"
                        className="select-none overflow-hidden border-r border-white/10 bg-[#080d14] px-2.5 py-4 text-right font-mono-num text-slate-600"
                        style={{ fontSize: `${editorSettings.fontSize}px`, lineHeight: 1.6 }}
                      >
                        <pre className="m-0">{lineNumberText}</pre>
                      </div>
                    )}
                    <textarea
                      ref={codeTextareaRef}
                      value={activeMod.code}
                      onChange={(e) => {
                        setActiveMod({ ...activeMod, code: e.target.value });
                        setCursorPos(getCursorLineCol(e.target.value, e.target.selectionStart));
                      }}
                      onKeyDown={(e) =>
                        handleEditorKeyDown(e, activeMod.code, (next) =>
                          setActiveMod({ ...activeMod, code: next })
                        )
                      }
                      onClick={(e) =>
                        setCursorPos(getCursorLineCol(activeMod.code, e.currentTarget.selectionStart))
                      }
                      onKeyUp={(e) =>
                        setCursorPos(getCursorLineCol(activeMod.code, e.currentTarget.selectionStart))
                      }
                      onScroll={syncGutterScroll}
                      wrap={editorSettings.wordWrap ? 'soft' : 'off'}
                      spellCheck={false}
                      style={{ fontSize: `${editorSettings.fontSize}px`, lineHeight: 1.6 }}
                      className="min-w-0 flex-1 resize-none overflow-auto bg-[#06090e] p-4 font-mono-num text-emerald-100 focus:outline-none"
                    />
                  </div>
                  <pre className="shrink-0 overflow-x-auto border-t border-white/10 bg-black/75 px-3 py-2 font-mono-num text-[10px] text-slate-400">
                    {PLUGIN_API_REFERENCE}
                  </pre>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
                  Select an extension or create a new one from the left panel.
                </div>
              )}
            </section>
          </>
        )}

        {/* ================= SECTION 3: VISUAL SCENE BUILDER (NO CODE) ================= */}
        {section === 'builder' && (
          <>
            {leftOpen && (
              <aside className="flex w-64 shrink-0 flex-col overflow-hidden border-r border-white/10 bg-[#0a1017]">
                <div className="border-b border-white/10 p-3">
                  <div className="text-xs font-semibold text-white">Add World Object</div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {SCENE_OBJECT_CATALOG.map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => addSceneObject(item.kind)}
                        className="rounded border border-white/12 bg-black/35 px-2 py-1.5 text-left text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-400/60 hover:text-amber-200"
                      >
                        + {item.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Placed ({sceneObjects.length})
                  </span>
                  {sceneObjects.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSceneObjectsChange([]);
                        setSelectedObjId(null);
                      }}
                      className="text-[10px] text-slate-500 hover:text-red-300"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
                  {sceneObjects.length === 0 ? (
                    <p className="px-1 py-4 text-center text-[11px] leading-relaxed text-slate-500">
                      Click any object above to place buildings, trees, lamps, crates, or vehicles into the live map without coding.
                    </p>
                  ) : (
                    sceneObjects.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          setSelectedObjId(o.id);
                          setPreviewSubject('scene_object');
                        }}
                        className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          selectedObjId === o.id
                            ? 'border-amber-400/65 bg-amber-500/12 text-amber-100'
                            : 'border-white/10 bg-black/30 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium">{o.label}</div>
                          <div className="font-mono-num text-[10px] text-slate-500">
                            {o.kind} · X:{o.x.toFixed(0)} Z:{o.z.toFixed(0)}
                          </div>
                        </div>
                        <span
                          className="ml-2 h-3.5 w-3.5 shrink-0 rounded-full border border-white/20"
                          style={{ backgroundColor: o.color }}
                        />
                      </button>
                    ))
                  )}
                </div>
              </aside>
            )}

            <section className="flex-1 overflow-y-auto bg-[#070b10] p-6">
              <div className="mx-auto max-w-2xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">Visual Scene Builder</h2>
                    <p className="text-xs text-slate-400">
                      Place &amp; tune buildings, props, trees, and lights visually. Automatically saved and loaded with collisions &amp; minimap markers.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={exportBuilderToExtension}
                    className="flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Export as .JS Extension
                  </button>
                </div>

                {selectedSceneObj ? (
                  <div className="space-y-4 rounded-xl border border-white/12 bg-[#0c131b] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                      <input
                        type="text"
                        value={selectedSceneObj.label}
                        onChange={(e) => updateSelectedSceneObject({ label: e.target.value })}
                        className="min-w-0 flex-1 rounded border border-white/12 bg-black/45 px-2.5 py-1.5 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={duplicateSelectedSceneObject}
                          className="flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:border-amber-400/50"
                        >
                          <Copy className="h-3.5 w-3.5" /> Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSceneObject(selectedSceneObj.id)}
                          className="flex items-center gap-1 rounded border border-red-400/35 bg-red-950/30 px-2.5 py-1.5 text-xs text-red-200 hover:bg-red-900/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <label className="block text-xs text-slate-300">
                        <div className="flex justify-between">
                          <span>World X Position (West ↔ East)</span>
                          <span className="font-mono-num text-amber-200">{selectedSceneObj.x.toFixed(1)}m</span>
                        </div>
                        <input
                          type="range"
                          min={-130}
                          max={130}
                          step={0.5}
                          value={selectedSceneObj.x}
                          onChange={(e) => updateSelectedSceneObject({ x: Number(e.target.value) })}
                          className="mt-1.5 w-full accent-amber-400"
                        />
                      </label>

                      <label className="block text-xs text-slate-300">
                        <div className="flex justify-between">
                          <span>World Z Position (North ↔ South)</span>
                          <span className="font-mono-num text-amber-200">{selectedSceneObj.z.toFixed(1)}m</span>
                        </div>
                        <input
                          type="range"
                          min={-130}
                          max={130}
                          step={0.5}
                          value={selectedSceneObj.z}
                          onChange={(e) => updateSelectedSceneObject({ z: Number(e.target.value) })}
                          className="mt-1.5 w-full accent-amber-400"
                        />
                      </label>

                      <label className="block text-xs text-slate-300">
                        <div className="flex justify-between">
                          <span>Rotation Y</span>
                          <span className="font-mono-num text-amber-200">{Math.round(selectedSceneObj.rotY)}°</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          step={5}
                          value={selectedSceneObj.rotY}
                          onChange={(e) => updateSelectedSceneObject({ rotY: Number(e.target.value) })}
                          className="mt-1.5 w-full accent-amber-400"
                        />
                      </label>

                      <label className="block text-xs text-slate-300">
                        <div className="flex justify-between">
                          <span>Object Scale</span>
                          <span className="font-mono-num text-amber-200">{selectedSceneObj.scale.toFixed(2)}×</span>
                        </div>
                        <input
                          type="range"
                          min={0.4}
                          max={2.4}
                          step={0.05}
                          value={selectedSceneObj.scale}
                          onChange={(e) => updateSelectedSceneObject({ scale: Number(e.target.value) })}
                          className="mt-1.5 w-full accent-amber-400"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-3">
                      <label className="flex items-center gap-2 text-xs text-slate-300">
                        <span>Tint / Light Color</span>
                        <input
                          type="color"
                          value={selectedSceneObj.color}
                          onChange={(e) => updateSelectedSceneObject({ color: e.target.value })}
                          className="h-7 w-10 cursor-pointer rounded border border-white/20 bg-transparent"
                        />
                        <span className="font-mono-num text-[11px] text-slate-400">{selectedSceneObj.color}</span>
                      </label>

                      <label className="flex items-center gap-2 text-xs text-slate-300">
                        <input
                          type="checkbox"
                          checked={selectedSceneObj.collide}
                          onChange={(e) => updateSelectedSceneObject({ collide: e.target.checked })}
                          className="h-4 w-4 accent-amber-400"
                        />
                        <span>Solid Collision &amp; Cover</span>
                      </label>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[11px] text-slate-400">
                      Tip: Bridge crossing sits near <span className="font-mono-num text-slate-200">X: -4, Z: 2</span>. City street spans <span className="font-mono-num text-slate-200">X: +10 to +85</span>; dark forest spans <span className="font-mono-num text-slate-200">X: -15 to -95</span>.
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-white/15 bg-[#0c131b]/60 p-10 text-center text-xs text-slate-400">
                    Select an object on the left or click <strong className="text-amber-300">+ Timber Cabin</strong> to start building your custom map layout.
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {/* ================= SECTION 4: MOTION, WORLD & COMBAT BALANCE ================= */}
        {section === 'motion' && (
          <section className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {/* Camera, Aim & Movement */}
              <div className="space-y-4 rounded-xl border border-white/12 bg-[#0c131b] p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Camera &amp; Movement</h2>
                  <button
                    type="button"
                    onClick={() => onMotionChange({ ...DEFAULT_MOTION_SETTINGS })}
                    className="flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-slate-300 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                </div>

                <div>
                  <span className="text-xs text-slate-300">Default View (hotkey V)</span>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {(['fpp', 'tpp'] as CameraPerspective[]).map((cm) => (
                      <button
                        key={cm}
                        type="button"
                        onClick={() => onMotionChange({ ...motionSettings, cameraMode: cm })}
                        className={`rounded-lg border py-2 text-xs font-semibold uppercase ${
                          motionSettings.cameraMode === cm
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-black/30 text-slate-300'
                        }`}
                      >
                        {cm === 'fpp' ? 'FPP Front' : 'TPP Shoulder'}
                      </button>
                    ))}
                  </div>
                </div>

                {(
                  [
                    { key: 'aimSensitivity', label: 'Aim Sensitivity', min: 0.35, max: 2.5, step: 0.05 },
                    { key: 'moveSpeedMult', label: 'Move Speed', min: 0.5, max: 1.8, step: 0.05 },
                    { key: 'sprintSpeedMult', label: 'Sprint Boost', min: 0.6, max: 1.8, step: 0.05 },
                    { key: 'jumpPower', label: 'Jump Force', min: 6.0, max: 13.0, step: 0.2 },
                    { key: 'recoilMult', label: 'Recoil Kick', min: 0.0, max: 1.5, step: 0.05 },
                  ] as { key: keyof MotionSettings; label: string; min: number; max: number; step: number }[]
                ).map((s) => (
                  <label key={s.key} className="block text-xs text-slate-300">
                    <div className="flex justify-between">
                      <span>{s.label}</span>
                      <span className="font-mono-num text-amber-200">{Number(motionSettings[s.key]).toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={Number(motionSettings[s.key])}
                      onChange={(e) => onMotionChange({ ...motionSettings, [s.key]: Number(e.target.value) })}
                      className="mt-1 w-full accent-amber-400"
                    />
                  </label>
                ))}

                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Invert Vertical Look (Y)</span>
                  <input
                    type="checkbox"
                    checked={motionSettings.invertY}
                    onChange={(e) => onMotionChange({ ...motionSettings, invertY: e.target.checked })}
                    className="h-4 w-4 accent-amber-400"
                  />
                </label>
              </div>

              {/* Day / Night & Graphics */}
              <div className="space-y-4 rounded-xl border border-white/12 bg-[#0c131b] p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Day / Night &amp; Visuals</h2>
                  <button
                    type="button"
                    onClick={() => {
                      onWorldMoodChange({ ...DEFAULT_WORLD_MOOD });
                      onGraphicsChange({ ...DEFAULT_GRAPHICS_OVERRIDES });
                      setPreviewTime(DEFAULT_WORLD_MOOD.timeOfDay);
                    }}
                    className="flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-slate-300 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                </div>

                <div>
                  <span className="text-xs text-slate-300">Time of Day (hotkey N)</span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {(['day', 'twilight', 'night'] as TimeOfDayPreset[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          onWorldMoodChange({ ...worldMood, timeOfDay: p });
                          setPreviewTime(p);
                        }}
                        className={`rounded-lg border py-2 text-xs font-semibold capitalize ${
                          worldMood.timeOfDay === p
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-black/30 text-slate-300'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Auto Day → Dusk → Night</span>
                  <input
                    type="checkbox"
                    checked={worldMood.autoCycle}
                    onChange={(e) => onWorldMoodChange({ ...worldMood, autoCycle: e.target.checked })}
                    className="h-4 w-4 accent-amber-400"
                  />
                </label>

                {(
                  [
                    { key: 'exposure', label: 'Exposure', min: 0.5, max: 1.8, step: 0.05 },
                    { key: 'fogDensity', label: 'Fog Density', min: 0.001, max: 0.025, step: 0.001 },
                    { key: 'bloomStrength', label: 'Bloom Glow', min: 0.0, max: 1.0, step: 0.04 },
                    { key: 'grainStrength', label: 'Film Grain', min: 0.0, max: 0.08, step: 0.004 },
                    { key: 'vignetteStrength', label: 'Edge Vignette', min: 0.0, max: 0.85, step: 0.04 },
                  ] as { key: keyof GraphicsOverrides; label: string; min: number; max: number; step: number }[]
                ).map((s) => (
                  <label key={s.key} className="block text-xs text-slate-300">
                    <div className="flex justify-between">
                      <span>{s.label}</span>
                      <span className="font-mono-num text-amber-200">
                        {Number(graphics[s.key]).toFixed(s.step < 0.01 ? 4 : 2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={Number(graphics[s.key])}
                      onChange={(e) => onGraphicsChange({ ...graphics, [s.key]: Number(e.target.value) })}
                      className="mt-1 w-full accent-amber-400"
                    />
                  </label>
                ))}
              </div>

              {/* Combat & Balance Tuning */}
              <div className="space-y-4 rounded-xl border border-white/12 bg-[#0c131b] p-5 md:col-span-2 xl:col-span-1">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Combat &amp; Balance</h2>
                  <button
                    type="button"
                    onClick={() => onBalanceChange({ ...DEFAULT_BALANCE_SETTINGS })}
                    className="flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-slate-300 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                </div>

                {(
                  [
                    { key: 'playerMaxHealth', label: 'Player Max HP', min: 60, max: 300, step: 10, fmt: (v: number) => `${v}` },
                    { key: 'playerStartArmor', label: 'Starting Armor', min: 0, max: 150, step: 5, fmt: (v: number) => `${v}` },
                    { key: 'damageMult', label: 'Weapon Damage ×', min: 0.5, max: 3.0, step: 0.1, fmt: (v: number) => `${v.toFixed(1)}×` },
                    { key: 'reloadSpeedMult', label: 'Reload Speed ×', min: 0.5, max: 2.5, step: 0.1, fmt: (v: number) => `${v.toFixed(1)}×` },
                    { key: 'enemyHealthMult', label: 'Enemy Health ×', min: 0.4, max: 3.0, step: 0.1, fmt: (v: number) => `${v.toFixed(1)}×` },
                    { key: 'enemyDamageMult', label: 'Enemy Damage ×', min: 0.2, max: 2.5, step: 0.1, fmt: (v: number) => `${v.toFixed(1)}×` },
                  ] as {
                    key: Exclude<keyof BalanceSettings, 'infiniteAmmo'>;
                    label: string;
                    min: number;
                    max: number;
                    step: number;
                    fmt: (v: number) => string;
                  }[]
                ).map((s) => (
                  <label key={s.key} className="block text-xs text-slate-300">
                    <div className="flex justify-between">
                      <span>{s.label}</span>
                      <span className="font-mono-num text-amber-200">{s.fmt(balanceSettings[s.key])}</span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={balanceSettings[s.key]}
                      onChange={(e) => onBalanceChange({ ...balanceSettings, [s.key]: Number(e.target.value) })}
                      className="mt-1 w-full accent-amber-400"
                    />
                  </label>
                ))}

                <label className="flex items-center justify-between rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                  <span>Infinite Ammo (Map Testing)</span>
                  <input
                    type="checkbox"
                    checked={balanceSettings.infiniteAmmo}
                    onChange={(e) => onBalanceChange({ ...balanceSettings, infiniteAmmo: e.target.checked })}
                    className="h-4 w-4 accent-amber-400"
                  />
                </label>
              </div>
            </div>
          </section>
        )}

        {/* Right Persistent 3D Mini Preview Panel (Collapsible) */}
        {rightOpen && (
          <aside className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l border-white/10 bg-[#0a1017] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">3D Mini Preview</span>
              <div className="flex gap-1">
                {(['day', 'twilight', 'night'] as TimeOfDayPreset[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPreviewTime(t)}
                    className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                      previewTime === t ? 'bg-[#e28d34] text-[#0c1014]' : 'bg-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    {t[0]}
                  </button>
                ))}
              </div>
            </div>

            <MiniPreview3D
              subject={previewSubject}
              gender={gender}
              dressCode={dressCode}
              customModel={previewSubject === 'hero' ? activeCustomHero : null}
              timeOfDay={previewTime}
              customCode={previewSubject === 'custom_code' ? (activeMod?.code ?? '') : ''}
              sceneObject={previewSubject === 'scene_object' ? selectedSceneObj : null}
              heightClass="h-60"
            />

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'hero', label: 'Hero' },
                  { id: 'tree', label: 'Tree' },
                  { id: 'house', label: 'House' },
                  { id: 'vehicle', label: 'Vehicle' },
                ] as { id: PreviewSubject; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPreviewSubject(item.id)}
                  className={`rounded border py-1.5 text-[11px] font-semibold transition-colors ${
                    previewSubject === item.id
                      ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-black/30 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              {selectedSceneObj && (
                <button
                  type="button"
                  onClick={() => setPreviewSubject('scene_object')}
                  className={`col-span-2 rounded border py-1.5 text-[11px] font-semibold ${
                    previewSubject === 'scene_object'
                      ? 'border-sky-400/70 bg-sky-500/15 text-sky-200'
                      : 'border-white/10 bg-black/30 text-slate-300 hover:border-white/25'
                  }`}
                >
                  Preview: {selectedSceneObj.label}
                </button>
              )}
              {activeMod && (
                <button
                  type="button"
                  onClick={() => setPreviewSubject('custom_code')}
                  className={`col-span-2 rounded border py-1.5 text-[11px] font-semibold ${
                    previewSubject === 'custom_code'
                      ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-black/30 text-slate-300 hover:border-white/25'
                  }`}
                >
                  Preview Extension Code
                </button>
              )}
            </div>

            <div className="rounded-lg border border-white/10 bg-black/30 p-3 text-[11px] leading-relaxed text-slate-400">
              <div className="mb-1 font-semibold text-slate-200">Studio Shortcuts</div>
              <div>
                <span className="font-mono-num text-amber-200">Ctrl+S</span> Save file or mod
              </div>
              <div>
                <span className="font-mono-num text-amber-200">Ctrl+F</span> Find inside code
              </div>
              <div>
                <span className="font-mono-num text-amber-200">Tab</span> Insert {editorSettings.tabSize} spaces
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* ================= EDITOR SETTINGS POPOVER ================= */}
      {showSettingsMenu && (
        <div className="fixed bottom-12 left-1/2 z-40 w-80 -translate-x-1/2 rounded-xl border border-white/15 bg-[#0e1620] p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Editor Screen Settings</span>
            <button
              type="button"
              onClick={() => setShowSettingsMenu(false)}
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-3 text-xs text-slate-300">
            <div className="flex items-center justify-between">
              <span>Font Size</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateEditorSettings({ fontSize: Math.max(11, editorSettings.fontSize - 1) })}
                  className="rounded border border-white/15 p-1 hover:border-amber-400/50"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="w-8 text-center font-mono-num text-amber-200">{editorSettings.fontSize}px</span>
                <button
                  type="button"
                  onClick={() => updateEditorSettings({ fontSize: Math.min(17, editorSettings.fontSize + 1) })}
                  className="rounded border border-white/15 p-1 hover:border-amber-400/50"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span>Tab Indent Size</span>
              <div className="flex gap-1">
                {([2, 4] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => updateEditorSettings({ tabSize: sz })}
                    className={`rounded border px-2.5 py-0.5 font-mono-num text-[11px] ${
                      editorSettings.tabSize === sz
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-white/12 text-slate-300'
                    }`}
                  >
                    {sz} spaces
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between">
              <span>Word Wrap</span>
              <input
                type="checkbox"
                checked={editorSettings.wordWrap}
                onChange={(e) => updateEditorSettings({ wordWrap: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>
            <label className="flex items-center justify-between">
              <span>Line Numbers Gutter</span>
              <input
                type="checkbox"
                checked={editorSettings.showLineNumbers}
                onChange={(e) => updateEditorSettings({ showLineNumbers: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>
            <label className="flex items-center justify-between">
              <span>Show Left Panel</span>
              <input
                type="checkbox"
                checked={editorSettings.showSidebar}
                onChange={(e) => updateEditorSettings({ showSidebar: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>
            <label className="flex items-center justify-between">
              <span>Show 3D Mini Preview</span>
              <input
                type="checkbox"
                checked={editorSettings.showPreview}
                onChange={(e) => updateEditorSettings({ showPreview: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setEditorSettings({ ...DEFAULT_EDITOR_SETTINGS });
                saveEditorSettings({ ...DEFAULT_EDITOR_SETTINGS });
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-amber-400/50"
            >
              <RotateCcw className="h-3 w-3" /> Reset Editor Layout
            </button>
          </div>
        </div>
      )}

      {/* ================= POLISHED PERSISTENT BOTTOM STATUS & ACTION BAR ================= */}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/12 bg-[#0b1118] px-3 py-1.5 text-[11px] sm:flex-nowrap sm:px-4">
        {/* Left: Status & Cursor Readout */}
        <div className="flex min-w-0 items-center gap-3 font-mono-num text-slate-400">
          {isCodeSection ? (
            <>
              <span className={`flex items-center gap-1.5 font-sans text-[11px] font-semibold ${activeIsDirty ? 'text-amber-300' : 'text-emerald-300'}`}>
                <span className={`h-2 w-2 rounded-full ${activeIsDirty ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                {activeIsDirty ? 'Unsaved' : 'Saved'}
              </span>
              <span className="hidden text-slate-600 sm:inline">|</span>
              <span className="hidden sm:inline">
                Ln {cursorPos.line}, Col {cursorPos.col}
              </span>
              <span className="hidden md:inline">{totalLines} lines</span>
              <span className="hidden lg:inline">{(activeBytes / 1024).toFixed(1)} KB</span>
            </>
          ) : (
            <span className="font-sans text-slate-300">
              {section === 'builder'
                ? `${sceneObjects.length} custom object${sceneObjects.length === 1 ? '' : 's'} placed`
                : `Mode: ${motionSettings.cameraMode.toUpperCase()} · Time: ${worldMood.timeOfDay} · HP: ${balanceSettings.playerMaxHealth}`}
            </span>
          )}
        </div>

        {/* Center: Smooth Editor Screen Controls */}
        <div className="flex items-center gap-1">
          {isCodeSection && (
            <>
              <button
                type="button"
                onClick={() => updateEditorSettings({ wordWrap: !editorSettings.wordWrap })}
                title="Toggle word wrap"
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                  editorSettings.wordWrap
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                }`}
              >
                <WrapText className="h-3 w-3" />
                <span className="hidden lg:inline">Wrap</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowFind((v) => !v);
                  requestAnimationFrame(() => findInputRef.current?.focus());
                }}
                title="Find in code (Ctrl+F)"
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                  showFind
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                }`}
              >
                <Search className="h-3 w-3" />
                <span className="hidden lg:inline">Find</span>
              </button>
              <div className="hidden items-center rounded-md border border-white/10 bg-white/[0.03] sm:flex">
                <button
                  type="button"
                  onClick={() => updateEditorSettings({ fontSize: Math.max(11, editorSettings.fontSize - 1) })}
                  title="Smaller font"
                  className="px-1.5 py-1 text-slate-300 hover:text-white"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="px-1 font-mono-num text-[10px] text-amber-200">{editorSettings.fontSize}</span>
                <button
                  type="button"
                  onClick={() => updateEditorSettings({ fontSize: Math.min(17, editorSettings.fontSize + 1) })}
                  title="Larger font"
                  className="px-1.5 py-1 text-slate-300 hover:text-white"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={() => updateEditorSettings({ showSidebar: !editorSettings.showSidebar })}
            title="Toggle left panel"
            className={`rounded-md border p-1.5 transition-colors ${
              editorSettings.showSidebar
                ? 'border-white/20 bg-white/10 text-white'
                : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateEditorSettings({ showPreview: !editorSettings.showPreview })}
            title="Toggle 3D mini preview"
            className={`rounded-md border p-1.5 transition-colors ${
              editorSettings.showPreview
                ? 'border-white/20 bg-white/10 text-white'
                : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
            }`}
          >
            <PanelRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowSettingsMenu((v) => !v)}
            title="Editor screen settings"
            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
              showSettingsMenu
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Editor</span>
          </button>
        </div>

        {/* Right: Clean Primary Action Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={exportFullBackup}
            title="Export full backup JSON"
            className="flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-amber-400/50"
          >
            <Download className="h-3 w-3" />
            <span className="hidden md:inline">Backup</span>
          </button>

          {isCodeSection && (
            <>
              <button
                type="button"
                onClick={revertActive}
                disabled={!activeIsDirty}
                className="flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 className="h-3 w-3" />
                <span className="hidden sm:inline">Revert</span>
              </button>
              <button
                type="button"
                onClick={() => (section === 'files' ? void saveCurrentFile() : saveCurrentMod())}
                className="flex items-center gap-1.5 rounded-md bg-[#e28d34] px-3 py-1 text-[11px] font-bold text-[#0c1014] transition-colors hover:bg-[#f0a04a]"
              >
                <Save className="h-3 w-3" />
                <span>Save</span>
              </button>
            </>
          )}

          {!isCodeSection && (
            <button
              type="button"
              onClick={onStartGame}
              className="flex items-center gap-1.5 rounded-md bg-[#e28d34] px-3 py-1 text-[11px] font-bold text-[#0c1014] transition-colors hover:bg-[#f0a04a]"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Play Now</span>
            </button>
          )}
        </div>
      </footer>

      {/* ================= ALL FILES EXPLORER DRAWER ================= */}
      {showFileDrawer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowFileDrawer(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0a1017] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-white">Project File Explorer ({files.length} files)</h3>
                <p className="text-[11px] text-slate-400">
                  Pick any file inside <span className="font-mono-num text-amber-200">src/</span> to open and edit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFileDrawer(false)}
                className="rounded-lg border border-white/15 p-1.5 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 border-b border-white/10 bg-black/25 p-3">
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by file name or feature (map, hero, weapons, HUD, audio)..."
                className="w-full rounded-lg border border-white/15 bg-[#070b10] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setFolderFilter('all')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    folderFilter === 'all' ? 'bg-[#e28d34] text-[#0c1014]' : 'bg-white/5 text-slate-300 hover:text-white'
                  }`}
                >
                  All Folders ({files.length})
                </button>
                {folderList.map((folder) => {
                  const count = files.filter((f) => f.folder === folder).length;
                  return (
                    <button
                      key={folder}
                      type="button"
                      onClick={() => setFolderFilter(folder)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        folderFilter === folder ? 'bg-[#e28d34] text-[#0c1014]' : 'bg-white/5 text-slate-300 hover:text-white'
                      }`}
                    >
                      {folder} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {groupedFiles.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No files matched your filter. Try clearing the search or clicking Refresh.
                </div>
              ) : (
                groupedFiles.map(([folder, list]) => (
                  <div key={folder}>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      <FolderOpen className="h-3.5 w-3.5" />
                      {folder}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {list.map((f) => (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => {
                            void openFile(f.path);
                            setSection('files');
                            setShowFileDrawer(false);
                          }}
                          className={`rounded-lg border p-2.5 text-left transition-colors ${
                            f.path === selectedPath
                              ? 'border-amber-400/70 bg-amber-500/15 text-amber-100'
                              : 'border-white/10 bg-black/30 text-slate-200 hover:border-amber-400/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono-num text-xs">
                            <span className="truncate font-semibold">{f.name}</span>
                            <span className="shrink-0 text-[10px] text-slate-500">
                              {(f.size / 1024).toFixed(1)} KB
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-slate-400">
                            {FILE_ROLE_HINTS[f.path] ?? f.path}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= DEVICE PERMISSIONS & ACCESS MODAL ================= */}
      {showPermissions && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowPermissions(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-xl border border-white/15 bg-[#0a1017] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-amber-300" />
                <h3 className="text-sm font-bold text-white">Device File &amp; Storage Permissions</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPermissions(false)}
                className="rounded-lg border border-white/15 p-1 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/35 p-3 text-xs leading-relaxed text-slate-300">
              <div>
                Active Mode:{' '}
                <strong className={storageMode === 'server' ? 'text-emerald-300' : 'text-sky-300'}>
                  {storageMode === 'server' ? 'Live Server Read/Write (Dev URL)' : 'Device / APK Offline Mode'}
                </strong>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {storageMode === 'server'
                  ? 'Edits write directly into the project src/ folder.'
                  : 'Android APKs and shared links have no local dev server, so all project files load from the built-in snapshot and your edits save on your device.'}
              </div>
              <div className="mt-1.5 text-[11px] text-slate-400">
                Persistent Storage:{' '}
                <span className={storagePersisted ? 'text-emerald-300' : 'text-amber-300'}>
                  {storagePersisted ? 'Granted' : 'Standard (click below to request)'}
                </span>
                {localFolderLabel && (
                  <span className="ml-2 text-sky-300">· Folder: {localFolderLabel}</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => void handleGrantStoragePermission()}
                className="rounded-lg bg-[#e28d34] px-3 py-2 text-xs font-bold text-[#0c1014] hover:bg-[#f0a04a]"
              >
                Grant Persistent Storage Permission
              </button>
              <button
                type="button"
                onClick={() => importCodeInputRef.current?.click()}
                className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 hover:border-amber-400/50"
              >
                Import Code Files from Device Storage
              </button>
              <button
                type="button"
                onClick={() => void handleRequestFolderAccess()}
                className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 hover:border-amber-400/50"
              >
                Request Local Folder Access
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void loadTree()}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:border-white/30"
                >
                  Retry Server API
                </button>
                <button
                  type="button"
                  onClick={exportLocalEditsJson}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:border-white/30"
                >
                  Export Edits ({getLocalEditsCount()})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
