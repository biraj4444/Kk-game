import { ActionState, CharacterGender, DressCodeId, WeaponId } from './types';

export interface CoopPlayerInfo {
  id: string;
  name: string;
  color: string;
  gender: CharacterGender;
  dressCode: DressCodeId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  action: ActionState;
  weapon: WeaponId;
  inVehicle: boolean;
  hp: number;
  alive: boolean;
  kills: number;
  boxesCollected: number;
  updatedAt: number;
}

export interface CoopTaskState {
  level: number;
  collectedBoxes: number[];
  enemiesDefeated: number;
  boxesTotal: number;
}

export interface CoopChatMessage {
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

export interface CoopRoomSummary {
  code: string;
  playerCount: number;
  maxPlayers: number;
  level: number;
  boxesSecured: number;
  boxesTotal: number;
}

export interface CoopConfig {
  enabled: boolean;
  room: string;
  playerName: string;
}

const COOP_CONFIG_KEY = 'hidden_underworld_coop_v1';

export function loadCoopConfig(): CoopConfig {
  try {
    const raw = localStorage.getItem(COOP_CONFIG_KEY);
    if (!raw) {
      return {
        enabled: true,
        room: 'sector-04',
        playerName: `Agent-${Math.floor(100 + Math.random() * 899)}`,
      };
    }
    const parsed = JSON.parse(raw) as Partial<CoopConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      room: typeof parsed.room === 'string' && parsed.room.trim() ? parsed.room.trim().slice(0, 24) : 'sector-04',
      playerName:
        typeof parsed.playerName === 'string' && parsed.playerName.trim()
          ? parsed.playerName.trim().slice(0, 20)
          : `Agent-${Math.floor(100 + Math.random() * 899)}`,
    };
  } catch {
    return {
      enabled: true,
      room: 'sector-04',
      playerName: 'Agent-101',
    };
  }
}

