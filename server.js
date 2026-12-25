// Сервер Chaos Survivors 2.0: Express (статика + REST), Socket.IO (комнаты 1–4
// игроков) и Chaos Prompt AI (/api/chaos/event). Никаких секретов клиенту:
// API-ключи читаются только из переменных окружения сервера.

import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Server as SocketServer } from 'socket.io';
import {
  RoomManager,
  RoomError,
  validateInput,
  sanitizeSnapshot,
  sanitizeText,
  publicRoom,
  ROOM_LIMITS,
} from './server/rooms.js';
import { ChaosAiService, sanitizeChaosContext } from './server/chaosAi.js';
import { DirectorAiService } from './server/directorAi.js';
import { DirectorManager } from './server/director.js';
import { isDirectorMode } from './public/js/game/director.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const GAME_VERSION = '2.0.0';

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim().slice(0, 64);
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export function createRateLimiter({ windowMs = 60000, max = 30 } = {}) {
  const hits = new Map();
  return function allow(key) {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.start >= windowMs) {
      hits.set(key, { start: now, count: 1 });
      if (hits.size > 5000) {
        for (const [k, v] of hits) {
          if (now - v.start >= windowMs) hits.delete(k);
        }
      }
      return true;
    }
    if (entry.count >= max) return false;
    entry.count += 1;
    return true;
  };
}

function socketRateGuard(socket, bucket, limit, windowMs = 1000) {
  const now = Date.now();
  if (!socket.data.rate) socket.data.rate = {};
  let b = socket.data.rate[bucket];
  if (!b || now - b.start >= windowMs) {
    b = { start: now, count: 0 };
    socket.data.rate[bucket] = b;
  }
  b.count += 1;
  return b.count <= limit;
}

