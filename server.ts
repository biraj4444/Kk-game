import express, { Request, Response } from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PROJECT_ROOT = path.resolve(__dirname, fs.existsSync(path.join(__dirname, 'src')) ? '.' : '..');
const SRC_ROOT = path.resolve(PROJECT_ROOT, 'src');
const ALLOWED_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.json', '.css', '.md', '.txt']);
const PROTECTED_DELETE = new Set(['src/main.tsx', 'src/App.tsx', 'src/index.css']);
const MAX_FILE_BYTES = 512 * 1024;

interface FileEntry {
  path: string;
  name: string;
  folder: string;
  size: number;
  ext: string;
  protectedDelete: boolean;
}

function normalizeAndConfine(relPath: string): { abs: string; rel: string } | null {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  if (relPath.includes('\0') || relPath.startsWith('/') || relPath.startsWith('\\')) return null;

  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned.startsWith('src/')) return null;
  if (cleaned.split('/').some((seg) => seg === '..' || seg === '' || seg.startsWith('.'))) {
    return null;
  }

  const abs = path.resolve(PROJECT_ROOT, cleaned);
  if (!abs.startsWith(SRC_ROOT + path.sep)) return null;

  const ext = path.extname(abs).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) return null;

  return { abs, rel: cleaned };
}

function collectFiles(dirAbs: string, out: FileEntry[]) {
  if (!fs.existsSync(dirAbs)) return;
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dirAbs, ent.name);
    if (ent.isDirectory()) {
      collectFiles(full, out);
      continue;
    }
    const ext = path.extname(ent.name).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) continue;
    const stat = fs.statSync(full);
    const rel = path.relative(PROJECT_ROOT, full).replace(/\\/g, '/');
    const folder = path.dirname(rel).replace(/\\/g, '/');
    out.push({
      path: rel,
      name: ent.name,
      folder,
      size: stat.size,
      ext,
      protectedDelete: PROTECTED_DELETE.has(rel),
    });
  }
}

function checkSameOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!host) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

// ---------- Authoritative Real-Time Co-op Squad Server ----------
const MAX_ROOMS = 60;
const MAX_PLAYERS_PER_ROOM = 12;
const MAX_MSG_BYTES = 8 * 1024;
const MAX_CHAT_HISTORY = 24;
const ROOM_IDLE_TTL_MS = 1000 * 60 * 15;

const ALLOWED_ACTIONS = new Set([
  'idle', 'walk', 'run', 'sprint', 'crouch_idle', 'crouch_walk', 'jump',
  'aim', 'shoot', 'reload', 'melee', 'throw_grenade', 'heal', 'drive', 'interact', 'death',
]);
const ALLOWED_WEAPONS = new Set(['pistol', 'rifle', 'shotgun', 'sniper']);
const ALLOWED_GENDERS = new Set(['man', 'woman']);
const ALLOWED_DRESS = new Set(['tactical', 'urban', 'ranger', 'formal', 'cyber', 'crimson', 'arctic', 'desert']);
const SQUAD_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#c084fc', '#fb7185', '#22d3ee', '#a3e635', '#f97316'];

interface CoopPlayerState {
  id: string;
  name: string;
  color: string;
  gender: 'man' | 'woman';
  dressCode: 'tactical' | 'urban' | 'ranger' | 'formal' | 'cyber' | 'crimson' | 'arctic' | 'desert';
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  action: string;
  weapon: string;
  inVehicle: boolean;
  hp: number;
  alive: boolean;
  kills: number;
  boxesCollected: number;
  updatedAt: number;
}

interface CoopChatEntry {
  id: string;
  playerId: string;
  name: string;
  color: string;
  text: string;
  kind: 'chat' | 'system' | 'ping';
  x?: number;
  z?: number;
  ts: number;
}

interface CoopRoom {
  code: string;
  level: number;
  collectedBoxes: Set<number>;
  enemiesDefeated: number;
  players: Map<string, CoopPlayerState>;
  sockets: Map<string, WebSocket>;
  chat: CoopChatEntry[];
  lastActiveAt: number;
}

