import { io, type Socket } from 'socket.io-client';
import { Peer, type DataConnection } from 'peerjs';
import type {
  CompactGameSnapshot,
  LobbyPlayerInfo,
  MabarGameMode,
  MabarRole,
  NetMessage,
  StickPersonalSnapshot,
} from './protocol';
import type { HeroId, PlayerInput } from '../core/types';
import type { ShopItemId } from '../modes/survival';

export interface LocalPeerCallbacks {
  onStatus: (msg: string, isError?: boolean) => void;
  onLobbyUpdate: (
    roomCode: string,
    players: LobbyPlayerInfo[],
    localId: string,
    isHost: boolean,
    mode?: MabarGameMode
  ) => void;
  onGameStart: () => void;
  onSnapshot: (snap: CompactGameSnapshot) => void;
  onStickSnapshot: (snap: StickPersonalSnapshot) => void;
  onSkillPrompt: (kind: 'buff' | 'ult', choices: string[]) => void;
  onClientPickSkill?: (playerId: string, kind: 'buff' | 'ult', choice: string) => void;
  onClientBuyItem?: (playerId: string, itemId: ShopItemId) => void;
  onClientSkipIntermission?: (playerId: string) => void;
  onShopResult?: (ok: boolean, message: string) => void;
  onDisconnect: (reason: string) => void;
}

const PEER_PREFIX = 'arek-mabar-v2-';
const BT_DEV_PEER_PREFIX = 'arek-bt-dev-';

export function normalizeDevicePeerSlug(deviceName: string): string {
  return String(deviceName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22);
}

export interface DiscoveredRoom {
  code: string;
  hostName: string;
  deviceName: string;
  connType: 'bluetooth' | 'wifi';
  hostRole: MabarRole;
  playerCount: number;
  maxPlayers: number;
}

export interface DiscoveredBtDevice {
  id: string;
  name: string;
  connected: boolean;
  kind: 'ble' | 'gamepad';
}

export interface BluetoothSignalPayload {
  kind: 'offer' | 'answer';
  room: string;
  sdp: string;
  device?: string;
}

export function encodeBluetoothSignal(payload: BluetoothSignalPayload): string {
  const prefix = payload.kind === 'offer' ? 'BT1:' : 'BT2:';
  const json = JSON.stringify({
    r: payload.room,
    s: payload.sdp,
    ...(payload.device ? { d: payload.device } : {}),
  });
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return prefix + b64;
}

export function decodeBluetoothSignal(token: string): BluetoothSignalPayload | null {
  try {
    const trimmed = token.trim();
    const isOffer = trimmed.startsWith('BT1:');
    const isAnswer = trimmed.startsWith('BT2:');
    if (!isOffer && !isAnswer) return null;
    const raw = trimmed.slice(4).replace(/-/g, '+').replace(/_/g, '/');
    const padded = raw + '==='.slice((raw.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { r?: string; s?: string; d?: string };
    if (!parsed || typeof parsed.s !== 'string' || parsed.s.length < 10) return null;
    return {
      kind: isOffer ? 'offer' : 'answer',
      room: typeof parsed.r === 'string' && parsed.r ? parsed.r : 'BT00',
      sdp: parsed.s,
      device: typeof parsed.d === 'string' && parsed.d ? parsed.d : undefined,
    };
  } catch {
    return null;
  }
}

function isLocalLanHost(): boolean {
  const host = window.location.hostname;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    window.location.port === '3000' ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host) ||
    /^169\.254\./.test(host) ||
    /\.local$/i.test(host)
  );
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let res = '';
  for (let i = 0; i < 4; i++) {
    res += chars[Math.floor(Math.random() * chars.length)];
  }
  return res;
}

export class LocalPeerManager {
  // Socket.IO LAN Transport
  private socket: Socket | null = null;

  // PeerJS WebRTC Fallback Transport
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private hostConnection: DataConnection | null = null;

  // Offline / Bluetooth PAN Direct WebRTC DataChannel Transport (0 Internet Quota)
  private rtcPeers = new Map<string, { pc: RTCPeerConnection; dc: RTCDataChannel | null; playerId?: string }>();
  private pendingRtcOfferId: string | null = null;
  private hostRtc: { pc: RTCPeerConnection; dc: RTCDataChannel | null } | null = null;

  public transport: 'socket.io' | 'peerjs' | 'offline-rtc' | 'none' = 'none';
  public isHost = false;
  public roomCode = '';
  public localPlayerId = 'p1';
  public localRole: MabarRole = 'coop';
  public gameMode: MabarGameMode = 'survival';
  public selectedHeroId: HeroId = 'bima';
  public connected = false;
  public pingMs = 0;
  public snapsReceived = 0;
  public lastSnapReceivedAt = 0;

  public lobbyPlayers: LobbyPlayerInfo[] = [];
  public clientInputs = new Map<string, PlayerInput>();
  private clientLastSeq = new Map<string, number>();

  private callbacks: LocalPeerCallbacks;
  private pingInterval: number | null = null;
  private seqCounter = 0;
  private lastSnapSeq = -1;
  private lastSentInput: PlayerInput | null = null;
  private lastInputSendTime = 0;

  constructor(callbacks: LocalPeerCallbacks) {
    this.callbacks = callbacks;
  }

  /**
   * Create a new Mabar room.
   * Tries LAN Socket.IO first (<2ms latency, no internet needed).
   * Falls back to PeerJS WebRTC if no local Node.js server is detected.
   */
  public hostDeviceName = '';

  public createRoom(
    role: 'coop' | 'monitor',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId = 'bima',
    connType: 'wifi' | 'bluetooth' = 'wifi',
    deviceName = ''
  ): string {
    this.disconnect();
    this.isHost = true;
    this.localRole = role;
    this.selectedHeroId = heroId;
    this.localPlayerId = role === 'monitor' ? 'monitor' : 'p1';
    this.roomCode = generateRoomCode();
    this.hostDeviceName = deviceName.trim().slice(0, 24);

    this.callbacks.onStatus(
      connType === 'bluetooth'
        ? `Membuat room Bluetooth (${this.hostDeviceName || this.roomCode})...`
        : `Membuat room local [${this.roomCode}]...`
    );

    // Detect if we can connect to local Node.js + Socket.IO server (Wi-Fi LAN or Bluetooth PAN)
    const isHttp = window.location.protocol.startsWith('http');
    const isLocalServer = isLocalLanHost();

    if (isHttp && isLocalServer) {
      this.initSocketIoHost(role, playerName, paletteIndex, heroId, connType, this.hostDeviceName);
    } else {
      // Fallback or direct PeerJS (supports custom Device Name ID in Bluetooth mode!)
      this.initPeerHost(role, playerName, paletteIndex, heroId, connType, this.hostDeviceName);
    }

    return this.roomCode;
  }

