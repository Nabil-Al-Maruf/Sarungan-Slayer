import express from 'express';
import http from 'node:http';
import { Server } from 'socket.io';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const app = express();
const server = http.createServer(app);
server.on('connection', (tcpSocket) => {
  tcpSocket.setNoDelay(true);
});

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  httpCompression: false,
  perMessageDeflate: false,
  pingInterval: 10000,
  pingTimeout: 5000,
  maxHttpBufferSize: 1e6, // 1 MB
});

const PORT = process.env.PORT || 3000;

app.get('/api/lan-info', (_req, res) => {
  const { wifiIps, bluetoothIps } = getCategorizedLocalIps();
  res.json({ wifiIps, bluetoothIps, port: PORT });
});

function getRoomsList(query = '') {
  const q = String(query || '').trim().toLowerCase();
  return Array.from(rooms.values())
    .map((room) => {
      const fighters = Array.from(room.players.values()).filter((p) => p.role !== 'monitor');
      return {
        code: room.code,
        hostName: room.hostName || 'Cak Host',
        deviceName: room.deviceName || '',
        connType: room.connType || 'wifi',
        hostRole: room.hostRole || 'coop',
        playerCount: fighters.length,
        maxPlayers: 5,
      };
    })
    .filter((r) => {
      if (!q) return true;
      return (
        r.deviceName.toLowerCase().includes(q) ||
        r.hostName.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.connType !== b.connType) return a.connType === 'bluetooth' ? -1 : 1;
      return b.playerCount - a.playerCount;
    });
}

function broadcastRoomsUpdated() {
  io.emit('rooms_updated', { rooms: getRoomsList() });
}

app.get('/api/rooms', (req, res) => {
  const q = String(req.query?.q || '');
  res.json({ rooms: getRoomsList(q) });
});