const coopRooms = new Map<string, CoopRoom>();

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return 'sector-04';
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
  return cleaned || 'sector-04';
}

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function getOrCreateRoom(code: string): CoopRoom | null {
  let room = coopRooms.get(code);
  if (room) {
    room.lastActiveAt = Date.now();
    return room;
  }
  if (coopRooms.size >= MAX_ROOMS) {
    // Reclaim oldest empty room if available
    for (const [k, r] of coopRooms.entries()) {
      if (r.players.size === 0 || Date.now() - r.lastActiveAt > ROOM_IDLE_TTL_MS) {
        coopRooms.delete(k);
        break;
      }
    }
    if (coopRooms.size >= MAX_ROOMS) return null;
  }
  room = {
    code,
    level: 1,
    collectedBoxes: new Set<number>(),
    enemiesDefeated: 0,
    players: new Map(),
    sockets: new Map(),
    chat: [],
    lastActiveAt: Date.now(),
  };
  coopRooms.set(code, room);
  return room;
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room: CoopRoom, payload: unknown, exceptPlayerId?: string) {
  const msg = JSON.stringify(payload);
  for (const [pid, sock] of room.sockets.entries()) {
    if (exceptPlayerId && pid === exceptPlayerId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(msg);
    }
  }
}

function roomTaskSnapshot(room: CoopRoom) {
  return {
    level: room.level,
    collectedBoxes: Array.from(room.collectedBoxes).sort((a, b) => a - b),
    enemiesDefeated: room.enemiesDefeated,
    boxesTotal: 3,
  };
}

function pushChat(room: CoopRoom, entry: CoopChatEntry) {
  room.chat.push(entry);
  if (room.chat.length > MAX_CHAT_HISTORY) {
    room.chat.shift();
  }
}

