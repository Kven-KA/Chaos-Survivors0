// Комнаты мультиплеера (1–4 игрока) и валидация сетевых сообщений.
// Сервер хранит лобби, проверяет права (хост/гость), чистит комнаты и
// санитизирует ввод/снимки, чтобы недоверенный клиент не мог сломать игру.

export const VALID_MODES = ['classic', 'endless', 'chaos'];
export const VALID_CLASSES = ['archer', 'swordsman', 'mage', 'guardian', 'assassin', 'support'];
export const ROOM_LIMITS = {
  maxPlayers: 4,
  codeLength: 5,
  codeAlphabet: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  nameMax: 16,
  maxEnemies: 60,
  maxArrows: 80,
  maxOrbs: 96,
  maxSnapshotBytes: 24000,
  maxPendingRooms: 500,
};

export class RoomError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'RoomError';
    this.code = code;
  }
}

export function sanitizeText(value, maxLen, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const clean = value
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, maxLen);
  return clean || fallback;
}

export function normalizeRoomCode(value) {
  if (typeof value !== 'string') return '';
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_LIMITS.codeLength);
}

export function normalizeClassId(value) {
  return VALID_CLASSES.includes(value) ? value : 'archer';
}

export function normalizeMode(value) {
  return VALID_MODES.includes(value) ? value : 'classic';
}