  public async joinByDeviceName(
    targetDeviceName: string,
    role: 'coop' | 'stick',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId = 'bima',
    myDeviceName = ''
  ): Promise<{ ok: boolean; message: string }> {
    const query = targetDeviceName.trim();
    if (!query) {
      return { ok: false, message: 'Masukkan nama perangkat Host yang ingin dituju!' };
    }

    // 1. Check local Node.js PAN / LAN server first
    const rooms = await this.discoverLocalRooms();
    const qLower = query.toLowerCase();
    const match = rooms.find(
      (r) =>
        r.deviceName.toLowerCase() === qLower ||
        r.deviceName.toLowerCase().includes(qLower) ||
        r.hostName.toLowerCase().includes(qLower) ||
        r.code.toLowerCase() === qLower
    );
    if (match) {
      this.joinRoom(match.code, role, playerName, paletteIndex, heroId, myDeviceName);
      return {
        ok: true,
        message: `Menghubungkan ke ${match.deviceName || match.hostName} [${match.code}]...`,
      };
    }

    // 2. Fallback: connect directly via deterministic PeerJS Device Name Peer ID
    const slug = normalizeDevicePeerSlug(query);
    if (slug.length < 2) {
      return { ok: false, message: 'Nama perangkat minimal 2 huruf/angka!' };
    }
    this.disconnect();
    this.isHost = false;
    this.roomCode = query.toUpperCase().slice(0, 12);
    this.localRole = role;
    this.selectedHeroId = heroId;
    this.callbacks.onStatus(`Mencari perangkat "${query}"...`);
    this.connectPeerTarget(
      BT_DEV_PEER_PREFIX + slug,
      query,
      role,
      playerName,
      paletteIndex,
      heroId,
      myDeviceName
    );
    return { ok: true, message: `Mencari perangkat "${query}"...` };
  }

  public async discoverLocalRooms(): Promise<DiscoveredRoom[]> {
    if (typeof fetch === 'undefined' || !window.location.protocol.startsWith('http')) {
      return [];
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? window.setTimeout(() => ctrl.abort(), 2500) : null;
    try {
      const res = await fetch('/api/rooms', { signal: ctrl?.signal });
      if (!res.ok) return [];
      const data = (await res.json()) as { rooms?: DiscoveredRoom[] };
      return Array.isArray(data.rooms) ? data.rooms : [];
    } catch {
      return [];
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  }

  public getConnectedBluetoothGamepads(): DiscoveredBtDevice[] {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return [];
    }
    const pads: DiscoveredBtDevice[] = [];
    const list = navigator.getGamepads();
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (!g || !g.connected) continue;
      pads.push({
        id: `pad-${g.index}`,
        name: g.id ? g.id.slice(0, 38) : `Gamepad #${g.index + 1}`,
        connected: true,
        kind: 'gamepad',
      });
    }
    return pads;
  }