export function createAppServer(opts = {}) {
  const env = opts.env || process.env;
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  const rooms = opts.rooms || new RoomManager();
  const chaosAi =
    opts.chaosAi ||
    new ChaosAiService({
      env,
      fetchImpl: opts.fetchImpl || globalThis.fetch,
      rng: opts.rng,
    });
  const directorAi =
    opts.directorAi ||
    new DirectorAiService({
      env,
      fetchImpl: opts.fetchImpl || globalThis.fetch,
    });
  const allowChaos = createRateLimiter({
    windowMs: Number(env.CHAOS_RATE_WINDOW_MS) || 60000,
    max: Number(env.CHAOS_RATE_MAX) || 30,
  });

  // ---------------------------------------------------------------- REST
  app.get('/api/health', (_req, res) => {
    const ai = chaosAi.info();
    res.json({
      ok: true,
      game: 'Chaos Survivors',
      version: GAME_VERSION,
      rooms: rooms.roomCount(),
      players: httpServer ? io.engine.clientsCount : 0,
      chaosAi: { provider: ai.provider, configured: ai.aiConfigured, fallback: 'local' },
      directorAi: directorAi.info(),
    });
  });

  app.get('/api/chaos/status', (_req, res) => {
    res.json({ ok: true, ...chaosAi.info() });
  });

  // Безопасный статус AI Chaos Director: только имя провайдера и флаги,
  // без ключей, промптов и внутренних деталей.
  app.get('/api/director/status', (_req, res) => {
    const info = directorAi.info();
    res.json({
      ok: true,
      provider: info.provider,
      enabled: info.enabled,
      configured: info.configured,
      fallback: info.fallback,
      activeRuns: director.runCount(),
      promptMaxLength: 500,
      waitMs: director.defaultWaitMs,
    });
  });

  // Chaos Prompt AI: сервер сам валидирует контекст и ответ модели,
  // при ошибке/лимите возвращает локальное событие (fallback).
  app.post('/api/chaos/event', async (req, res) => {
    if (!allowChaos(clientIp(req))) {
      res.status(429).json({ ok: false, error: 'rate_limited' });
      return;
    }
    const context = sanitizeChaosContext(req.body || {});
    try {
      const event = await chaosAi.generateEvent(context);
      res.json({ ok: true, event, provider: chaosAi.lastSource });
    } catch {
      res.status(500).json({ ok: false, error: 'chaos_ai_failed' });
    }
  });

  // Статика клиента. Весь визуал генерируется на Canvas/CSS, без CDN.
  app.use(
    express.static(path.join(__dirname, 'public'), {
      etag: true,
      maxAge: 0,
    })
  );

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ ok: false, error: 'Not found' });
    } else {
      res.status(404).json({ ok: false, error: 'Not found' });
    }
  });

  // Ошибки парсинга JSON и прочие ошибки Express.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const status = err?.type === 'entity.parse.failed' || err?.status === 400 ? 400 : 500;
    res.status(status).json({ ok: false, error: status === 400 ? 'Bad request' : 'Server error' });
  });

  const httpServer = http.createServer(app);
  const io = new SocketServer(httpServer, {
    maxHttpBufferSize: 64 * 1024,
    pingInterval: 20000,
    pingTimeout: 15000,
    serveClient: true,
  });

  // ---------------------------------------------------------------- AI Chaos Director
  // Работает только для комнат/забегов Chaos Mode + Endless. Колбэки рассылают
  // обновления и канонический результат всем участникам (или solo-сокету).
  const director =
    opts.director ||
    new DirectorManager({
      ai: opts.directorAi || directorAi,
      env,
      waitMs: opts.directorWaitMs,
      onUpdate: (run, state) => {
        const payload = { runId: run.id, run: state };
        if (run.code) io.to(run.code).emit('director:update', payload);
        else for (const id of run.order) io.to(id).emit('director:update', payload);
      },
      onResult: (run, result) => {
        const payload = { runId: run.id, result };
        if (run.code) io.to(run.code).emit('director:result', payload);
        else for (const id of run.order) io.to(id).emit('director:result', payload);
      },
    });

  // ---------------------------------------------------------------- Socket.IO
  function emitRoom(room, extra = {}) {
    if (!room) return;
    io.to(room.code).emit('room:update', { room: publicRoom(room), ...extra });
  }

  function leaveCurrent(socket, reason = 'left') {
    const before = rooms.findByPlayer(socket.id);
    if (!before) return { room: null, code: null };
    const code = before.code;
    const wasHost = before.hostId === socket.id;
    const wasPlaying = before.state === 'playing';
    const result = rooms.leave(socket.id);
    socket.leave(code);
    if (result.roomClosed) {
      director.cancelRoom(code);
      return { room: null, code };
    }
    if (wasHost && wasPlaying) {
      director.cancelRoom(code);
      const room = rooms.resetToLobby(before, 'host-left');
      io.to(code).emit('game:abort', {
        reason: 'host-left',
        message: 'Хост покинул бой. Комната возвращена в лобби.',
        room,
      });
      return { room, code };
    }
    const payload = { room: result.room, reason: wasHost ? 'host-changed' : reason };
    io.to(code).emit('room:update', payload);
    // Поданная идея Director сохраняется; выход из лобби/боя без подачи
    // означает, что этот игрок больше не ждёт своей очереди.
    director.markPlayerLeft(socket.id, code);
    if (wasPlaying && !wasHost) {
      io.to(code).emit('room:player-left', { playerId: socket.id, room: result.room });
    }
    return { room: result.room, code };
  }

  function safeReply(ack) {
    return (payload) => {
      if (typeof ack === 'function') {
        try {
          ack(payload);
        } catch {
          /* ack клиента может быть недоступен */
        }
      }
    };
  }

  function fail(reply, err) {
    if (err instanceof RoomError || err?.name === 'RoomError' || err?.name === 'DirectorError') {
      reply({ ok: false, error: err.code, message: err.message });
    } else reply({ ok: false, error: 'server_error', message: 'Внутренняя ошибка сервера' });
  }

  function requireRoom(socket) {
    const room = rooms.findByPlayer(socket.id);
    if (!room) throw new RoomError('not_in_room', 'Вы не в комнате');
    return room;
  }

  io.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        if (!socketRateGuard(socket, 'lobby', 12, 10000)) {
          throw new RoomError('rate_limited', 'Слишком много запросов');
        }
        const data = payload && typeof payload === 'object' ? payload : {};
        leaveCurrent(socket, 'switch-room');
        const res = rooms.createRoom(socket.id, {
          name: data.name,
          classId: data.classId,
          mode: data.mode,
          endless: data.endless,
        });
        socket.join(res.room.code);
        reply({ ok: true, ...res });
        emitRoom(rooms.findByPlayer(socket.id));
      } catch (err) {
        fail(reply, err);
      }
    });

    socket.on('room:join', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        if (!socketRateGuard(socket, 'lobby', 12, 10000)) {
          throw new RoomError('rate_limited', 'Слишком много запросов');
        }
        const data = payload && typeof payload === 'object' ? payload : {};
        leaveCurrent(socket, 'switch-room');
        const res = rooms.joinRoom(socket.id, {
          code: data.code,
          name: data.name,
          classId: data.classId,
        });
        socket.join(res.room.code);
        reply({ ok: true, ...res });
        emitRoom(rooms.findByPlayer(socket.id));
      } catch (err) {
        fail(reply, err);
      }
    });

    socket.on('room:leave', (_payload, ack) => {
      const reply = safeReply(ack);
      leaveCurrent(socket, 'left');
      reply({ ok: true });
    });

    socket.on('room:class', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        const room = requireRoom(socket);
        const updated = rooms.setClass(socket.id, payload?.classId);
        reply({ ok: true, room: updated });
        emitRoom(room);
      } catch (err) {
        fail(reply, err);
      }
    });

    socket.on('room:ready', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        const room = requireRoom(socket);
        const updated = rooms.setReady(socket.id, payload?.ready);
        reply({ ok: true, room: updated });
        emitRoom(room);
      } catch (err) {
        fail(reply, err);
      }
    });

    socket.on('room:mode', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        const room = requireRoom(socket);
        const updated = rooms.setMode(socket.id, payload?.mode);
        reply({ ok: true, room: updated });
        emitRoom(room);
      } catch (err) {
        fail(reply, err);
      }
    });

    socket.on('room:endless', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        const room = requireRoom(socket);
        const updated = rooms.setEndless(socket.id, payload?.endless);
        reply({ ok: true, room: updated });
        emitRoom(room);
      } catch (err) {
        fail(reply, err);
      }
    });

    // Solo-забег Chaos Mode + Endless: сервер сам создаёт run ID и участника
    // из socket.id (клиентские идентификаторы не принимаются).
    socket.on('director:start', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        if (!socketRateGuard(socket, 'director', 10, 10000)) {
          throw new RoomError('rate_limited', 'Слишком много запросов');
        }
        if (rooms.findByPlayer(socket.id)) {
          throw new RoomError('in_room', 'В комнате Director запускается через старт боя');
        }
        const data = payload && typeof payload === 'object' ? payload : {};
        if (!isDirectorMode(data.mode, data.endless)) {
          throw new RoomError('director_mode_required', 'AI Chaos Director доступен только в Chaos Mode + Endless');
        }
        director.cancelActiveForPlayer(socket.id);
        const run = director.startRun({
          mode: data.mode,
          endless: data.endless,
          code: null,
          participants: [
            { id: socket.id, name: sanitizeText(data.name, 24, 'Выживший') },
          ],
        });
        reply({ ok: true, run });
      } catch (err) {
        fail(reply, err);
      }
    });

    // Подача идеи: runId обязателен, playerId берётся только из socket.id.
    // Поле playerId/name и прочие поля payload игнорируются.
    socket.on('director:submit', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        if (!socketRateGuard(socket, 'directorSubmit', 10, 10000)) {
          throw new RoomError('rate_limited', 'Слишком много запросов');
        }
        const data = payload && typeof payload === 'object' ? payload : {};
        const outcome = director.submit({
          runId: data.runId,
          playerId: socket.id,
          prompt: data.prompt,
        });
        if (outcome.processing && typeof outcome.processing.catch === 'function') {
          outcome.processing.catch(() => {});
        }
        reply({ ok: true, run: outcome.run });
      } catch (err) {
        fail(reply, err);
      }
    });

    socket.on('director:state', (payload, ack) => {
      const reply = safeReply(ack);
      try {
        if (!socketRateGuard(socket, 'directorState', 30, 10000)) {
          throw new RoomError('rate_limited', 'Слишком много запросов');
        }
        const data = payload && typeof payload === 'object' ? payload : {};
        const state = director.getState({ runId: data.runId, playerId: socket.id });
        reply({ ok: true, run: state.run, result: state.result });
      } catch (err) {
        fail(reply, err);
      }
    });

    socket.on('room:start', (_payload, ack) => {
      const reply = safeReply(ack);
      try {
        const room = requireRoom(socket);
        const updated = rooms.startGame(socket.id);
        let directorRun = null;
        if (isDirectorMode(updated.mode, updated.endless)) {
          directorRun = director.startRun({
            mode: updated.mode,
            endless: updated.endless,
            code: room.code,
            participants: updated.players.map((p) => ({ id: p.id, name: p.name })),
          });
        }
        reply({ ok: true, room: updated, director: directorRun });
        io.to(room.code).emit('game:start', {
          room: updated,
          startedBy: socket.id,
          director: directorRun,
        });
      } catch (err) {
        fail(reply, err);
      }
    });

    socket.on('game:input', (payload, ack) => {
      const reply = safeReply(ack);
      if (!socketRateGuard(socket, 'input', 120, 1000)) {
        reply({ ok: false, error: 'rate_limited' });
        return;
      }
      const room = rooms.findByPlayer(socket.id);
      if (!room || room.state !== 'playing') {
        reply({ ok: false, error: 'not_playing' });
        return;
      }
      if (room.hostId === socket.id) {
        reply({ ok: false, error: 'host_does_not_send_input' });
        return;
      }
      const input = validateInput(payload);
      if (!input) {
        reply({ ok: false, error: 'bad_input' });
        return;
      }
      io.to(room.hostId).emit('game:input', { playerId: socket.id, input });
      reply({ ok: true });
    });

    socket.on('game:snapshot', (payload, ack) => {
      const reply = safeReply(ack);
      if (!socketRateGuard(socket, 'snapshot', 40, 1000)) {
        reply({ ok: false, error: 'rate_limited' });
        return;
      }
      const room = rooms.findByPlayer(socket.id);
      if (!room || room.state !== 'playing') {
        reply({ ok: false, error: 'not_playing' });
        return;
      }
      if (room.hostId !== socket.id) {
        reply({ ok: false, error: 'not_host' });
        return;
      }
      const snap = sanitizeSnapshot(payload, socket.id);
      if (!snap) {
        reply({ ok: false, error: 'bad_snapshot' });
        return;
      }
      socket.to(room.code).emit('game:snapshot', snap);
      reply({ ok: true });
    });

    socket.on('game:result', (payload, ack) => {
      const reply = safeReply(ack);
      const room = rooms.findByPlayer(socket.id);
      if (!room || room.state !== 'playing') {
        reply({ ok: false, error: 'not_playing' });
        return;
      }
      if (room.hostId !== socket.id) {
        reply({ ok: false, error: 'not_host' });
        return;
      }
      const result = payload?.result === 'victory' ? 'victory' : 'defeat';
      const finished = rooms.finishGame(socket.id, result, payload?.stats);
      if (!finished) {
        reply({ ok: false, error: 'server_error' });
        return;
      }
      reply({ ok: true });
      io.to(room.code).emit('game:result', {
        result: finished.outcome.result,
        stats: finished.outcome.stats,
        room: finished.room,
      });
    });

    socket.on('disconnect', () => {
      leaveCurrent(socket, 'disconnect');
      // Solo-забеги не привязаны к комнате: отмечаем выход по socket.id.
      director.markPlayerLeft(socket.id);
    });
  });

  function start(port = Number(env.PORT) || 3000, host = '0.0.0.0') {
    return new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        httpServer.off('error', reject);
        resolve(httpServer.address());
      });
    });
  }

  function close() {
    return new Promise((resolve) => {
      try {
        director.shutdown();
      } catch {
        /* ignore */
      }
      try {
        io.close();
      } catch {
        /* ignore */
      }
      if (!httpServer.listening) {
        resolve();
        return;
      }
      httpServer.close(() => resolve());
      // Принудительно закрываем keep-alive соединения через таймаут.
      setTimeout(() => resolve(), 1500).unref?.();
    });
  }

  return {
    app,
    httpServer,
    io,
    rooms,
    chaosAi,
    directorAi,
    director,
    start,
    close,
    limits: ROOM_LIMITS,
  };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const instance = createAppServer();
  const port = Number(process.env.PORT) || 3000;
  instance
    .start(port, '0.0.0.0')
    .then(() => {
      console.log(`Server running on port ${port}`);
    })
    .catch((err) => {
      console.error('Failed to start server:', err.message);
      process.exitCode = 1;
    });

  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    console.log(`Received ${signal}, shutting down...`);
    const force = setTimeout(() => process.exit(0), 4000);
    force.unref?.();
    try {
      await instance.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

export default createAppServer;