function finiteOr(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function clampNum(value, min, max, fallback = 0) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function roundNum(value, digits = 2, min = -1e6, max = 1e6) {
  const n = clampNum(value, min, max, 0);
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

// Ввод гостя: только движение и прицел в допустимых пределах.
export function validateInput(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return {
    x: roundNum(raw.x, 3, -1, 1),
    y: roundNum(raw.y, 3, -1, 1),
    angle: roundNum(raw.angle, 3, -Math.PI * 4, Math.PI * 4),
    firing: !!raw.firing,
  };
}

function sanitizeStats(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const upgrades = Array.isArray(src.upgrades)
    ? src.upgrades.slice(0, 24).map((u) => ({
        label: sanitizeText(u?.label, 40, 'Улучшение'),
        count: Math.round(clampNum(u?.count, 1, 999, 1)),
      }))
    : [];
  return {
    classId: normalizeClassId(src.classId),
    className: sanitizeText(src.className, 32, ''),
    time: roundNum(src.time, 2, 0, 1e7),
    timeStr: sanitizeText(src.timeStr, 16, '0:00'),
    kills: Math.round(clampNum(src.kills, 0, 1e7, 0)),
    level: Math.round(clampNum(src.level, 1, 9999, 1)),
    wave: Math.round(clampNum(src.wave, 0, 100000, 1)),
    damageDealt: Math.round(clampNum(src.damageDealt, 0, 1e9, 0)),
    damageTaken: Math.round(clampNum(src.damageTaken, 0, 1e9, 0)),
    mode: normalizeMode(src.mode),
    upgrades,
  };
}

// Снимок мира от хоста. Проверяем размер и нормализуем все числовые поля.
export function sanitizeSnapshot(raw, hostId) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  let json;
  try {
    json = JSON.stringify(raw);
  } catch {
    return null;
  }
  if (typeof json !== 'string' || json.length > ROOM_LIMITS.maxSnapshotBytes) return null;

  const snap = {
    t: roundNum(raw.t, 2, 0, 1e7),
    wave: Math.round(clampNum(raw.wave, 0, 100000, 1)),
    kills: Math.round(clampNum(raw.kills, 0, 1e7, 0)),
    state: raw.state === 'victory' || raw.state === 'defeat' ? raw.state : 'playing',
    mode: normalizeMode(raw.mode),
    bossId: raw.bossId ? sanitizeText(raw.bossId, 24, '') : null,
  };

  const players = Array.isArray(raw.players) ? raw.players.slice(0, ROOM_LIMITS.maxPlayers) : [];
  snap.players = players
    .filter((row) => Array.isArray(row) && row.length >= 4)
    .map((row) => [
      sanitizeText(String(row[0] ?? ''), 64, '') || hostId || 'player',
      roundNum(row[1], 1),
      roundNum(row[2], 1),
      Math.round(clampNum(row[3], 0, 1e6, 0)),
      Math.round(clampNum(row[4], 1, 1e6, 100)),
      roundNum(row[5], 2, -100, 100),
      normalizeClassId(row[6]),
      Math.round(clampNum(row[7], 1, 9999, 1)),
      row[8] ? 1 : 0,
      roundNum(row[9], 2, 0, 1000),
      roundNum(row[10], 2, 0, 10),
      roundNum(row[11], 1, -1e5, 1e5),
      Math.max(0, Math.round(clampNum(row[12], 0, 1e9, 0))),
      Math.max(1, Math.round(clampNum(row[13], 1, 1e9, 55))),
      Math.max(0, Math.round(clampNum(row[14], 0, 1e6, 0))),
    ]);

  const enemies = Array.isArray(raw.enemies) ? raw.enemies.slice(0, ROOM_LIMITS.maxEnemies) : [];
  snap.enemies = enemies
    .filter((row) => Array.isArray(row) && row.length >= 5)
    .map((row) => [
      roundNum(row[0], 1),
      roundNum(row[1], 1),
      roundNum(row[2], 1, 4, 200),
      roundNum(row[3], 2, -100, 100),
      sanitizeText(String(row[4] ?? 'ground'), 16, 'ground'),
      row[5] ? 1 : 0,
      sanitizeText(String(row[6] ?? ''), 24, ''),
      Math.max(0, Math.round(clampNum(row[7], 0, 1e9, 0))),
      Math.max(1, Math.round(clampNum(row[8], 1, 1e9, 1))),
      roundNum(row[9], 1, 0, 400),
      roundNum(row[10], 1, 0, 1000),
      Math.round(clampNum(row[11], 0, 10, 1)),
    ]);

  const arrows = Array.isArray(raw.arrows) ? raw.arrows.slice(0, ROOM_LIMITS.maxArrows) : [];
  snap.arrows = arrows
    .filter((row) => Array.isArray(row) && row.length >= 4)
    .map((row) => [
      row[0] ? 1 : 0,
      roundNum(row[1], 1),
      roundNum(row[2], 1),
      roundNum(row[3], 2, -100, 100),
    ]);

  const orbs = Array.isArray(raw.orbs) ? raw.orbs.slice(0, ROOM_LIMITS.maxOrbs) : [];
  snap.orbs = orbs
    .filter((row) => Array.isArray(row) && row.length >= 4)
    .map((row) => [
      roundNum(row[0], 1),
      roundNum(row[1], 1),
      roundNum(row[2], 1, -5000, 5000),
      roundNum(row[3], 1, -5000, 5000),
      sanitizeText(String(row[4] ?? ''), 24, ''),
    ]);

  snap.event = raw.event ? sanitizeText(String(raw.event), 64, '') : null;
  snap.eventPhase = raw.eventPhase === 'warning' ? 'warning' : raw.event ? 'active' : null;
  snap.eventLeft = roundNum(raw.eventLeft, 1, 0, 120);
  snap.stats = sanitizeStats(raw.stats);

  return snap;
}

export function publicRoom(room) {
  if (!room) return null;
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    endless: !!room.endless,
    state: room.state,
    maxPlayers: ROOM_LIMITS.maxPlayers,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      classId: p.classId,
      ready: p.ready,
      isHost: p.id === room.hostId,
    })),
  };
}

export class RoomManager {
  constructor(opts = {}) {
    this.rooms = new Map();
    this.sessions = new Map(); // playerId -> code
    this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    this.now = typeof opts.now === 'function' ? opts.now : Date.now;
  }