export function saveCoopConfig(cfg: CoopConfig): void {
  try {
    localStorage.setItem(COOP_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export async function fetchOpenCoopRooms(): Promise<CoopRoomSummary[]> {
  try {
    const res = await fetch('/api/coop/rooms');
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; rooms?: CoopRoomSummary[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch {
    return [];
  }
}

export interface CoopClientCallbacks {
  onStatus?: (status: 'connecting' | 'connected' | 'offline', room: string, selfId: string | null) => void;
  onWelcome?: (selfId: string, players: CoopPlayerInfo[], tasks: CoopTaskState, chat: CoopChatMessage[]) => void;
  onPlayerJoined?: (player: CoopPlayerInfo) => void;
  onPlayerLeft?: (id: string) => void;
  onPlayerState?: (player: CoopPlayerInfo) => void;
  onTaskUpdate?: (tasks: CoopTaskState, info: { byPlayerId?: string; byName?: string; boxIndex?: number; enemyKilled?: boolean }) => void;
  onShot?: (shot: { playerId: string; x: number; y: number; z: number; dx: number; dy: number; dz: number; weapon: WeaponId }) => void;
  onChat?: (entry: CoopChatMessage) => void;
  onMissionReset?: (tasks: CoopTaskState) => void;
  onError?: (err: string) => void;
}

export class CoopClient {
  private ws: WebSocket | null = null;
  private closed = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempt = 0;
  private selfId: string | null = null;
  private joinPayload: {
    room: string;
    name: string;
    gender: CharacterGender;
    dressCode: DressCodeId;
    level: number;
    x: number;
    y: number;
    z: number;
  };
  private cb: CoopClientCallbacks;
  public players = new Map<string, CoopPlayerInfo>();
  public tasks: CoopTaskState = { level: 1, collectedBoxes: [], enemiesDefeated: 0, boxesTotal: 3 };
  public chat: CoopChatMessage[] = [];
  public latencyMs = 0;
  public status: 'connecting' | 'connected' | 'offline' = 'offline';

  constructor(
    initial: {
      room: string;
      name: string;
      gender: CharacterGender;
      dressCode: DressCodeId;
      level: number;
      x: number;
      y: number;
      z: number;
    },
    cb: CoopClientCallbacks
  ) {
    this.joinPayload = { ...initial };
    this.cb = cb;
  }

  public getSelfId() {
    return this.selfId;
  }

  public getRoom() {
    return this.joinPayload.room;
  }

  public connect() {
    this.closed = false;
    this.openSocket();
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/coop`;
  }

  private openSocket() {
    if (this.closed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.status = 'connecting';
    this.cb.onStatus?.('connecting', this.joinPayload.room, this.selfId);

    try {
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempt = 0;
        this.send({ type: 'coop:join', ...this.joinPayload });
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'coop:ping', ts: Date.now() });
        }, 6000);
      };

      ws.onmessage = (evt) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = msg.type;
        if (type === 'coop:welcome') {
          this.selfId = String(msg.selfId || '');
          this.status = 'connected';
          this.players.clear();
          const list = Array.isArray(msg.players) ? (msg.players as CoopPlayerInfo[]) : [];
          for (const p of list) {
            if (p && p.id) this.players.set(p.id, p);
          }
          if (msg.tasks && typeof msg.tasks === 'object') {
            this.tasks = msg.tasks as CoopTaskState;
          }
          if (Array.isArray(msg.chat)) {
            this.chat = msg.chat as CoopChatMessage[];
          }
          this.cb.onStatus?.('connected', this.joinPayload.room, this.selfId);
          this.cb.onWelcome?.(this.selfId, list, this.tasks, this.chat);
        } else if (type === 'coop:player_joined') {
          const p = msg.player as CoopPlayerInfo | undefined;
          if (p && p.id && !this.players.has(p.id)) {
            this.players.set(p.id, p);
            this.cb.onPlayerJoined?.(p);
          }
          if (msg.chat) {
            this.pushChatEntry(msg.chat as CoopChatMessage);
          }
        } else if (type === 'coop:player_left') {
          const id = String(msg.id || '');
          if (id) {
            this.players.delete(id);
            this.cb.onPlayerLeft?.(id);
          }
          if (msg.chat) {
            this.pushChatEntry(msg.chat as CoopChatMessage);
          }
        } else if (type === 'coop:player_state') {
          const p = msg.player as CoopPlayerInfo | undefined;
          if (p && p.id && p.id !== this.selfId) {
            this.players.set(p.id, p);
            this.cb.onPlayerState?.(p);
          }
        } else if (type === 'coop:task_update') {
          if (msg.tasks && typeof msg.tasks === 'object') {
            this.tasks = msg.tasks as CoopTaskState;
          }
          this.cb.onTaskUpdate?.(this.tasks, {
            byPlayerId: typeof msg.byPlayerId === 'string' ? msg.byPlayerId : undefined,
            byName: typeof msg.byName === 'string' ? msg.byName : undefined,
            boxIndex: typeof msg.boxIndex === 'number' ? msg.boxIndex : undefined,
            enemyKilled: Boolean(msg.enemyKilled),
          });
          if (msg.chat) {
            this.pushChatEntry(msg.chat as CoopChatMessage);
          }
        } else if (type === 'coop:shot') {
          this.cb.onShot?.(msg as unknown as {
            playerId: string; x: number; y: number; z: number; dx: number; dy: number; dz: number; weapon: WeaponId;
          });
        } else if (type === 'coop:chat') {
          if (msg.entry) {
            this.pushChatEntry(msg.entry as CoopChatMessage);
          }
        } else if (type === 'coop:mission_reset') {
          if (msg.tasks && typeof msg.tasks === 'object') {
            this.tasks = msg.tasks as CoopTaskState;
          }
          this.cb.onMissionReset?.(this.tasks);
          if (msg.chat) {
            this.pushChatEntry(msg.chat as CoopChatMessage);
          }
        } else if (type === 'coop:pong') {
          const ts = typeof msg.ts === 'number' ? msg.ts : Date.now();
          this.latencyMs = Math.max(1, Date.now() - ts);
        } else if (type === 'coop:error') {
          this.cb.onError?.(String(msg.error || 'Squad connection error.'));
        }
      };

      ws.onclose = () => {
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.ws = null;
        if (this.closed) return;
        this.status = 'offline';
        this.cb.onStatus?.('offline', this.joinPayload.room, this.selfId);
        const delay = Math.min(10000, 1000 * Math.pow(1.6, this.reconnectAttempt++));
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    } catch {
      this.status = 'offline';
      this.cb.onStatus?.('offline', this.joinPayload.room, this.selfId);
    }
  }

  private pushChatEntry(entry: CoopChatMessage) {
    if (this.chat.some((c) => c.id === entry.id)) return;
    this.chat.push(entry);
    if (this.chat.length > 30) this.chat.shift();
    this.cb.onChat?.(entry);
  }

  private send(payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public sendState(state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    action: ActionState;
    weapon: WeaponId;
    gender: CharacterGender;
    dressCode: DressCodeId;
    inVehicle: boolean;
    hp: number;
    alive: boolean;
  }) {
    this.joinPayload.x = state.x;
    this.joinPayload.y = state.y;
    this.joinPayload.z = state.z;
    this.joinPayload.gender = state.gender;
    this.joinPayload.dressCode = state.dressCode;
    this.send({ type: 'coop:state', ...state });
  }

  public sendBoxCollected(boxIndex: number) {
    this.send({ type: 'coop:box_collected', boxIndex });
  }

  public sendEnemyKilled() {
    this.send({ type: 'coop:enemy_killed' });
  }

  public sendShot(dx: number, dy: number, dz: number, weapon: WeaponId) {
    this.send({ type: 'coop:shot', dx, dy, dz, weapon });
  }

  public sendChat(text: string, kind: 'chat' | 'ping' = 'chat') {
    this.send({ type: 'coop:chat', text, kind });
  }

  public sendMissionReset(level: number) {
    this.joinPayload.level = level;
    this.send({ type: 'coop:mission_reset', level });
  }

  public switchRoom(room: string, name?: string) {
    this.joinPayload.room = room;
    if (name) this.joinPayload.name = name;
    this.players.clear();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'coop:join', ...this.joinPayload });
    } else {
      this.openSocket();
    }
  }

  public disconnect() {
    this.closed = true;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Leaving game');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.status = 'offline';
    this.players.clear();
  }
}
