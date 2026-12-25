// Клиент Socket.IO для кооператива 1–4 игроков.
// Тонкая обёртка: подключение, комнаты, валидация ответов сервера, события.
// Предоставляет методы sendInput/sendSnapshot/sendResult, которые использует Game.

export class NetworkError extends Error {
  constructor(code, message) {
    super(message || code || 'Ошибка сети');
    this.name = 'NetworkError';
    this.code = code || 'network_error';
  }
}

export class NetworkClient {
  constructor(ioFactory = null) {
    this.ioFactory = ioFactory || (typeof window !== 'undefined' ? window.io : null);
    this.socket = null;
    this.id = null;
    this.room = null;
    this.connected = false;
    this.connecting = null;
    this._listeners = new Map();
  }

  on(event, handler) {
    if (typeof handler !== 'function') return () => {};
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (set) set.delete(handler);
  }

  _emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        handler(payload);
      } catch (err) {
        console.warn(`NetworkClient handler error [${event}]`, err);
      }
    }
  }

  get isHost() {
    return !!this.room && !!this.id && this.room.hostId === this.id;
  }

  get inRoom() {
    return !!this.room;
  }

  get available() {
    return typeof this.ioFactory === 'function';
  }

  connect() {
    if (this.connected && this.socket) return Promise.resolve(this.socket);
    if (this.connecting) return this.connecting;
    if (!this.available) {
      return Promise.reject(new NetworkError('unavailable', 'Сетевой клиент недоступен (Socket.IO не загружен)'));
    }

    this.connecting = new Promise((resolve, reject) => {
      let settled = false;
      let socket;
      try {
        socket = this.ioFactory({
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: 5,
          timeout: 6000,
        });
      } catch (err) {
        reject(new NetworkError('connect_failed', err?.message || 'Не удалось подключиться'));
        return;
      }
      this.socket = socket;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new NetworkError('connect_timeout', 'Сервер не отвечает. Попробуйте ещё раз.'));
      }, 6500);

      socket.on('connect', () => {
        const prevId = this.id;
        this.id = socket.id;
        this.connected = true;
        if (prevId && prevId !== socket.id) {
          // После переподключения сервер считает нас новым игроком.
          this.room = null;
          this._emit('room', { room: null, reason: 'reconnect' });
        }
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(socket);
        }
        this._emit('connection', { connected: true, id: this.id });
      });

      socket.on('connect_error', (err) => {
        const wrapped = new NetworkError('connect_failed', err?.message || 'Нет связи с сервером');
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(wrapped);
        }
        this._emit('connection', { connected: false, error: wrapped.message });
      });

      socket.on('disconnect', (reason) => {
        const wasConnected = this.connected;
        this.connected = false;
        this.connecting = null;
        if (this.room) {
          this.room = null;
          this._emit('room', { room: null, reason: 'disconnected' });
        }
        if (wasConnected) this._emit('connection', { connected: false, reason });
      });

      socket.on('room:update', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        this.room = payload.room || null;
        this._emit('room', { room: this.room, reason: payload.reason || 'update' });
      });

      socket.on('game:start', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        this.room = payload.room || this.room;
        this._emit('room', { room: this.room, reason: 'start' });
        this._emit('gameStart', payload);
      });

      socket.on('game:abort', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        this.room = payload.room || null;
        this._emit('room', { room: this.room, reason: 'abort' });
        this._emit('gameAbort', payload);
      });

      socket.on('game:input', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        this._emit('input', payload);
      });

      socket.on('game:snapshot', (snap) => {
        if (!snap || typeof snap !== 'object') return;
        this._emit('snapshot', snap);
      });

      socket.on('game:result', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        this._emit('result', payload);
      });

      socket.on('room:player-left', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        this._emit('playerLeft', payload);
      });

      socket.on('director:update', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        this._emit('directorUpdate', payload);
      });

      socket.on('director:result', (payload) => {
        if (!payload || typeof payload !== 'object') return;
        this._emit('directorResult', payload);
      });
    }).finally(() => {
      this.connecting = null;
    });

    return this.connecting;
  }

  _ack(event, payload, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      if (!this.socket) {
        reject(new NetworkError('not_connected', 'Нет подключения к серверу'));
        return;
      }
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        reject(new NetworkError('timeout', 'Сервер не ответил. Попробуйте ещё раз.'));
      }, timeoutMs);
      try {
        this.socket.emit(event, payload, (response) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (!response || response.ok !== true) {
            reject(
              new NetworkError(
                response?.error || 'rejected',
                response?.message || 'Сервер отклонил запрос'
              )
            );
            return;
          }
          resolve(response);
        });
      } catch (err) {
        done = true;
        clearTimeout(timer);
        reject(new NetworkError('emit_failed', err?.message || 'Не удалось отправить запрос'));
      }
    });
  }

  async createRoom({ name, classId, mode, endless } = {}) {
    await this.connect();
    const res = await this._ack('room:create', { name, classId, mode, endless: !!endless });
    this.room = res.room;
    this._emit('room', { room: this.room, reason: 'create' });
    return res.room;
  }

  async joinRoom({ code, name, classId } = {}) {
    await this.connect();
    const res = await this._ack('room:join', { code, name, classId });
    this.room = res.room;
    this._emit('room', { room: this.room, reason: 'join' });
    return res.room;
  }

  async leaveRoom() {
    if (!this.socket || !this.connected) {
      this.room = null;
      this._emit('room', { room: null, reason: 'leave' });
      return;
    }
    try {
      await this._ack('room:leave', {});
    } catch {
      /* даже если сервер недоступен, выходим локально */
    }
    this.room = null;
    this._emit('room', { room: null, reason: 'leave' });
  }

  async setClass(classId) {
    const res = await this._ack('room:class', { classId });
    this.room = res.room;
    this._emit('room', { room: this.room, reason: 'class' });
    return this.room;
  }

  async setReady(ready) {
    const res = await this._ack('room:ready', { ready: !!ready });
    this.room = res.room;
    this._emit('room', { room: this.room, reason: 'ready' });
    return this.room;
  }

  async setMode(mode) {
    const res = await this._ack('room:mode', { mode });
    this.room = res.room;
    this._emit('room', { room: this.room, reason: 'mode' });
    return this.room;
  }

  async setEndless(endless) {
    const res = await this._ack('room:endless', { endless: !!endless });
    this.room = res.room;
    this._emit('room', { room: this.room, reason: 'endless' });
    return this.room;
  }

  async startGame() {
    const res = await this._ack('room:start', {});
    if (res.room) this.room = res.room;
    return res;
  }

  // AI Chaos Director (только Chaos Mode + Endless).
  async startDirector({ mode = 'chaos', endless = true, name = 'Выживший' } = {}) {
    await this.connect();
    const res = await this._ack('director:start', { mode, endless: !!endless, name });
    return res.run;
  }

  async submitDirectorIdea(runId, prompt) {
    const res = await this._ack('director:submit', { runId, prompt });
    return res.run;
  }

  async getDirectorState(runId) {
    const res = await this._ack('director:state', { runId });
    return res;
  }

  // Используется Game как сессия/транспорт.
  sendInput(input) {
    if (!this.socket || !this.connected) return;
    this.socket.emit('game:input', input);
  }

  sendSnapshot(snapshot) {
    if (!this.socket || !this.connected) return;
    this.socket.volatile.emit('game:snapshot', snapshot);
  }

  sendResult(result, stats) {
    if (!this.socket || !this.connected) return Promise.resolve();
    return this._ack('game:result', { result, stats }, 4000).catch(() => {});
  }

  disconnect() {
    if (this.socket) {
      try {
        this.socket.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.socket = null;
    this.connected = false;
    this.connecting = null;
    this.room = null;
    this.id = null;
  }
}