// Serve static frontend assets
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.path.startsWith('/socket.io/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.use((req, res) => {
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Arek Sarungan Slayer - Server</title>
        <style>
          body { font-family: sans-serif; background: #0c0f1d; color: #fff; text-align: center; padding: 50px; }
          h1 { color: #f59e0b; }
          code { background: #1e293b; padding: 4px 8px; border-radius: 4px; color: #38bdf8; }
        </style>
      </head>
      <body>
        <h1>🎮 Arek Sarungan Slayer Local Server</h1>
        <p>Folder <code>dist/</code> belum ditemukan. Silakan build frontend terlebih dahulu:</p>
        <p><code>npm run build</code></p>
      </body>
      </html>
    `);
  });
}

// Room Management
// rooms: Map<roomCode, { code, hostSocketId, hostRole, mode, players: Map<playerId, player> }>
const rooms = new Map();
// socketToRoom: Map<socketId, { roomCode, playerId }>
const socketToRoom = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let res = '';
  for (let i = 0; i < 4; i++) {
    res += chars[Math.floor(Math.random() * chars.length)];
  }
  return res;
}

const HERO_POOL = ['bima', 'mat_clurit', 'bambang', 'gus_dimas', 'pak_rt', 'mbak_sri'];

function getLobbyPlayersList(room) {
  return Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    deviceName: p.deviceName || '',
    paletteIndex: p.paletteIndex,
    heroId: p.heroId,
    role: p.role,
    isHost: p.isHost,
    pingMs: p.pingMs || 0,
  }));
}

io.on('connection', (socket) => {
  // 1. Create Room (Host)
  socket.on('create_room', (data) => {
    const {
      roomCode: preferredCode,
      role = 'coop',
      playerName = 'Cak Host',
      paletteIndex = 0,
      heroId = 'bima',
      connType = 'wifi',
      deviceName = '',
    } = data || {};

    let roomCode = (preferredCode || '').trim().toUpperCase().slice(0, 4);
    if (!roomCode || rooms.has(roomCode)) {
      roomCode = generateRoomCode();
      while (rooms.has(roomCode)) {
        roomCode = generateRoomCode();
      }
    }

    const cleanDevName = String(deviceName || '').trim().slice(0, 24);
    const hostPlayerId = role === 'monitor' ? 'monitor' : 'p1';
    const room = {
      code: roomCode,
      hostSocketId: socket.id,
      hostRole: role,
      hostName: role === 'monitor' ? 'LAYAR MONITOR' : playerName,
      deviceName: cleanDevName,
      connType: connType === 'bluetooth' ? 'bluetooth' : 'wifi',
      mode: 'survival',
      players: new Map(),
    };

    const hostPlayer = {
      id: hostPlayerId,
      name: role === 'monitor' ? 'LAYAR MONITOR' : playerName,
      deviceName: cleanDevName,
      paletteIndex,
      heroId,
      role,
      isHost: true,
      socketId: socket.id,
      pingMs: 0,
    };

    room.players.set(hostPlayerId, hostPlayer);
    rooms.set(roomCode, room);
    socketToRoom.set(socket.id, { roomCode, playerId: hostPlayerId });

    socket.join(roomCode);

    socket.emit('welcome', {
      playerId: hostPlayerId,
      isHost: true,
      hostRole: role,
      roomCode,
    });

    io.to(roomCode).emit('lobby_update', {
      roomCode,
      players: getLobbyPlayersList(room),
      mode: room.mode,
    });
    broadcastRoomsUpdated();
  });

  socket.on('list_rooms', () => {
    socket.emit('rooms_updated', { rooms: getRoomsList() });
  });

  // 2. Join Room (Client)
  socket.on('join_room', (data) => {
    const {
      roomCode: rawCode,
      role = 'coop',
      playerName = 'Arek Mabar',
      paletteIndex = 1,
      heroId = 'bima',
      deviceName = '',
    } = data || {};
    const cleanedQuery = String(rawCode || '').trim();
    const upperCode = cleanedQuery.toUpperCase().slice(0, 4);
    let room = rooms.get(upperCode);
    if (!room && cleanedQuery) {
      const qLower = cleanedQuery.toLowerCase();
      room = Array.from(rooms.values()).find(
        (r) =>
          (r.deviceName && r.deviceName.toLowerCase() === qLower) ||
          (r.deviceName && r.deviceName.toLowerCase().includes(qLower))
      );
    }
    const roomCode = room ? room.code : upperCode;

    if (!room) {
      socket.emit('status_error', {
        message: `Room [${roomCode}] tidak ditemukan! Pastikan kode benar & 1 Wi-Fi / Bluetooth.`,
      });
      return;
    }

    // Survival Co-op max 5 players; start at i = 1 so Host Monitor + p1..p5 fit!
    const maxPlayers = 5;
    const usedIds = new Set(Array.from(room.players.values()).map((p) => p.id));
    let nextId = '';
    for (let i = 1; i <= maxPlayers; i++) {
      const candidate = `p${i}`;
      if (!usedIds.has(candidate)) {
        nextId = candidate;
        break;
      }
    }

    if (!nextId) {
      socket.emit('status_error', {
        message: `Room sudah penuh! Maksimal ${maxPlayers} pemain.`,
      });
      return;
    }

    // Enforce unique Hero in Mabar room: auto-assign first available hero if requested one is taken
    const takenHeroes = new Set(
      Array.from(room.players.values())
        .filter((p) => p.id !== 'monitor' && p.heroId)
        .map((p) => p.heroId)
    );
    const assignedHero =
      heroId && !takenHeroes.has(heroId)
        ? heroId
        : HERO_POOL.find((h) => !takenHeroes.has(h)) || 'bima';

    const newPlayer = {
      id: nextId,
      name: playerName || `Arek ${nextId.toUpperCase()}`,
      deviceName: String(deviceName || '').trim().slice(0, 24),
      paletteIndex,
      heroId: assignedHero,
      role,
      isHost: false,
      socketId: socket.id,
      pingMs: 0,
    };

    room.players.set(nextId, newPlayer);
    socketToRoom.set(socket.id, { roomCode, playerId: nextId });
    socket.join(roomCode);

    socket.emit('welcome', {
      playerId: nextId,
      isHost: false,
      hostRole: room.hostRole,
      roomCode,
    });

    io.to(roomCode).emit('lobby_update', {
      roomCode,
      players: getLobbyPlayersList(room),
      mode: room.mode,
    });
    broadcastRoomsUpdated();
  });

  // 3. Hero Picking (Unique Hero Lock per Mabar Room)
  socket.on('pick_hero', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room) return;
    const player = room.players.get(mapping.playerId);
    if (!player) return;

    const requestedHero = data?.heroId;
    if (!requestedHero) return;
    const takenByOther = Array.from(room.players.values()).some(
      (p) => p.id !== player.id && p.id !== 'monitor' && p.heroId === requestedHero
    );
    if (takenByOther) {
      socket.emit('status_error', {
        message: 'Hero ini sudah dipilih pemain lain! Pilih hero yang belum terpakai.',
      });
      return;
    }

    player.heroId = requestedHero;
    io.to(room.code).emit('lobby_update', {
      roomCode: room.code,
      players: getLobbyPlayersList(room),
      mode: room.mode,
    });
  });

  // 4. Set Mode (Host only — Survival Co-op)
  socket.on('set_mode', () => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room || room.hostSocketId !== socket.id) return;

    room.mode = 'survival';
    io.to(room.code).emit('lobby_update', {
      roomCode: room.code,
      players: getLobbyPlayersList(room),
      mode: room.mode,
    });
  });

  // 4b. Client Role Switch (freely toggle Stick Gamepad <-> Layar Sendiri inside same room!)
  socket.on('set_role', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room || room.hostSocketId === socket.id) return;
    const player = room.players.get(mapping.playerId);
    if (!player) return;

    const nextRole = data?.role === 'stick' ? 'stick' : 'coop';
    player.role = nextRole;
    io.to(room.code).emit('lobby_update', {
      roomCode: room.code,
      players: getLobbyPlayersList(room),
      mode: room.mode,
    });
  });

  // 5. Start Game (Host only)
  socket.on('start_game', () => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room || room.hostSocketId !== socket.id) return;

    io.to(room.code).emit('start_game');
  });

  // 8. Input Streaming (Client -> Host)
  socket.on('input', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room) return;

    io.to(room.hostSocketId).emit('client_input', {
      playerId: mapping.playerId,
      seq: data.seq,
      input: data.input,
    });
  });

  // 9. Full Snapshot Streaming (Host -> non-stick clients)
  socket.on('snap', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room || room.hostSocketId !== socket.id) return;

    for (const p of room.players.values()) {
      if (p.socketId && p.socketId !== socket.id && p.role !== 'stick') {
        io.to(p.socketId).emit('snap', data.snap);
      }
    }
  });

  // 10. Stick Personal Snapshot (Host -> specific stick phone)
  socket.on('stick_snap', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room || room.hostSocketId !== socket.id) return;

    const targetPlayer = room.players.get(data.playerId);
    if (targetPlayer && targetPlayer.socketId) {
      io.to(targetPlayer.socketId).emit('stick_snap', data.snap);
    }
  });

  // 11. Skill Prompts (Host -> Client)
  socket.on('prompt_skill', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room || room.hostSocketId !== socket.id) return;

    const targetPlayer = room.players.get(data.playerId);
    if (targetPlayer && targetPlayer.socketId) {
      io.to(targetPlayer.socketId).emit('prompt_skill', {
        kind: data.kind,
        choices: data.choices,
      });
    }
  });

  // 12. Skill Selection (Client -> Host)
  socket.on('pick_skill', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room) return;

    io.to(room.hostSocketId).emit('client_pick_skill', {
      playerId: mapping.playerId,
      kind: data.kind,
      choice: data.choice,
    });
  });

  // 12b. Warung Shop Purchase (Client/Stick -> Host)
  socket.on('buy_item', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room) return;

    io.to(room.hostSocketId).emit('client_buy_item', {
      playerId: mapping.playerId,
      itemId: data.itemId,
    });
  });

  // 12c. Skip Intermission (Client/Stick -> Host)
  socket.on('skip_intermission', () => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room) return;

    io.to(room.hostSocketId).emit('client_skip_intermission', {
      playerId: mapping.playerId,
    });
  });

  // 12d. Shop Result Feedback (Host -> specific Client/Stick)
  socket.on('shop_result', (data) => {
    const mapping = socketToRoom.get(socket.id);
    if (!mapping) return;
    const room = rooms.get(mapping.roomCode);
    if (!room || room.hostSocketId !== socket.id) return;

    const targetPlayer = room.players.get(data.playerId);
    if (targetPlayer && targetPlayer.socketId) {
      io.to(targetPlayer.socketId).emit('shop_result', {
        ok: !!data.ok,
        message: data.message || '',
      });
    }
  });

  // 13. Ping / Pong latency check
  socket.on('ping_check', (data) => {
    socket.emit('pong_check', { timestamp: data?.timestamp || Date.now() });
  });

  // 14. Disconnect Handling
  socket.on('disconnect', () => {
    const mapping = socketToRoom.get(socket.id);
    socketToRoom.delete(socket.id);
    if (!mapping) return;

    const room = rooms.get(mapping.roomCode);
    if (!room) return;

    if (room.hostSocketId === socket.id) {
      // Host disconnected: close room
      io.to(room.code).emit('room_closed', {
        reason: 'Host telah meninggalkan permainan.',
      });
      rooms.delete(mapping.roomCode);
      broadcastRoomsUpdated();
    } else {
      // Client disconnected: remove and notify host
      room.players.delete(mapping.playerId);
      io.to(room.hostSocketId).emit('player_left', {
        playerId: mapping.playerId,
      });
      io.to(room.code).emit('lobby_update', {
        roomCode: room.code,
        players: getLobbyPlayersList(room),
        mode: room.mode,
      });
      broadcastRoomsUpdated();
    }
  });
});

// Helper: collect non-internal IPv4 addresses categorized into Wi-Fi/LAN & Bluetooth PAN
function getCategorizedLocalIps() {
  const nets = os.networkInterfaces();
  const wifiIps = [];
  const bluetoothIps = [];
  for (const name of Object.keys(nets)) {
    const isBtIface = /bluetooth|bnep|pan/i.test(name);
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        if (isBtIface || /^192\.168\.44\./.test(net.address) || /^169\.254\./.test(net.address)) {
          bluetoothIps.push(net.address);
        } else {
          wifiIps.push(net.address);
        }
      }
    }
  }
  return { wifiIps, bluetoothIps };
}

server.listen(PORT, '0.0.0.0', () => {
  const { wifiIps, bluetoothIps } = getCategorizedLocalIps();
  console.log('\n' + '='.repeat(64));
  console.log(' 🔥 AREK SARUNGAN SLAYER — LOCAL MULTIPLAYER SERVER (v3.0.3)');
  console.log(' ⚡ Node.js + Socket.IO (Wi-Fi LAN & Bluetooth PAN • Bebas Kuota!)');
  console.log('='.repeat(64));
  console.log(` 🖥️  Local:    http://localhost:${PORT}`);
  if (wifiIps.length > 0) {
    console.log(' 📱  Wi-Fi / LAN IP (Buka di HP / Laptop teman dalam 1 Wi-Fi):');
    for (const ip of wifiIps) {
      console.log(`     👉  http://${ip}:${PORT}`);
    }
  }
  if (bluetoothIps.length > 0) {
    console.log(' 🔵  Bluetooth PAN IP (Tethering Bluetooth tanpa Wi-Fi):');
    for (const ip of bluetoothIps) {
      console.log(`     👉  http://${ip}:${PORT}`);
    }
  }
  if (wifiIps.length === 0 && bluetoothIps.length === 0) {
    console.log(' ⚠️  Tidak terdeteksi adaptor Wi-Fi/LAN/Bluetooth aktif.');
  }
  console.log('='.repeat(64));
  console.log(' Tekan Ctrl+C untuk menghentikan server.\n');
});