async function start() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Public aggregate listing of active co-op rooms (no private user details)
  app.get('/api/coop/rooms', (_req: Request, res: Response) => {
    const rooms = Array.from(coopRooms.values())
      .filter((r) => r.players.size > 0)
      .map((r) => ({
        code: r.code,
        playerCount: r.players.size,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
        level: r.level,
        boxesSecured: r.collectedBoxes.size,
        boxesTotal: 3,
      }))
      .sort((a, b) => b.playerCount - a.playerCount);
    res.json({ ok: true, rooms });
  });

  // Studio Workspace File API — strictly confined to src/ editable code structure
  app.get('/api/studio/tree', (_req: Request, res: Response) => {
    try {
      const files: FileEntry[] = [];
      collectFiles(SRC_ROOT, files);
      files.sort((a, b) => a.path.localeCompare(b.path));
      res.json({ ok: true, files, root: 'src/' });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to list files.' });
    }
  });

  app.get('/api/studio/file', (req: Request, res: Response) => {
    const relPath = String(req.query.path ?? '');
    const target = normalizeAndConfine(relPath);
    if (!target) {
      res.status(400).json({ ok: false, error: 'Invalid or disallowed file path (must stay inside src/).' });
      return;
    }
    try {
      if (!fs.existsSync(target.abs) || !fs.statSync(target.abs).isFile()) {
        res.status(404).json({ ok: false, error: 'File not found.' });
        return;
      }
      const stat = fs.statSync(target.abs);
      if (stat.size > MAX_FILE_BYTES) {
        res.status(413).json({ ok: false, error: 'File exceeds 512 KB editor limit.' });
        return;
      }
      const content = fs.readFileSync(target.abs, 'utf8');
      res.json({ ok: true, path: target.rel, content, size: stat.size });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to read file.' });
    }
  });

  app.put('/api/studio/file', (req: Request, res: Response) => {
    if (!checkSameOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin file write rejected.' });
      return;
    }
    const { path: relPath, content } = (req.body ?? {}) as { path?: string; content?: unknown };
    if (typeof relPath !== 'string' || typeof content !== 'string') {
      res.status(400).json({ ok: false, error: 'Expected string path and content.' });
      return;
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) {
      res.status(413).json({ ok: false, error: 'Content exceeds 512 KB editor limit.' });
      return;
    }
    const target = normalizeAndConfine(relPath);
    if (!target) {
      res.status(400).json({ ok: false, error: 'Disallowed file path (only safe code files inside src/ are editable).' });
      return;
    }
    try {
      const parentDir = path.dirname(target.abs);
      if (!parentDir.startsWith(SRC_ROOT)) {
        res.status(400).json({ ok: false, error: 'Invalid directory target.' });
        return;
      }
      fs.mkdirSync(parentDir, { recursive: true });
      fs.writeFileSync(target.abs, content, 'utf8');
      res.json({ ok: true, path: target.rel, size: Buffer.byteLength(content, 'utf8') });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Filesystem is read-only or write failed.',
      });
    }
  });

  app.delete('/api/studio/file', (req: Request, res: Response) => {
    if (!checkSameOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin delete rejected.' });
      return;
    }
    const relPath = String(req.query.path ?? '');
    const target = normalizeAndConfine(relPath);
    if (!target) {
      res.status(400).json({ ok: false, error: 'Invalid or disallowed file path.' });
      return;
    }
    if (PROTECTED_DELETE.has(target.rel)) {
      res.status(403).json({ ok: false, error: 'Core bootstrap file cannot be deleted (you can still edit it).' });
      return;
    }
    try {
      if (!fs.existsSync(target.abs)) {
        res.status(404).json({ ok: false, error: 'File not found.' });
        return;
      }
      fs.unlinkSync(target.abs);
      res.json({ ok: true, path: target.rel });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Delete failed.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(PROJECT_ROOT, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/coop',
    maxPayload: MAX_MSG_BYTES,
  });

  // Periodic room cleanup & heartbeat
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of coopRooms.entries()) {
      if (room.players.size === 0 && now - room.lastActiveAt > ROOM_IDLE_TTL_MS) {
        coopRooms.delete(code);
      }
    }
  }, 60_000);
  cleanupTimer.unref();

  wss.on('connection', (ws: WebSocket, req) => {
    // Reject cross-origin WebSocket upgrades where Origin header differs from Host
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
    if (origin && host) {
      try {
        if (new URL(origin).host !== host) {
          ws.close(1008, 'Origin mismatch');
          return;
        }
      } catch {
        ws.close(1008, 'Invalid origin');
        return;
      }
    }

    let currentRoom: CoopRoom | null = null;
    let playerId: string | null = null;
    let msgWindowStart = Date.now();
    let msgCount = 0;

    const detachPlayer = () => {
      if (!currentRoom || !playerId) return;
      const room = currentRoom;
      const pid = playerId;
      const leaving = room.players.get(pid);
      room.sockets.delete(pid);
      room.players.delete(pid);
      room.lastActiveAt = Date.now();
      if (leaving) {
        const sysMsg: CoopChatEntry = {
          id: crypto.randomBytes(6).toString('hex'),
          playerId: 'system',
          name: 'SQUAD',
          color: '#94a3b8',
          text: `${leaving.name} left the squad.`,
          kind: 'system',
          ts: Date.now(),
        };
        pushChat(room, sysMsg);
        broadcast(room, { type: 'coop:player_left', id: pid, chat: sysMsg });
      }
      currentRoom = null;
      playerId = null;
    };

    ws.on('message', (rawBuf) => {
      const now = Date.now();
      if (now - msgWindowStart > 1000) {
        msgWindowStart = now;
        msgCount = 0;
      }
      msgCount++;
      if (msgCount > 45) return; // gentle rate cap against flooding

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
        if (!msg || typeof msg !== 'object') return;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'coop:join') {
        detachPlayer();
        const roomCode = sanitizeRoomCode(msg.room);
        const room = getOrCreateRoom(roomCode);
        if (!room) {
          sendJson(ws, { type: 'coop:error', error: 'Server room capacity reached. Try again soon.' });
          return;
        }
        if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
          sendJson(ws, { type: 'coop:error', error: `Room "${roomCode}" is full (${MAX_PLAYERS_PER_ROOM}/${MAX_PLAYERS_PER_ROOM}).` });
          return;
        }

        const pid = `p_${crypto.randomBytes(6).toString('hex')}`;
        const name = sanitizeText(msg.name, 20, `Operative-${pid.slice(-3).toUpperCase()}`);
        const color = SQUAD_COLORS[room.players.size % SQUAD_COLORS.length];
        const gender = ALLOWED_GENDERS.has(String(msg.gender)) ? (String(msg.gender) as 'man' | 'woman') : 'man';
        const dressCode = ALLOWED_DRESS.has(String(msg.dressCode))
          ? (String(msg.dressCode) as CoopPlayerState['dressCode'])
          : 'tactical';
        const requestedLevel = clampNum(msg.level, 1, 99, room.level);
        if (room.players.size === 0) {
          room.level = Math.round(requestedLevel);
        }

        const player: CoopPlayerState = {
          id: pid,
          name,
          color,
          gender,
          dressCode,
          x: clampNum(msg.x, -400, 400, -4),
          y: clampNum(msg.y, -40, 60, 0),
          z: clampNum(msg.z, -400, 400, 2),
          yaw: clampNum(msg.yaw, -100, 100, 0),
          pitch: clampNum(msg.pitch, -2, 2, 0),
          action: 'idle',
          weapon: 'rifle',
          inVehicle: false,
          hp: 100,
          alive: true,
          kills: 0,
          boxesCollected: 0,
          updatedAt: now,
        };

        currentRoom = room;
        playerId = pid;
        room.players.set(pid, player);
        room.sockets.set(pid, ws);
        room.lastActiveAt = now;

        const sysMsg: CoopChatEntry = {
          id: crypto.randomBytes(6).toString('hex'),
          playerId: 'system',
          name: 'SQUAD',
          color: '#34d399',
          text: `${name} joined ${room.code}.`,
          kind: 'system',
          ts: now,
        };
        pushChat(room, sysMsg);

        sendJson(ws, {
          type: 'coop:welcome',
          selfId: pid,
          selfColor: color,
          room: room.code,
          players: Array.from(room.players.values()),
          tasks: roomTaskSnapshot(room),
          chat: room.chat,
        });

        broadcast(room, { type: 'coop:player_joined', player, chat: sysMsg }, pid);
        return;
      }

      if (!currentRoom || !playerId) return;
      const self = currentRoom.players.get(playerId);
      if (!self) return;
      currentRoom.lastActiveAt = now;

      if (type === 'coop:state') {
        self.x = clampNum(msg.x, -400, 400, self.x);
        self.y = clampNum(msg.y, -40, 60, self.y);
        self.z = clampNum(msg.z, -400, 400, self.z);
        self.yaw = clampNum(msg.yaw, -100, 100, self.yaw);
        self.pitch = clampNum(msg.pitch, -2, 2, self.pitch);
        if (typeof msg.action === 'string' && ALLOWED_ACTIONS.has(msg.action)) {
          self.action = msg.action;
        }
        if (typeof msg.weapon === 'string' && ALLOWED_WEAPONS.has(msg.weapon)) {
          self.weapon = msg.weapon;
        }
        if (typeof msg.gender === 'string' && ALLOWED_GENDERS.has(msg.gender)) {
          self.gender = msg.gender as 'man' | 'woman';
        }
        if (typeof msg.dressCode === 'string' && ALLOWED_DRESS.has(msg.dressCode)) {
          self.dressCode = msg.dressCode as CoopPlayerState['dressCode'];
        }
        self.inVehicle = Boolean(msg.inVehicle);
        self.hp = clampNum(msg.hp, 0, 100, self.hp);
        self.alive = Boolean(msg.alive ?? self.hp > 0);
        self.updatedAt = now;

        broadcast(currentRoom, { type: 'coop:player_state', player: self }, playerId);
        return;
      }

      if (type === 'coop:box_collected') {
        const boxIdx = Math.round(clampNum(msg.boxIndex, 0, 2, -1));
        if (boxIdx >= 0 && !currentRoom.collectedBoxes.has(boxIdx)) {
          currentRoom.collectedBoxes.add(boxIdx);
          self.boxesCollected += 1;
          const sysMsg: CoopChatEntry = {
            id: crypto.randomBytes(6).toString('hex'),
            playerId: 'system',
            name: 'TASK',
            color: '#fbbf24',
            text: `${self.name} secured Supply Box #${boxIdx + 1} (${currentRoom.collectedBoxes.size}/3)!`,
            kind: 'system',
            ts: now,
          };
          pushChat(currentRoom, sysMsg);
          broadcast(currentRoom, {
            type: 'coop:task_update',
            byPlayerId: self.id,
            byName: self.name,
            boxIndex: boxIdx,
            tasks: roomTaskSnapshot(currentRoom),
            chat: sysMsg,
          });
        }
        return;
      }

      if (type === 'coop:enemy_killed') {
        currentRoom.enemiesDefeated += 1;
        self.kills += 1;
        broadcast(currentRoom, {
          type: 'coop:task_update',
          byPlayerId: self.id,
          byName: self.name,
          enemyKilled: true,
          tasks: roomTaskSnapshot(currentRoom),
        });
        return;
      }

      if (type === 'coop:shot') {
        broadcast(
          currentRoom,
          {
            type: 'coop:shot',
            playerId: self.id,
            x: self.x,
            y: self.y + 1.35,
            z: self.z,
            dx: clampNum(msg.dx, -1, 1, 0),
            dy: clampNum(msg.dy, -1, 1, 0),
            dz: clampNum(msg.dz, -1, 1, 1),
            weapon: self.weapon,
          },
          playerId
        );
        return;
      }

      if (type === 'coop:chat') {
        const text = sanitizeText(msg.text, 140, '');
        if (!text) return;
        const entry: CoopChatEntry = {
          id: crypto.randomBytes(6).toString('hex'),
          playerId: self.id,
          name: self.name,
          color: self.color,
          text,
          kind: msg.kind === 'ping' ? 'ping' : 'chat',
          x: msg.kind === 'ping' ? self.x : undefined,
          z: msg.kind === 'ping' ? self.z : undefined,
          ts: now,
        };
        pushChat(currentRoom, entry);
        broadcast(currentRoom, { type: 'coop:chat', entry });
        return;
      }

      if (type === 'coop:mission_reset') {
        const nextLevel = Math.round(clampNum(msg.level, 1, 99, currentRoom.level));
        currentRoom.level = nextLevel;
        currentRoom.collectedBoxes.clear();
        currentRoom.enemiesDefeated = 0;
        const sysMsg: CoopChatEntry = {
          id: crypto.randomBytes(6).toString('hex'),
          playerId: 'system',
          name: 'SQUAD',
          color: '#38bdf8',
          text: `${self.name} synced squad to Level ${nextLevel}.`,
          kind: 'system',
          ts: now,
        };
        pushChat(currentRoom, sysMsg);
        broadcast(currentRoom, {
          type: 'coop:mission_reset',
          tasks: roomTaskSnapshot(currentRoom),
          chat: sysMsg,
        });
        return;
      }

      if (type === 'coop:ping') {
        sendJson(ws, { type: 'coop:pong', ts: msg.ts ?? now });
      }
    });

    ws.on('close', detachPlayer);
    ws.on('error', detachPlayer);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Hidden Underworld server running on http://0.0.0.0:${PORT} (Co-op WS at /ws/coop)`);
  });
}

void start();