  public async scanWebBluetoothDevice(): Promise<{ device?: DiscoveredBtDevice; error?: string }> {
    const btApi =
      typeof navigator !== 'undefined'
        ? (navigator as unknown as {
            bluetooth?: {
              requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<{
                id?: string;
                name?: string;
                gatt?: { connected?: boolean };
              }>;
            };
          }).bluetooth
        : undefined;

    if (!btApi || typeof btApi.requestDevice !== 'function') {
      return {
        error:
          'Scan Device OS hanya tersedia di Chrome/Edge via HTTPS atau localhost. Gunakan Cari Room di jaringan Bluetooth PAN!',
      };
    }

    try {
      const dev = await btApi.requestDevice({ acceptAllDevices: true });
      return {
        device: {
          id: dev.id || `ble-${Date.now()}`,
          name: dev.name || 'Perangkat Bluetooth Sekitar',
          connected: !!dev.gatt?.connected,
          kind: 'ble',
        },
      };
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e?.name === 'NotFoundError' || e?.name === 'AbortError') {
        return { error: 'Pencarian perangkat Bluetooth dibatalkan.' };
      }
      return { error: e?.message || 'Gagal memindai perangkat Bluetooth.' };
    }
  }

  /**
   * Join an existing Mabar room.
   */
  public joinRoom(
    roomCode: string,
    role: 'coop' | 'stick',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId = 'bima',
    deviceName = ''
  ): void {
    this.disconnect();
    const cleanedCode = roomCode.trim().toUpperCase().slice(0, 4);
    if (!cleanedCode) {
      this.callbacks.onStatus('Masukkan 4 digit kode room!', true);
      return;
    }

    this.isHost = false;
    this.roomCode = cleanedCode;
    this.localRole = role;
    this.selectedHeroId = heroId;
    this.callbacks.onStatus(`Menghubungkan ke room [${this.roomCode}] via Wi-Fi/Hotspot/Bluetooth PAN...`);

    const isHttp = window.location.protocol.startsWith('http');
    const isLocalServer = isLocalLanHost();

    if (isHttp && isLocalServer) {
      this.initSocketIoClient(cleanedCode, role, playerName, paletteIndex, heroId, deviceName);
    } else {
      this.initPeerClient(cleanedCode, role, playerName, paletteIndex, heroId, deviceName);
    }
  }

  // =========================================================================
  // SOCKET.IO LAN TRANSPORT
  // =========================================================================

  private initSocketIoHost(
    role: 'coop' | 'monitor',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId,
    connType: 'wifi' | 'bluetooth' = 'wifi',
    deviceName = ''
  ): void {
    try {
      this.socket = io(window.location.origin, {
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 400,
        timeout: 3000,
        transports: ['websocket', 'polling'],
      });

      let connectedOnce = false;

      this.socket.on('connect', () => {
        connectedOnce = true;
        this.transport = 'socket.io';
        this.connected = true;

        this.socket!.emit('create_room', {
          roomCode: this.roomCode,
          role,
          playerName,
          paletteIndex,
          heroId,
          mode: this.gameMode,
          connType,
          deviceName,
        });

        this.startSocketPingLoop();
      });

      this.socket.on('welcome', (data: { playerId: string; hostRole: MabarRole; roomCode: string }) => {
        this.localPlayerId = data.playerId;
        this.roomCode = data.roomCode;
        this.callbacks.onStatus(`Room aktif via LAN Socket.IO! Bagikan kode [${this.roomCode}].`);
      });

      this.socket.on('lobby_update', (data: { roomCode: string; players: LobbyPlayerInfo[]; mode?: MabarGameMode }) => {
        this.lobbyPlayers = data.players;
        if (data.mode) this.gameMode = data.mode;
        this.callbacks.onLobbyUpdate(data.roomCode, data.players, this.localPlayerId, true, this.gameMode);
      });

      this.socket.on('client_input', (data: { playerId: string; seq: number; input: PlayerInput }) => {
        if (data.playerId && data.input) {
          this.mergeClientInput(data.playerId, data.seq ?? 0, data.input);
        }
      });

      this.socket.on('client_pick_skill', (data: { playerId: string; kind: 'buff' | 'ult'; choice: string }) => {
        if (data.playerId && data.choice) {
          this.callbacks.onClientPickSkill?.(data.playerId, data.kind, data.choice);
        }
      });

      this.socket.on('client_buy_item', (data: { playerId: string; itemId: ShopItemId }) => {
        if (data.playerId && data.itemId) {
          this.callbacks.onClientBuyItem?.(data.playerId, data.itemId);
        }
      });

      this.socket.on('client_skip_intermission', (data: { playerId: string }) => {
        if (data.playerId) {
          this.callbacks.onClientSkipIntermission?.(data.playerId);
        }
      });

      this.socket.on('player_left', (data: { playerId: string }) => {
        this.clientInputs.delete(data.playerId);
      });

      this.socket.on('pong_check', (data: { timestamp: number }) => {
        this.pingMs = Math.max(1, Math.round(performance.now() - data.timestamp));
      });

      this.socket.on('connect_error', () => {
        if (!connectedOnce) {
          console.log('[Net] Socket.IO LAN server not responding, falling back to WebRTC PeerJS...');
          this.socket?.disconnect();
          this.socket = null;
          this.initPeerHost(role, playerName, paletteIndex, heroId);
        }
      });
    } catch {
      this.initPeerHost(role, playerName, paletteIndex, heroId, connType, deviceName);
    }
  }

  private initSocketIoClient(
    roomCode: string,
    role: 'coop' | 'stick',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId,
    deviceName = ''
  ): void {
    try {
      this.socket = io(window.location.origin, {
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 400,
        timeout: 3000,
        transports: ['websocket', 'polling'],
      });

      let connectedOnce = false;

      this.socket.on('connect', () => {
        connectedOnce = true;
        this.transport = 'socket.io';
        this.connected = true;

        this.socket!.emit('join_room', {
          roomCode,
          role,
          playerName,
          paletteIndex,
          heroId,
          deviceName,
        });

        this.startSocketPingLoop();
      });

      this.socket.on('welcome', (data: { playerId: string; hostRole: MabarRole; roomCode: string }) => {
        this.localPlayerId = data.playerId;
        this.callbacks.onStatus(`Tersambung via LAN Socket.IO sebagai ${this.localPlayerId.toUpperCase()}!`);
      });

      this.socket.on('status_error', (data: { message: string }) => {
        this.callbacks.onStatus(data.message, true);
      });

      this.socket.on('lobby_update', (data: { roomCode: string; players: LobbyPlayerInfo[]; mode?: MabarGameMode }) => {
        this.lobbyPlayers = data.players;
        if (data.mode) this.gameMode = data.mode;
        this.callbacks.onLobbyUpdate(data.roomCode, data.players, this.localPlayerId, false, this.gameMode);
      });

      this.socket.on('start_game', () => {
        this.lastSnapSeq = -1;
        this.lastSentInput = null;
        this.callbacks.onGameStart();
      });

      this.socket.on('snap', (snap: CompactGameSnapshot) => {
        if (!snap) return;
        if (snap.seq <= this.lastSnapSeq) return;
        this.lastSnapSeq = snap.seq;
        this.snapsReceived++;
        this.lastSnapReceivedAt = performance.now();
        this.callbacks.onSnapshot(snap);
      });

      this.socket.on('stick_snap', (snap: StickPersonalSnapshot) => {
        if (snap.seq <= this.lastSnapSeq) return;
        this.lastSnapSeq = snap.seq;
        this.callbacks.onStickSnapshot(snap);
      });

      this.socket.on('prompt_skill', (data: { kind: 'buff' | 'ult'; choices: string[] }) => {
        this.callbacks.onSkillPrompt(data.kind, data.choices);
      });

      this.socket.on('shop_result', (data: { ok: boolean; message: string }) => {
        this.callbacks.onShopResult?.(data.ok, data.message);
      });

      this.socket.on('room_closed', (data: { reason: string }) => {
        this.disconnect();
        this.callbacks.onDisconnect(data.reason || 'Host meninggalkan room.');
      });

      this.socket.on('pong_check', (data: { timestamp: number }) => {
        this.pingMs = Math.max(1, Math.round(performance.now() - data.timestamp));
      });

      this.socket.on('connect_error', () => {
        if (!connectedOnce) {
          console.log('[Net] Socket.IO LAN server not responding, falling back to WebRTC PeerJS...');
          this.socket?.disconnect();
          this.socket = null;
          this.initPeerClient(roomCode, role, playerName, paletteIndex, heroId, deviceName);
        }
      });
    } catch {
      this.initPeerClient(roomCode, role, playerName, paletteIndex, heroId, deviceName);
    }
  }

  // =========================================================================
  // PEERJS WEBRTC FALLBACK TRANSPORT
  // =========================================================================

  private initPeerHost(
    role: 'coop' | 'monitor',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId,
    connType: 'wifi' | 'bluetooth' = 'wifi',
    deviceName = ''
  ): void {
    this.transport = 'peerjs';
    const cleanDev = deviceName.trim().slice(0, 24);
    const devSlug = connType === 'bluetooth' ? normalizeDevicePeerSlug(cleanDev) : '';
    const useDeviceId = connType === 'bluetooth' && devSlug.length >= 2;
    const peerId = useDeviceId ? BT_DEV_PEER_PREFIX + devSlug : PEER_PREFIX + this.roomCode;
    this.peer = new Peer(peerId, { debug: 1 });

    this.peer.on('open', () => {
      this.connected = true;
      this.lobbyPlayers = [
        {
          id: this.localPlayerId,
          name: role === 'monitor' ? 'LAYAR MONITOR' : playerName,
          deviceName: cleanDev,
          paletteIndex,
          heroId,
          role,
          isHost: true,
          pingMs: 0,
        },
      ];
      const hostHint = useDeviceId && cleanDev ? `Perangkat "${cleanDev}" / Kode [${this.roomCode}]` : `kode [${this.roomCode}]`;
      this.callbacks.onStatus(`Room aktif via P2P! Teman bisa gabung lewat ${hostHint}.`);
      this.callbacks.onLobbyUpdate(this.roomCode, this.lobbyPlayers, this.localPlayerId, true, this.gameMode);
    });

    this.peer.on('connection', (conn) => {
      this.handleIncomingPeerClient(conn);
    });

    this.peer.on('error', (err) => {
      console.warn('[Peer Host Error]', err);
      if (err.type === 'unavailable-id') {
        if (useDeviceId) {
          this.initPeerHost(role, playerName, paletteIndex, heroId, 'wifi', cleanDev);
        } else {
          this.roomCode = generateRoomCode();
          this.initPeerHost(role, playerName, paletteIndex, heroId, connType, cleanDev);
        }
      } else {
        this.callbacks.onStatus(`Koneksi error: ${err.message}`, true);
      }
    });
  }

  private initPeerClient(
    roomCode: string,
    role: 'coop' | 'stick',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId,
    deviceName = ''
  ): void {
    this.connectPeerTarget(
      PEER_PREFIX + roomCode,
      roomCode,
      role,
      playerName,
      paletteIndex,
      heroId,
      deviceName
    );
  }

  private connectPeerTarget(
    targetPeerId: string,
    displayLabel: string,
    role: 'coop' | 'stick',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId,
    deviceName = ''
  ): void {
    this.transport = 'peerjs';
    this.peer = new Peer({ debug: 1 });

    this.peer.on('open', () => {
      const conn = this.peer!.connect(targetPeerId, {
        serialization: 'json',
        reliable: true,
      });
      this.hostConnection = conn;

      conn.on('open', () => {
        this.connected = true;
        this.callbacks.onStatus('Terhubung ke Host! Mengirim data profil...');
        conn.send({
          t: 'join',
          name: playerName,
          pal: paletteIndex,
          role,
          heroId,
          deviceName: deviceName.trim().slice(0, 24),
        } as NetMessage);

        this.startPeerPingLoop();
      });

      conn.on('data', (data) => {
        this.handlePeerMessageFromHost(data as NetMessage);
      });

      conn.on('close', () => {
        this.disconnect();
        this.callbacks.onDisconnect('Terputus dari Host room.');
      });

      conn.on('error', (err) => {
        console.warn('[Peer Client Conn Error]', err);
        this.callbacks.onStatus(`Koneksi terganggu: ${err.message}`, true);
      });
    });

    this.peer.on('error', (err) => {
      console.warn('[Peer Client Error]', err);
      if (err.type === 'peer-unavailable') {
        this.callbacks.onStatus(
          `Perangkat/Room "${displayLabel}" tidak ditemukan! Pastikan Host sudah menekan BUAT ROOM BLUETOOTH.`,
          true
        );
      } else {
        this.callbacks.onStatus(`Gagal terhubung: ${err.message}`, true);
      }
    });
  }

  // =========================================================================
  // BLUETOOTH PAN / OFFLINE DIRECT P2P WEBRTC TRANSPORT (0 INTERNET QUOTA)
  // =========================================================================

  private waitIceGathering(pc: RTCPeerConnection, timeoutMs = 1600): Promise<void> {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onState);
        resolve();
      };
      const onState = () => {
        if (pc.iceGatheringState === 'complete') done();
      };
      const timer = window.setTimeout(done, timeoutMs);
      pc.addEventListener('icegatheringstatechange', onState);
    });
  }

  public async createBluetoothHostOffer(
    role: 'coop' | 'monitor',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId = 'bima',
    deviceName = ''
  ): Promise<string> {
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('Browser tidak mendukung WebRTC Direct P2P.');
    }
    const cleanDev = deviceName.trim().slice(0, 24);
    if (!this.isHost || this.transport !== 'offline-rtc') {
      this.disconnect();
      this.isHost = true;
      this.transport = 'offline-rtc';
      this.localRole = role;
      this.selectedHeroId = heroId;
      this.localPlayerId = role === 'monitor' ? 'monitor' : 'p1';
      this.roomCode = generateRoomCode();
      this.hostDeviceName = cleanDev;
      this.connected = true;
      this.lobbyPlayers = [
        {
          id: this.localPlayerId,
          name: playerName || 'Cak Host',
          deviceName: cleanDev,
          paletteIndex,
          heroId,
          role,
          isHost: true,
          pingMs: 0,
        },
      ];
      this.callbacks.onStatus(`Room Bluetooth P2P (${cleanDev || this.roomCode}) siap! Kirim kode Offer ke teman.`);
      this.callbacks.onLobbyUpdate(this.roomCode, this.lobbyPlayers, this.localPlayerId, true, this.gameMode);
    }

    // Close unconsumed pending offer if regenerating
    if (this.pendingRtcOfferId) {
      const stale = this.rtcPeers.get(this.pendingRtcOfferId);
      if (stale && !stale.playerId) {
        try {
          stale.dc?.close();
          stale.pc.close();
        } catch {}
        this.rtcPeers.delete(this.pendingRtcOfferId);
      }
      this.pendingRtcOfferId = null;
    }

    const peerKey = `bt-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const pc = new RTCPeerConnection({ iceServers: [] });
    const dc = pc.createDataChannel('arek-bt', { ordered: true });
    const entry: { pc: RTCPeerConnection; dc: RTCDataChannel | null; playerId?: string } = { pc, dc };
    this.rtcPeers.set(peerKey, entry);
    this.pendingRtcOfferId = peerKey;

    this.attachHostRtcChannel(peerKey, entry, dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.waitIceGathering(pc, 1600);
    const sdp = pc.localDescription?.sdp || offer.sdp || '';
    return encodeBluetoothSignal({ kind: 'offer', room: this.roomCode, sdp, device: cleanDev || this.hostDeviceName || undefined });
  }

  public async completeBluetoothAnswer(answerToken: string): Promise<void> {
    const decoded = decodeBluetoothSignal(answerToken);
    if (!decoded || decoded.kind !== 'answer') {
      throw new Error('Kode Balasan Bluetooth (BT2:...) tidak valid!');
    }
    const targetKey = this.pendingRtcOfferId;
    if (!targetKey) {
      throw new Error('Buat Kode Bluetooth Offer dulu sebelum memasukkan balasan.');
    }
    const entry = this.rtcPeers.get(targetKey);
    if (!entry) {
      throw new Error('Sesi Offer sudah kedaluwarsa, silakan buat Offer baru.');
    }
    await entry.pc.setRemoteDescription({ type: 'answer', sdp: decoded.sdp });
    this.pendingRtcOfferId = null;
    this.callbacks.onStatus('Handshake Bluetooth selesai! Menunggu channel terbuka...');
  }

  public async acceptBluetoothOffer(
    offerToken: string,
    role: 'coop' | 'stick',
    playerName: string,
    paletteIndex: number,
    heroId: HeroId = 'bima',
    deviceName = ''
  ): Promise<string> {
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('Browser tidak mendukung WebRTC Direct P2P.');
    }
    const decoded = decodeBluetoothSignal(offerToken);
    if (!decoded || decoded.kind !== 'offer') {
      throw new Error('Kode Offer Bluetooth (BT1:...) tidak valid!');
    }

    const cleanDev = deviceName.trim().slice(0, 24);
    this.disconnect();
    this.isHost = false;
    this.transport = 'offline-rtc';
    this.roomCode = decoded.room;
    this.hostDeviceName = decoded.device || '';
    this.localRole = role;
    this.selectedHeroId = heroId;

    const pc = new RTCPeerConnection({ iceServers: [] });
    this.hostRtc = { pc, dc: null };

    pc.ondatachannel = (ev) => {
      const dc = ev.channel;
      if (!this.hostRtc) return;
      this.hostRtc.dc = dc;
      dc.onopen = () => {
        this.connected = true;
        const targetLabel = this.hostDeviceName || this.roomCode;
        this.callbacks.onStatus(`Tersambung via Bluetooth P2P ke ${targetLabel}!`);
        this.sendToHost({
          t: 'join',
          name: playerName,
          pal: paletteIndex,
          role,
          heroId,
          deviceName: cleanDev,
        });
        this.startPeerPingLoop();
      };
      dc.onmessage = (msgEv) => {
        try {
          const msg = JSON.parse(String(msgEv.data)) as NetMessage;
          this.handlePeerMessageFromHost(msg);
        } catch {}
      };
      dc.onclose = () => {
        this.disconnect();
        this.callbacks.onDisconnect('Koneksi Bluetooth P2P terputus dari Host.');
      };
    };

    await pc.setRemoteDescription({ type: 'offer', sdp: decoded.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.waitIceGathering(pc, 1600);
    const sdp = pc.localDescription?.sdp || answer.sdp || '';
    this.callbacks.onStatus('Kode Balasan siap! Kirim ke Host agar channel terbuka.');
    return encodeBluetoothSignal({ kind: 'answer', room: this.roomCode, sdp, device: cleanDev || undefined });
  }

  private attachHostRtcChannel(
    peerKey: string,
    entry: { pc: RTCPeerConnection; dc: RTCDataChannel | null; playerId?: string },
    dc: RTCDataChannel
  ): void {
    const sendReply = (msg: NetMessage) => {
      if (dc.readyState === 'open') {
        try {
          dc.send(JSON.stringify(msg));
        } catch {}
      }
    };
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as NetMessage;
        this.handleHostInboundMessage(
          msg,
          () => entry.playerId,
          (newId) => {
            entry.playerId = newId;
          },
          sendReply
        );
      } catch {}
    };
    dc.onclose = () => {
      const pId = entry.playerId;
      this.rtcPeers.delete(peerKey);
      if (pId) {
        this.lobbyPlayers = this.lobbyPlayers.filter((p) => p.id !== pId);
        this.clientInputs.delete(pId);
        this.broadcastLobbyUpdate();
      }
    };
  }

  private handleHostInboundMessage(
    msg: NetMessage,
    getPlayerId: () => string | undefined,
    setPlayerId: (id: string) => void,
    sendReply: (msg: NetMessage) => void
  ): void {
    if (msg.t === 'join') {
      const maxPlayers = 5;
      const usedIds = new Set(this.lobbyPlayers.map((p) => p.id));
      let nextId = '';
      for (let i = 1; i <= maxPlayers; i++) {
        const candidate = `p${i}`;
        if (!usedIds.has(candidate)) {
          nextId = candidate;
          break;
        }
      }
      if (!nextId) {
        sendReply({ t: 'toast', message: `Room penuh (maks ${maxPlayers} pemain).` });
        return;
      }

      const heroPool: HeroId[] = ['bima', 'mat_clurit', 'bambang', 'gus_dimas', 'pak_rt', 'mbak_sri'];
      const takenHeroes = new Set(
        this.lobbyPlayers.filter((p) => p.id !== 'monitor' && p.heroId).map((p) => p.heroId as HeroId)
      );
      const assignedHero: HeroId =
        msg.heroId && !takenHeroes.has(msg.heroId)
          ? msg.heroId
          : heroPool.find((h) => !takenHeroes.has(h)) || 'bima';

      const newPlayer: LobbyPlayerInfo = {
        id: nextId,
        name: msg.name || `Arek ${nextId.toUpperCase()}`,
        deviceName: String(msg.deviceName || '').trim().slice(0, 24),
        paletteIndex: msg.pal,
        heroId: assignedHero,
        role: msg.role,
        isHost: false,
        pingMs: 0,
      };

      this.lobbyPlayers.push(newPlayer);
      setPlayerId(nextId);

      sendReply({
        t: 'welcome',
        playerId: nextId,
        isHost: false,
        hostRole: this.localRole,
      });

      this.broadcastLobbyUpdate();
    } else if (msg.t === 'set_role') {
      const playerId = getPlayerId();
      const pl = this.lobbyPlayers.find((p) => p.id === playerId);
      if (pl && !pl.isHost) {
        pl.role = msg.role === 'stick' ? 'stick' : 'coop';
        this.broadcastLobbyUpdate();
      }
    } else if (msg.t === 'input') {
      const playerId = getPlayerId();
      if (playerId) {
        this.mergeClientInput(playerId, msg.seq ?? 0, msg.input);
      }
    } else if (msg.t === 'pick_hero') {
      const playerId = getPlayerId();
      const pl = this.lobbyPlayers.find((p) => p.id === playerId);
      if (pl) {
        const takenByOther = this.lobbyPlayers.some(
          (p) => p.id !== pl.id && p.id !== 'monitor' && p.heroId === msg.heroId
        );
        if (takenByOther) {
          sendReply({ t: 'toast', message: 'Hero sudah dipakai pemain lain! Pilih hero lain.' });
          return;
        }
        pl.heroId = msg.heroId;
        this.broadcastLobbyUpdate();
      }
    } else if (msg.t === 'set_mode') {
      this.gameMode = 'survival';
      this.broadcastLobbyUpdate();
    } else if (msg.t === 'ping') {
      sendReply({ t: 'pong', timestamp: msg.timestamp });
    } else if (msg.t === 'pick_skill') {
      const playerId = getPlayerId();
      if (playerId && msg.choice) {
        this.callbacks.onClientPickSkill?.(playerId, msg.kind, msg.choice);
      }
    } else if (msg.t === 'buy_item') {
      const playerId = getPlayerId();
      if (playerId) {
        this.callbacks.onClientBuyItem?.(playerId, msg.itemId);
      }
    } else if (msg.t === 'skip_intermission') {
      const playerId = getPlayerId();
      if (playerId) {
        this.callbacks.onClientSkipIntermission?.(playerId);
      }
    }
  }

  private sendToHost(msg: NetMessage): void {
    if (this.transport === 'offline-rtc') {
      const dc = this.hostRtc?.dc;
      if (dc && dc.readyState === 'open') {
        try {
          dc.send(JSON.stringify(msg));
        } catch {}
      }
      return;
    }
    if (this.hostConnection && this.hostConnection.open) {
      this.hostConnection.send(msg);
    }
  }

  private handleIncomingPeerClient(conn: DataConnection): void {
    // Register immediately so snapshots are NEVER missed even if 'open' already fired or 'data' arrives first!
    this.connections.set(conn.peer, conn);

    conn.on('open', () => {
      this.connections.set(conn.peer, conn);
    });

    conn.on('data', (data) => {
      if (!this.connections.has(conn.peer)) {
        this.connections.set(conn.peer, conn);
      }
      this.handleHostInboundMessage(
        data as NetMessage,
        () => (conn as any)._playerId,
        (id) => {
          (conn as any)._playerId = id;
        },
        (reply) => {
          if (conn.open) conn.send(reply);
        }
      );
    });

    conn.on('close', () => {
      const playerId = (conn as any)._playerId;
      this.connections.delete(conn.peer);
      if (playerId) {
        this.lobbyPlayers = this.lobbyPlayers.filter((p) => p.id !== playerId);
        this.clientInputs.delete(playerId);
        this.broadcastLobbyUpdate();
      }
    });
  }

  private handlePeerMessageFromHost(msg: NetMessage): void {
    switch (msg.t) {
      case 'welcome':
        this.localPlayerId = msg.playerId;
        this.callbacks.onStatus(`Tersambung sebagai ${this.localPlayerId.toUpperCase()}!`);
        break;
      case 'lobby_update':
        this.lobbyPlayers = msg.players;
        if (msg.mode) this.gameMode = msg.mode;
        this.callbacks.onLobbyUpdate(msg.roomCode, msg.players, this.localPlayerId, false, this.gameMode);
        break;
      case 'start_game':
        this.lastSnapSeq = -1;
        this.lastSentInput = null;
        this.callbacks.onGameStart();
        break;
      case 'snap':
        if (!msg.snap || msg.snap.seq <= this.lastSnapSeq) break;
        this.lastSnapSeq = msg.snap.seq;
        this.snapsReceived++;
        this.lastSnapReceivedAt = performance.now();
        this.callbacks.onSnapshot(msg.snap);
        break;
      case 'stick_snap': {
        const payload = (msg as any).snap || msg;
        if (payload.seq <= this.lastSnapSeq) break;
        this.lastSnapSeq = payload.seq;
        this.callbacks.onStickSnapshot(payload);
        break;
      }
      case 'prompt_skill':
        this.callbacks.onSkillPrompt(msg.kind, msg.choices);
        break;
      case 'shop_result':
        this.callbacks.onShopResult?.(msg.ok, msg.message);
        break;
      case 'pong':
        this.pingMs = Math.max(1, Math.round(performance.now() - msg.timestamp));
        break;
    }
  }

  // =========================================================================
  // UNIFIED PUBLIC ACTIONS
  // =========================================================================

  public broadcastLobbyUpdate(): void {
    if (!this.isHost) return;
    if (this.transport === 'socket.io') {
      // Server automatically emits lobby_update
    } else {
      const msg: NetMessage = {
        t: 'lobby_update',
        roomCode: this.roomCode,
        players: this.lobbyPlayers,
        mode: this.gameMode,
      };
      this.broadcastPeerMessage(msg);
      this.callbacks.onLobbyUpdate(this.roomCode, this.lobbyPlayers, this.localPlayerId, true, this.gameMode);
    }
  }

  public sendStartGame(): void {
    if (!this.isHost) return;
    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('start_game');
    } else {
      this.broadcastPeerMessage({ t: 'start_game' });
    }
    this.callbacks.onGameStart();
  }

  public sendPickHero(heroId: HeroId): void {
    const takenByOther = this.lobbyPlayers.some(
      (p) => p.id !== this.localPlayerId && p.id !== 'monitor' && p.heroId === heroId
    );
    if (takenByOther) {
      this.callbacks.onStatus('Hero ini sudah dipilih pemain lain! Pilih hero lain.');
      return;
    }

    this.selectedHeroId = heroId;
    const me = this.lobbyPlayers.find((p) => p.id === this.localPlayerId);
    if (me) me.heroId = heroId;

    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('pick_hero', { heroId });
    } else {
      if (this.isHost) {
        this.callbacks.onLobbyUpdate(this.roomCode, this.lobbyPlayers, this.localPlayerId, true, this.gameMode);
        this.broadcastLobbyUpdate();
      } else {
        this.sendToHost({ t: 'pick_hero', heroId });
      }
    }
  }

  public sendSetGameMode(_mode: MabarGameMode): void {
    this.gameMode = 'survival';
    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('set_mode', { mode: 'survival' });
    } else {
      if (this.isHost) {
        this.broadcastLobbyUpdate();
      } else {
        this.sendToHost({ t: 'set_mode', mode: 'survival' });
      }
    }
  }

  public sendSetRole(role: 'coop' | 'stick'): void {
    this.localRole = role;
    const me = this.lobbyPlayers.find((p) => p.id === this.localPlayerId);
    if (me && !me.isHost) {
      me.role = role;
    }

    if (!this.connected || this.isHost) return;
    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('set_role', { role });
    } else {
      this.sendToHost({ t: 'set_role', role });
    }
  }

  /**
   * Merge incoming client input on Host without dropping edge-triggered button presses
   * that arrive between simulation ticks, while rejecting stale out-of-order packets.
   */
  private mergeClientInput(playerId: string, seq: number, incoming: PlayerInput): void {
    const prevSeq = this.clientLastSeq.get(playerId) ?? -1;
    if (seq > 0 && seq <= prevSeq) return;
    if (seq > 0) this.clientLastSeq.set(playerId, seq);

    const prev = this.clientInputs.get(playerId);
    if (!prev) {
      this.clientInputs.set(playerId, { ...incoming });
      return;
    }

    this.clientInputs.set(playerId, {
      ...incoming,
      jumpPressed: prev.jumpPressed || incoming.jumpPressed,
      dashPressed: prev.dashPressed || incoming.dashPressed,
      meleePressed: prev.meleePressed || incoming.meleePressed,
      projPressed: prev.projPressed || incoming.projPressed,
      ultPressed: prev.ultPressed || incoming.ultPressed,
      shopPressed: prev.shopPressed || incoming.shopPressed,
    });
  }

  /**
   * Read and consume edge-triggered presses for a remote player on Host.
   * Ensures every button press fires exactly once (never dropped, never repeated).
   */
  public consumeClientInput(playerId: string): PlayerInput | undefined {
    const cur = this.clientInputs.get(playerId);
    if (!cur) return undefined;
    const out: PlayerInput = { ...cur };
    cur.jumpPressed = false;
    cur.dashPressed = false;
    cur.meleePressed = false;
    cur.projPressed = false;
    cur.ultPressed = false;
    cur.shopPressed = false;
    return out;
  }

  public sendInput(input: PlayerInput): void {
    if (!this.connected || this.isHost) return;

    const now = performance.now();
    const prev = this.lastSentInput;
    const hasActionPress =
      input.jumpPressed ||
      input.dashPressed ||
      input.meleePressed ||
      input.projPressed ||
      input.ultPressed ||
      input.shopPressed;

    const dirChanged =
      !prev ||
      prev.up !== input.up ||
      prev.down !== input.down ||
      prev.left !== input.left ||
      prev.right !== input.right ||
      Math.abs((prev.moveX ?? 0) - (input.moveX ?? 0)) > 0.04 ||
      Math.abs((prev.moveY ?? 0) - (input.moveY ?? 0)) > 0.04;

    const isMoving =
      input.up ||
      input.down ||
      input.left ||
      input.right ||
      Math.abs(input.moveX ?? 0) > 0.05 ||
      Math.abs(input.moveY ?? 0) > 0.05;

    // Immediate 0ms send on any button press or direction change; 15Hz heartbeat only while moving
    const shouldSend = hasActionPress || dirChanged || (isMoving && now - this.lastInputSendTime >= 66);
    if (!shouldSend) return;

    this.lastInputSendTime = now;
    this.lastSentInput = { ...input };
    this.seqCounter++;

    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('input', { seq: this.seqCounter, input });
    } else {
      this.sendToHost({
        t: 'input',
        seq: this.seqCounter,
        input,
      });
    }
  }

  public sendPickSkill(kind: 'buff' | 'ult', choice: string): void {
    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('pick_skill', { kind, choice });
    } else {
      this.sendToHost({
        t: 'pick_skill',
        kind,
        choice,
      });
    }
  }

  public sendBuyItem(itemId: ShopItemId): void {
    if (!this.connected || this.isHost) return;
    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('buy_item', { itemId });
    } else {
      this.sendToHost({ t: 'buy_item', itemId });
    }
  }

  public sendSkipIntermission(): void {
    if (!this.connected || this.isHost) return;
    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('skip_intermission');
    } else {
      this.sendToHost({ t: 'skip_intermission' });
    }
  }

  public sendShopResult(playerId: string, ok: boolean, message: string): void {
    if (!this.isHost) return;
    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('shop_result', { playerId, ok, message });
    } else if (this.transport === 'offline-rtc') {
      for (const [_, entry] of this.rtcPeers) {
        if (entry.playerId === playerId && entry.dc && entry.dc.readyState === 'open') {
          try {
            entry.dc.send(JSON.stringify({ t: 'shop_result', ok, message } as NetMessage));
          } catch {}
          break;
        }
      }
    } else {
      for (const [_, conn] of this.connections) {
        if ((conn as any)._playerId === playerId && conn.open) {
          conn.send({ t: 'shop_result', ok, message } as NetMessage);
          break;
        }
      }
    }
  }

  private buildStickSnapshot(snap: CompactGameSnapshot, pState: CompactGameSnapshot['players'][number]): StickPersonalSnapshot {
    const coreCenterX = snap.core.x !== undefined ? snap.core.x + 35 : 480;
    const nearPosWarkop = Math.hypot(pState.x - coreCenterX, pState.y - 313) <= 155;
    return {
      t: 'stick_snap',
      seq: snap.seq,
      status: snap.status,
      x: pState.x,
      y: pState.y,
      hp: pState.hp,
      maxHp: pState.maxHp,
      ult: pState.ult,
      maxUlt: pState.maxUlt,
      coins: pState.coins,
      reviveTickets: pState.reviveTickets ?? 0,
      gameMode: 'survival',
      wave: snap.wave,
      phase: snap.phase,
      intermissionTimer: snap.intermissionTimer,
      canShop: snap.phase === 'intermission' || nearPosWarkop,
      coreX: snap.core.x,
      basicLv: pState.basicLv || 0,
      pecutLv: pState.pecutLv || 0,
      ultLv: pState.ultLv || 0,
      core: snap.core,
      barricades: snap.barricades,
      elem: pState.elem,
      elemLv: pState.elemLv,
      soundCue: snap.sounds[0],
    };
  }

  public broadcastSnapshot(snap: CompactGameSnapshot): void {
    if (!this.isHost) return;

    if (this.transport === 'socket.io' && this.socket) {
      // 1. Reliable emit at 30Hz (never silently dropped by socket.io-client volatile check!)
      this.socket.emit('snap', { snap });

      // 2. Emit lightweight stick personal snapshots directly to each phone controller
      for (const pl of this.lobbyPlayers) {
        if (pl.role === 'stick' && !pl.isHost) {
          const pState = snap.players.find((p) => p.id === pl.id);
          if (pState) {
            const stickSnap = this.buildStickSnapshot(snap, pState);
            this.socket.emit('stick_snap', { playerId: pl.id, snap: stickSnap });
          }
        }
      }
    } else if (this.transport === 'offline-rtc') {
      for (const [_, entry] of this.rtcPeers) {
        const dc = entry.dc;
        if (!dc || dc.readyState !== 'open') continue;
        if (dc.bufferedAmount > 65536) continue;
        const pId = entry.playerId;
        const targetPl = this.lobbyPlayers.find((p) => p.id === pId);
        try {
          if (targetPl && targetPl.role === 'stick') {
            const pState = snap.players.find((p) => p.id === pId);
            if (pState) {
              const stickSnap = this.buildStickSnapshot(snap, pState);
              dc.send(JSON.stringify({ t: 'stick_snap', snap: stickSnap } as NetMessage));
            }
          } else {
            dc.send(JSON.stringify({ t: 'snap', snap } as NetMessage));
          }
        } catch {}
      }
    } else {
      // PeerJS fallback with generous backpressure guard (64KB) & safe DataChannel open check
      for (const [_, conn] of this.connections) {
        const dcState = (conn as any).dataChannel?.readyState;
        if (!conn.open && dcState !== 'open') continue;
        const buffered = (conn as any).dataChannel?.bufferedAmount ?? 0;
        if (buffered > 65536) continue;

        const pId = (conn as any)._playerId;
        const targetPl = this.lobbyPlayers.find((p) => p.id === pId);

        try {
          if (targetPl && targetPl.role === 'stick') {
            const pState = snap.players.find((p) => p.id === pId);
            if (pState) {
              const stickSnap = this.buildStickSnapshot(snap, pState);
              conn.send({ t: 'stick_snap', snap: stickSnap } as NetMessage);
            }
          } else {
            conn.send({ t: 'snap', snap } as NetMessage);
          }
        } catch {
          // Ignore transient send error on closing channel
        }
      }
    }
  }

  public promptClientSkill(playerId: string, kind: 'buff' | 'ult', choices: string[]): void {
    if (!this.isHost) return;

    if (this.transport === 'socket.io' && this.socket) {
      this.socket.emit('prompt_skill', { playerId, kind, choices });
    } else if (this.transport === 'offline-rtc') {
      for (const [_, entry] of this.rtcPeers) {
        if (entry.playerId === playerId && entry.dc && entry.dc.readyState === 'open') {
          try {
            entry.dc.send(
              JSON.stringify({
                t: 'prompt_skill',
                kind,
                choices,
              } as NetMessage)
            );
          } catch {}
          break;
        }
      }
    } else {
      for (const [_, conn] of this.connections) {
        if ((conn as any)._playerId === playerId) {
          conn.send({
            t: 'prompt_skill',
            kind,
            choices,
          } as NetMessage);
          break;
        }
      }
    }
  }

  private broadcastPeerMessage(msg: NetMessage): void {
    if (this.transport === 'offline-rtc') {
      const raw = JSON.stringify(msg);
      for (const [_, entry] of this.rtcPeers) {
        if (entry.dc && entry.dc.readyState === 'open') {
          try {
            entry.dc.send(raw);
          } catch {}
        }
      }
      return;
    }
    for (const [_, conn] of this.connections) {
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  private startSocketPingLoop(): void {
    this.stopPingLoop();
    this.pingInterval = window.setInterval(() => {
      if (this.socket && this.socket.connected) {
        this.socket.emit('ping_check', { timestamp: performance.now() });
      }
    }, 1000);
  }

  private startPeerPingLoop(): void {
    this.stopPingLoop();
    this.pingInterval = window.setInterval(() => {
      if (this.transport === 'offline-rtc') {
        if (this.hostRtc?.dc && this.hostRtc.dc.readyState === 'open') {
          this.sendToHost({ t: 'ping', timestamp: performance.now() });
        }
      } else if (this.hostConnection && this.hostConnection.open) {
        this.hostConnection.send({
          t: 'ping',
          timestamp: performance.now(),
        } as NetMessage);
      }
    }, 1000);
  }

  private stopPingLoop(): void {
    if (this.pingInterval !== null) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  public disconnect(): void {
    this.stopPingLoop();
    this.connected = false;
    this.isHost = false;
    this.roomCode = '';
    this.lobbyPlayers = [];
    this.clientInputs.clear();
    this.clientLastSeq.clear();
    this.lastSnapSeq = -1;
    this.lastSentInput = null;
    this.seqCounter = 0;
    this.transport = 'none';

    if (this.socket) {
      try {
        this.socket.disconnect();
      } catch {}
      this.socket = null;
    }

    for (const [_, conn] of this.connections) {
      try {
        conn.close();
      } catch {}
    }
    this.connections.clear();

    if (this.hostConnection) {
      try {
        this.hostConnection.close();
      } catch {}
      this.hostConnection = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }

    for (const [_, entry] of this.rtcPeers) {
      try {
        entry.dc?.close();
      } catch {}
      try {
        entry.pc.close();
      } catch {}
    }
    this.rtcPeers.clear();
    this.pendingRtcOfferId = null;

    if (this.hostRtc) {
      try {
        this.hostRtc.dc?.close();
      } catch {}
      try {
        this.hostRtc.pc.close();
      } catch {}
      this.hostRtc = null;
    }
  }
}