  _generateCode() {
    const alphabet = ROOM_LIMITS.codeAlphabet;
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_LIMITS.codeLength; i++) {
        const idx = Math.floor(this.rng() * alphabet.length) % alphabet.length;
        code += alphabet[idx];
      }
      if (!this.rooms.has(code)) return code;
    }
    // Почти невозможно, но подстрахуемся: резервный код с временной меткой.
    return `R${this.now().toString(36).toUpperCase().slice(-ROOM_LIMITS.codeLength + 1)}`;
  }

  _cleanup() {
    if (this.rooms.size < ROOM_LIMITS.maxPendingRooms) return;
    for (const [code, room] of this.rooms) {
      if (room.players.length === 0) {
        this.rooms.delete(code);
        break;
      }
    }
  }

  _getSession(id) {
    if (!id) return null;
    const playerId = String(id);
    const code = this.sessions.get(playerId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) {
      this.sessions.delete(playerId);
      return null;
    }
    const player = room.players.find((p) => p.id === playerId);
    if (!player) {
      this.sessions.delete(playerId);
      return null;
    }
    return { room, player };
  }

  findByPlayer(id) {
    const found = this._getSession(id);
    return found ? found.room : null;
  }

  createRoom(playerId, payload = {}) {
    const id = sanitizeText(String(playerId ?? ''), 64, '');
    if (!id) throw new RoomError('bad_player', 'Некорректный идентификатор игрока');
    if (this._getSession(id)) this.leave(id);
    this._cleanup();

    const name = sanitizeText(payload.name, ROOM_LIMITS.nameMax, 'Выживший');
    const classId = normalizeClassId(payload.classId);
    const mode = normalizeMode(payload.mode);
    // Endless-флаг имеет смысл только вместе с Chaos Mode (AI Chaos Director).
    const endless = mode === 'chaos' && payload.endless === true;
    const code = this._generateCode();
    const player = { id, name, classId, ready: true, joinedAt: this.now() };
    const room = {
      code,
      hostId: id,
      mode,
      endless,
      state: 'lobby',
      players: [player],
      createdAt: this.now(),
    };
    this.rooms.set(code, room);
    this.sessions.set(id, code);
    return { room: publicRoom(room), sessionId: id };
  }

  joinRoom(playerId, payload = {}) {
    const id = sanitizeText(String(playerId ?? ''), 64, '');
    if (!id) throw new RoomError('bad_player', 'Некорректный идентификатор игрока');
    const existing = this._getSession(id);
    if (existing) {
      if (existing.room.code === normalizeRoomCode(payload.code)) {
        return { room: publicRoom(existing.room), sessionId: id };
      }
      this.leave(id);
    }

    const code = normalizeRoomCode(payload.code);
    const room = this.rooms.get(code);
    if (!room) throw new RoomError('room_not_found', 'Комната не найдена — проверьте код');
    if (room.state !== 'lobby') throw new RoomError('room_busy', 'Бой уже идёт, дождитесь окончания');
    if (room.players.length >= ROOM_LIMITS.maxPlayers) {
      throw new RoomError('room_full', 'Комната заполнена (максимум 4 игрока)');
    }

    const name = sanitizeText(payload.name, ROOM_LIMITS.nameMax, `Игрок ${room.players.length + 1}`);
    const player = {
      id,
      name,
      classId: normalizeClassId(payload.classId),
      ready: false,
      joinedAt: this.now(),
    };
    room.players.push(player);
    this.sessions.set(id, code);
    return { room: publicRoom(room), sessionId: id };
  }

  leave(playerId) {
    const found = this._getSession(playerId);
    if (!found) return { room: null, removed: false, hostChanged: false, roomClosed: true, code: null };
    const { room, player } = found;
    const id = player.id;
    room.players = room.players.filter((p) => p.id !== id);
    this.sessions.delete(id);

    // Ввод игрока больше не нужен.
    if (room.lastInputs) delete room.lastInputs[id];
    if (room.inputLog) delete room.inputLog[id];

    if (room.players.length === 0) {
      this.rooms.delete(room.code);
      return { room: null, removed: true, hostChanged: false, roomClosed: true, code: room.code };
    }

    const hostChanged = room.hostId === id;
    if (hostChanged) {
      const next = room.players.find((p) => p.id) || room.players[0];
      room.hostId = next.id;
      next.ready = true;
    }
    return {
      room: publicRoom(room),
      removed: true,
      hostChanged,
      roomClosed: false,
      code: room.code,
      wasHost: hostChanged,
    };
  }

  setClass(playerId, classId) {
    const found = this._getSession(playerId);
    if (!found) throw new RoomError('not_in_room', 'Вы не в комнате');
    const { room, player } = found;
    if (room.state !== 'lobby') throw new RoomError('room_busy', 'Нельзя менять класс во время боя');
    player.classId = normalizeClassId(classId);
    if (player.id !== room.hostId) player.ready = false;
    return publicRoom(room);
  }

  setReady(playerId, ready) {
    const found = this._getSession(playerId);
    if (!found) throw new RoomError('not_in_room', 'Вы не в комнате');
    const { room, player } = found;
    if (room.state !== 'lobby') throw new RoomError('room_busy', 'Бой уже идёт');
    player.ready = player.id === room.hostId ? true : !!ready;
    return publicRoom(room);
  }

  setMode(playerId, mode) {
    const found = this._getSession(playerId);
    if (!found) throw new RoomError('not_in_room', 'Вы не в комнате');
    const { room } = found;
    if (room.hostId !== playerId) throw new RoomError('not_host', 'Только хост может менять режим');
    if (room.state !== 'lobby') throw new RoomError('room_busy', 'Нельзя менять режим во время боя');
    room.mode = normalizeMode(mode);
    if (room.mode !== 'chaos') room.endless = false;
    for (const p of room.players) {
      if (p.id !== room.hostId) p.ready = false;
    }
    return publicRoom(room);
  }

  // Хост включает/выключает Endless поверх Chaos Mode (только в лобби).
  setEndless(playerId, endless) {
    const found = this._getSession(playerId);
    if (!found) throw new RoomError('not_in_room', 'Вы не в комнате');
    const { room } = found;
    if (room.hostId !== playerId) throw new RoomError('not_host', 'Только хост может менять режим');
    if (room.state !== 'lobby') throw new RoomError('room_busy', 'Нельзя менять режим во время боя');
    if (endless && room.mode !== 'chaos') {
      throw new RoomError('chaos_required', 'Endless для Director доступен только в Chaos Mode');
    }
    room.endless = !!endless;
    for (const p of room.players) {
      if (p.id !== room.hostId) p.ready = false;
    }
    return publicRoom(room);
  }

  startGame(playerId) {
    const found = this._getSession(playerId);
    if (!found) throw new RoomError('not_in_room', 'Вы не в комнате');
    const { room } = found;
    if (room.hostId !== playerId) throw new RoomError('not_host', 'Только хост может начать бой');
    if (room.state !== 'lobby') throw new RoomError('already_started', 'Бой уже начался');
    for (const p of room.players) {
      if (p.id !== room.hostId && !p.ready) {
        throw new RoomError('not_ready', `Игрок ${p.name} ещё не готов`);
      }
    }
    room.state = 'playing';
    return publicRoom(room);
  }

  finishGame(playerId, result, stats) {
    const found = this._getSession(playerId);
    if (!found) return null;
    const { room } = found;
    if (room.hostId !== playerId) return null;
    room.state = 'lobby';
    for (const p of room.players) p.ready = p.id === room.hostId;
    const outcome = {
      result: result === 'victory' ? 'victory' : 'defeat',
      stats: sanitizeStats(stats),
    };
    return { room: publicRoom(room), outcome };
  }

  // Принудительно вернуть комнату в лобби (например, хост отключился в бою).
  resetToLobby(room, reason = '') {
    if (!room) return null;
    room.state = 'lobby';
    for (const p of room.players) p.ready = p.id === room.hostId;
    room.lastReason = reason;
    return publicRoom(room);
  }

  roomCount() {
    return this.rooms.size;
  }

  playerCountInRoom(code) {
    const room = this.rooms.get(normalizeRoomCode(code));
    return room ? room.players.length : 0;
  }
}

export const _internal = { finiteOr, sanitizeStats };
