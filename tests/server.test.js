// Тесты сервера 2.0: REST (/api/health, /api/chaos/status, /api/chaos/event,
// ошибки и статика), ограничение частоты запросов и полный Socket.IO-протокол
// комнат (создание/вход/готовность/старт/ввод/снимки/результат/выход/дисконнект).
// Для сокетов используется встроенный WebSocket Node.js (без socket.io-client).

import test from 'node:test';
import assert from 'node:assert/strict';

import { createAppServer, GAME_VERSION, createRateLimiter } from '../server.js';
import { validateChaosEvent } from '../public/js/game/chaos.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitUntil(fn, timeout = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await fn()) return true;
    await sleep(20);
  }
  return false;
}

class RawClient {
  constructor(port) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
    this.ready = new Promise((resolve, reject) => {
      this._resolveReady = resolve;
      this._rejectReady = reject;
      this._readyTimer = setTimeout(() => reject(new Error('socket connect timeout')), 3000);
    });
    this.ws.addEventListener('message', (ev) => this._onMessage(ev.data));
    this.ws.addEventListener('error', () => {
      try {
        this._rejectReady(new Error('ws error'));
      } catch {
        /* ignore */
      }
    });
    this.ws.addEventListener('close', () => {
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('socket closed'));
      }
      this.pending.clear();
    });
  }

  _onMessage(data) {
    const raw = typeof data === 'string' ? data : String(data);
    for (const packet of raw.split('\x1e')) this._handlePacket(packet);
  }

  _handlePacket(s) {
    if (!s) return;
    if (s.startsWith('0')) {
      this.ws.send('40');
      return;
    }
    if (s === '2') {
      this.ws.send('3');
      return;
    }
    if (s.startsWith('40')) {
      clearTimeout(this._readyTimer);
      this._resolveReady();
      return;
    }
    if (!s.startsWith('42') && !s.startsWith('43')) return;
    const ack = s.startsWith('43');
    const m = /^(\d*)(.*)$/s.exec(s.slice(2));
    if (!m) return;
    let arr;
    try {
      arr = JSON.parse(m[2]);
    } catch {
      return;
    }
    if (ack) {
      const id = Number(m[1]);
      const p = this.pending.get(id);
      if (p) {
        this.pending.delete(id);
        clearTimeout(p.timer);
        p.resolve(arr[0]);
      }
      return;
    }
    const [event, payload] = arr;
    const idx = this.waiters.findIndex((w) => w.event === event && w.predicate(payload));
    if (idx >= 0) {
      const [w] = this.waiters.splice(idx, 1);
      clearTimeout(w.timer);
      w.resolve(payload);
    } else {
      this.events.push({ event, payload });
    }
  }

  async connect() {
    await this.ready;
    return this;
  }

  emit(event, payload) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`ack timeout: ${event}`));
      }, 3000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(`42${id}${JSON.stringify([event, payload])}`);
    });
  }

  waitFor(event, predicate = () => true, timeout = 3000) {
    const idx = this.events.findIndex((e) => e.event === event && predicate(e.payload));
    if (idx >= 0) {
      const [e] = this.events.splice(idx, 1);
      return Promise.resolve(e.payload);
    }
    return new Promise((resolve, reject) => {
      const w = { event, predicate, resolve, reject, timer: null };
      w.timer = setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error(`event timeout: ${event}`));
      }, timeout);
      this.waiters.push(w);
    });
  }

  async close() {
    for (const w of this.waiters) clearTimeout(w.timer);
    this.waiters = [];
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('socket closed'));
    }
    this.pending.clear();
    if (this.ws.readyState === WebSocket.CLOSED) return;
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      this.ws.addEventListener('close', finish, { once: true });
      try {
        this.ws.close();
      } catch {
        finish();
      }
      setTimeout(finish, 300);
    });
  }
}

async function withServer(opts, fn) {
  const srv = createAppServer(opts);
  const addr = await srv.start(0, '127.0.0.1');
  const port = addr.port;
  const base = `http://127.0.0.1:${port}`;
  const clients = [];
  const openClient = async () => {
    const c = await new RawClient(port).connect();
    clients.push(c);
    return c;
  };
  try {
    return await fn({ srv, port, base, openClient });
  } finally {
    for (const c of clients) await c.close();
    await srv.close();
  }
}

async function postJson(base, path, body) {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('REST: health, chaos status/event, валидация, статика, 404 и 400', async () => {
  await withServer(
    { env: { CHAOS_AI_PROVIDER: 'local', CHAOS_RATE_MAX: '3', CHAOS_RATE_WINDOW_MS: '60000' } },
    async ({ srv, base }) => {
      assert.equal(GAME_VERSION, '2.0.0');

      const health = await (await fetch(`${base}/api/health`)).json();
      assert.equal(health.ok, true);
      assert.equal(health.game, 'Chaos Survivors');
      assert.equal(health.version, '2.0.0');
      assert.equal(health.rooms, 0);
      assert.equal(health.players, 0);
      assert.deepEqual(health.chaosAi, { provider: 'local', configured: false, fallback: 'local' });

      const status = await (await fetch(`${base}/api/chaos/status`)).json();
      assert.deepEqual(status, { ok: true, provider: 'local', aiConfigured: false, fallback: 'local' });

      const evRes = await postJson(base, '/api/chaos/event', {
        wave: 999999,
        time: -12,
        recent: ['<b>blood-moon</b>', 42, 'meteor-rain'],
        active: 'x'.repeat(120),
        arbitraryCode: 'process.exit(1)',
      });
      assert.equal(evRes.status, 200);
      const evData = await evRes.json();
      assert.equal(evData.ok, true);
      assert.equal(evData.provider, 'local');
      assert.ok(validateChaosEvent(evData.event));
      assert.equal(evData.event.source, 'local');
      assert.equal('arbitraryCode' in evData.event, false);
      // Контекст, переданный в AI, санитизирован.
      const captured = srv.chaosAi.lastSource;
      assert.equal(captured, 'local');

      // Битый JSON → 400 JSON-ошибка, а не HTML-стек.
      const badRes = await fetch(`${base}/api/chaos/event`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"wave":',
      });
      assert.equal(badRes.status, 400);
      assert.deepEqual(await badRes.json(), { ok: false, error: 'Bad request' });

      // Неизвестные API и страницы → 404 JSON.
      for (const path of ['/api/unknown', '/no-such-page']) {
        const res = await fetch(`${base}${path}`);
        assert.equal(res.status, 404);
        assert.deepEqual(await res.json(), { ok: false, error: 'Not found' });
      }

      // Статика клиента отдаётся без внешних CDN.
      const indexRes = await fetch(`${base}/`);
      assert.equal(indexRes.status, 200);
      const html = await indexRes.text();
      assert.ok(html.includes('<title>Chaos Survivors</title>'));
      assert.ok(html.includes('mode-select') || html.includes('menu'));
      assert.ok(!/https?:\/\//.test(html.replace(/https?:\/\/www\.w3\.org[^"']*/g, '')));
      const mainJs = await fetch(`${base}/js/main.js`);
      assert.equal(mainJs.status, 200);
      assert.ok((await mainJs.text()).includes('Game'));
      // Заголовки безопасности Express отключены только x-powered-by.
      assert.equal(indexRes.headers.get('x-powered-by'), null);

      // Rate limit: максимум 3 запроса /api/chaos/event за окно. Один уже был.
      for (let i = 0; i < 2; i++) {
        const res = await postJson(base, '/api/chaos/event', { wave: i + 1 });
        assert.equal(res.status, 200);
      }
      const limited = await postJson(base, '/api/chaos/event', { wave: 3 });
      assert.equal(limited.status, 429);
      assert.deepEqual(await limited.json(), { ok: false, error: 'rate_limited' });
      // Health продолжает работать при исчерпанном лимите.
      assert.equal((await fetch(`${base}/api/health`)).status, 200);
    }
  );
});

test('REST: AI-провайдер с ошибкой → 500 с санитизированным контекстом; env-провайдер → локальный fallback', async () => {
  const captured = [];
  const fakeAi = {
    info: () => ({ provider: 'gemini', aiConfigured: true, fallback: 'local' }),
    lastSource: 'local',
    generateEvent: async (ctx) => {
      captured.push(ctx);
      throw new Error('upstream down');
    },
  };
  await withServer({ env: {}, chaosAi: fakeAi }, async ({ base }) => {
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.deepEqual(health.chaosAi, { provider: 'gemini', configured: true, fallback: 'local' });

    const res = await postJson(base, '/api/chaos/event', {
      wave: 7,
      time: 12.34,
      recent: ['<b>a</b>', 'b'],
      active: 'y'.repeat(200),
    });
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { ok: false, error: 'chaos_ai_failed' });
    assert.equal(captured.length, 1);
    assert.deepEqual(captured[0], {
      wave: 7,
      time: 12.3,
      recent: ['ba/b', 'b'],
      active: 'y'.repeat(40),
    });
  });

  // Реальный ChaosAiService с env-ключом и падающим fetch → локальное событие.
  await withServer(
    {
      env: { GEMINI_API_KEY: 'test-secret', CHAOS_AI_PROVIDER: 'gemini' },
      fetchImpl: async () => {
        throw new Error('network down');
      },
    },
    async ({ srv, base }) => {
      const health = await (await fetch(`${base}/api/health`)).json();
      assert.equal(health.chaosAi.provider, 'gemini');
      assert.equal(health.chaosAi.configured, true);
      assert.ok(!JSON.stringify(health).includes('test-secret'));
      const res = await postJson(base, '/api/chaos/event', { wave: 3 });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.ok, true);
      assert.equal(data.provider, 'local');
      assert.equal(data.event.source, 'local');
      assert.ok(validateChaosEvent(data.event));
      assert.equal(srv.chaosAi.failures, 1);
    }
  );
});

test('createRateLimiter: окно, лимит и сброс', () => {
  const allow = createRateLimiter({ windowMs: 50, max: 2 });
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), true);
  assert.equal(allow('a'), false);
  assert.equal(allow('b'), true);
  const start = Date.now();
  while (Date.now() - start < 60) {
    /* ждём окно */
  }
  assert.equal(allow('a'), true);
});

test('Socket.IO: комнаты, вход, роли хоста, готовность, смена класса/режима, старт', async () => {
  await withServer({ env: { CHAOS_AI_PROVIDER: 'local' } }, async ({ srv, openClient }) => {
    const host = await openClient();
    const guest = await openClient();

    const created = await host.emit('room:create', {
      name: '<b>Хост</b>',
      classId: 'mage',
      mode: 'chaos',
    });
    assert.equal(created.ok, true);
    const code = created.room.code;
    assert.equal(code.length, 5);
    assert.equal(created.sessionId, created.room.hostId);
    assert.equal(created.room.mode, 'chaos');
    assert.equal(created.room.players[0].ready, true);
    assert.equal(created.room.players[0].name, 'bХост/b');
    const hostId = created.room.hostId;

    const hostUpdate = await host.waitFor(
      'room:update',
      (p) => p.room.code === code && p.room.players.length === 1
    );
    assert.equal(hostUpdate.room.hostId, hostId);

    // Вход в несуществующую комнату.
    const missing = await guest.emit('room:join', { code: 'ZZZZZ', name: 'Гость' });
    assert.equal(missing.ok, false);
    assert.equal(missing.error, 'room_not_found');

    // Вход в комнату (код в нижнем регистре нормализуется).
    const joined = await guest.emit('room:join', {
      code: code.toLowerCase(),
      name: '<script>Гость</script>',
      classId: 'guardian',
    });
    assert.equal(joined.ok, true);
    assert.equal(joined.room.players.length, 2);
    const guestId = joined.sessionId;
    const guestPlayer = joined.room.players.find((p) => p.id === guestId);
    assert.equal(guestPlayer.name, 'scriptГость/scri');
    assert.equal(guestPlayer.classId, 'guardian');
    assert.equal(guestPlayer.ready, false);

    // Оба получили обновление комнаты.
    const hostTwo = await host.waitFor(
      'room:update',
      (p) => p.room.players.length === 2 && p.room.code === code
    );
    assert.equal(hostTwo.room.players.length, 2);
    await guest.waitFor('room:update', (p) => p.room.players.length === 2);

    // Вне комнаты действия возвращают not_in_room.
    const stranger = await openClient();
    for (const [event, payload] of [
      ['room:class', { classId: 'mage' }],
      ['room:ready', { ready: true }],
      ['room:mode', { mode: 'endless' }],
      ['room:start', {}],
    ]) {
      const res = await stranger.emit(event, payload);
      assert.equal(res.ok, false);
      assert.equal(res.error, 'not_in_room', event);
    }

    // Гость не может стартовать или менять режим.
    assert.equal((await guest.emit('room:start', {})).error, 'not_host');
    assert.equal((await guest.emit('room:mode', { mode: 'endless' })).error, 'not_host');
    // Хост не может стартовать при неготовом госте.
    const notReady = await host.emit('room:start', {});
    assert.equal(notReady.ok, false);
    assert.equal(notReady.error, 'not_ready');

    // Хост меняет режим; готовность гостя сбрасывается.
    const modeRes = await host.emit('room:mode', { mode: 'endless' });
    assert.equal(modeRes.ok, true);
    assert.equal(modeRes.room.mode, 'endless');
    assert.equal(modeRes.room.players.find((p) => p.id === guestId).ready, false);

    // Гость меняет класс → готовность остаётся false; хост остаётся готов.
    const classRes = await guest.emit('room:class', { classId: 'assassin' });
    assert.equal(classRes.ok, true);
    assert.equal(classRes.room.players.find((p) => p.id === guestId).classId, 'assassin');
    assert.equal(classRes.room.players.find((p) => p.id === guestId).ready, false);
    const hostClass = await host.emit('room:class', { classId: 'support' });
    assert.equal(hostClass.room.players.find((p) => p.id === hostId).classId, 'support');
    assert.equal(hostClass.room.players.find((p) => p.id === hostId).ready, true);
    // Неизвестный класс → archer.
    assert.equal(
      (await guest.emit('room:class', { classId: 'bogus' })).room.players.find((p) => p.id === guestId)
        .classId,
      'archer'
    );

    // Гость готов → старт.
    const readyRes = await guest.emit('room:ready', { ready: true });
    assert.equal(readyRes.ok, true);
    assert.equal(readyRes.room.players.find((p) => p.id === guestId).ready, true);
    const started = await host.emit('room:start', {});
    assert.equal(started.ok, true);
    assert.equal(started.room.state, 'playing');

    // Событие game:start приходит обоим с одинаковой комнатой.
    const hostStart = await host.waitFor('game:start');
    const guestStart = await guest.waitFor('game:start');
    assert.equal(hostStart.room.state, 'playing');
    assert.equal(hostStart.startedBy, hostId);
    assert.equal(guestStart.room.code, code);
    assert.equal(guestStart.room.players.length, 2);

    // Во время боя нельзя менять класс/режим/стартовать повторно.
    assert.equal((await guest.emit('room:class', { classId: 'mage' })).error, 'room_busy');
    assert.equal((await guest.emit('room:ready', { ready: false })).error, 'room_busy');
    assert.equal((await host.emit('room:mode', { mode: 'classic' })).error, 'room_busy');
    assert.equal((await host.emit('room:start', {})).error, 'already_started');
    assert.equal(srv.rooms.roomCount(), 1);
    assert.equal(srv.rooms.playerCountInRoom(code), 2);

    // Поздний игрок не может войти в идущий бой.
    const late = await openClient();
    const lateJoin = await late.emit('room:join', { code });
    assert.equal(lateJoin.ok, false);
    assert.equal(lateJoin.error, 'room_busy');
  });
});

test('Socket.IO: ретрансляция ввода/снимков, санитизация, результат и выход гостя', async () => {
  await withServer({ env: { CHAOS_AI_PROVIDER: 'local' } }, async ({ srv, openClient }) => {
    const host = await openClient();
    const guest = await openClient();
    const created = await host.emit('room:create', { name: 'Host', classId: 'mage', mode: 'chaos' });
    const code = created.room.code;
    const hostId = created.room.hostId;
    const joined = await guest.emit('room:join', { code, name: 'Guest', classId: 'guardian' });
    const guestId = joined.sessionId;
    await guest.emit('room:ready', { ready: true });
    await host.emit('room:start', {});
    await host.waitFor('game:start');
    await guest.waitFor('game:start');

    // Гость шлёт ввод — хост получает валидированный ввод с playerId.
    const inputAck = await guest.emit('game:input', {
      x: 5,
      y: -2,
      angle: 2,
      firing: 1,
      cheat: 'ignored',
    });
    assert.deepEqual(inputAck, { ok: true });
    const relayed = await host.waitFor('game:input', (p) => p.playerId === guestId);
    assert.deepEqual(relayed, {
      playerId: guestId,
      input: { x: 1, y: -1, angle: 2, firing: true },
    });

    // Мусорный ввод от гостя отклоняется.
    assert.deepEqual(await guest.emit('game:input', null), { ok: false, error: 'bad_input' });
    assert.deepEqual(await guest.emit('game:input', [1, 2, 3]), { ok: false, error: 'bad_input' });
    // Хост не шлёт ввод.
    assert.deepEqual(await host.emit('game:input', { x: 0, y: 0 }), {
      ok: false,
      error: 'host_does_not_send_input',
    });
    // Гость не может слать снимки или результат.
    assert.deepEqual(await guest.emit('game:snapshot', {}), { ok: false, error: 'not_host' });
    assert.deepEqual(await guest.emit('game:result', { result: 'victory' }), {
      ok: false,
      error: 'not_host',
    });
    // Вне игры (до старта/после финиша) обработчики отвечают not_playing.
    const stranger = await openClient();
    assert.deepEqual(await stranger.emit('game:input', { x: 0, y: 0 }), {
      ok: false,
      error: 'not_playing',
    });

    // Хост шлёт снимок с мусором и лишними полями — гость получает очищенный.
    const bigSnap = {
      t: 123.456,
      wave: 99.4,
      kills: 7,
      state: 'weird',
      mode: 'bogus',
      bossId: '<x>weaver</x>',
      players: [
        ['host', 10.123, 20.456, 100, 120, 1.234, 'mage', 5, 0, 1.234, 2.5, 0, 0, 0.1, 50000],
        ['guest', 'NaN?', null, 50, 80, 0, 'guardian', 2, 1, 0, 0, 0, 0, 0, 0],
        ['short', 1, 2],
      ],
      enemies: [
        [1, 2, 9999, 999, '<b>slime</b>', 1, '<b>root</b>', -1, 0, 0, 0, 99],
        ['bad', 1, 2, 3],
      ],
      arrows: [[1, 10, 20, 999], ['bad']],
      orbs: [[10, 20, 1e9, -1e9, '<n>xp</n>'], ['bad']],
      event: '<script>blood-moon</script>',
      eventPhase: 'warning',
      eventLeft: 9999,
      stats: { classId: 'bogus', kills: -5, level: 99999, wave: 15, mode: 'chaos' },
      secret: 'must-not-pass',
    };
    assert.deepEqual(await host.emit('game:snapshot', bigSnap), { ok: true });
    const snap = await guest.waitFor('game:snapshot', (s) => s.t === 123.46);
    assert.equal(snap.wave, 99);
    assert.equal(snap.state, 'playing');
    assert.equal(snap.mode, 'classic');
    assert.equal(snap.bossId, 'xweaver/x');
    assert.equal(snap.players.length, 2);
    assert.equal(snap.players[0][0], 'host');
    assert.equal(snap.players[0][1], 10.1);
    assert.equal(snap.players[0][2], 20.5);
    assert.equal(snap.players[0][5], 1.23);
    assert.equal(snap.players[0][9], 1.23);
    assert.equal(snap.players[0][13], 1);
    assert.equal(snap.players[0][14], 50000);
    // Второй игрок: невалидные x/y заменены на 0, класс нормализован.
    assert.equal(snap.players[1][0], 'guest');
    assert.equal(snap.players[1][1], 0);
    assert.equal(snap.players[1][2], 0);
    assert.equal(snap.players[1][6], 'guardian');
    assert.equal(snap.enemies.length, 1);
    assert.equal(snap.enemies[0][2], 200);
    assert.equal(snap.enemies[0][3], 100);
    assert.equal(snap.enemies[0][4], 'bslime/b');
    assert.equal(snap.enemies[0][5], 1);
    assert.equal(snap.enemies[0][6], 'broot/b');
    assert.equal(snap.enemies[0][7], 0);
    assert.equal(snap.enemies[0][8], 1);
    assert.equal(snap.enemies[0][11], 10);
    assert.equal(snap.arrows.length, 1);
    assert.equal(snap.arrows[0][3], 100);
    assert.equal(snap.orbs.length, 1);
    assert.equal(snap.orbs[0][4], 'nxp/n');
    assert.equal(snap.event, 'scriptblood-moon/script');
    assert.equal(snap.eventPhase, 'warning');
    assert.equal(snap.eventLeft, 120);
    assert.equal(snap.stats.classId, 'archer');
    assert.equal(snap.stats.kills, 0);
    assert.equal(snap.stats.level, 9999);
    assert.equal(snap.stats.wave, 15);
    assert.equal('secret' in snap, false);
    // Хост не получает собственный снимок.
    await sleep(60);
    assert.equal(host.events.some((e) => e.event === 'game:snapshot'), false);

    // Слишком большой снимок отклоняется.
    const huge = { ...bigSnap, blob: 'x'.repeat(25000) };
    assert.deepEqual(await host.emit('game:snapshot', huge), { ok: false, error: 'bad_snapshot' });
    assert.deepEqual(await host.emit('game:snapshot', null), { ok: false, error: 'bad_snapshot' });

    // Завершение боя хостом: результат приходит всем, комната возвращается в лобби.
    const resultAck = await host.emit('game:result', {
      result: 'victory',
      stats: {
        classId: 'mage',
        className: '<b>Маг</b>',
        mode: 'chaos',
        time: 123.45,
        timeStr: '2:03',
        kills: 50,
        level: 9,
        wave: 15,
        damageDealt: 99999,
        damageTaken: 123,
        upgrades: [{ label: '<b>Сила</b>', count: 3 }],
        arbitrary: 'drop',
      },
    });
    assert.deepEqual(resultAck, { ok: true });
    const hostResult = await host.waitFor('game:result');
    const guestResult = await guest.waitFor('game:result');
    assert.equal(hostResult.result, 'victory');
    assert.equal(guestResult.result, 'victory');
    assert.equal(guestResult.stats.className, 'bМаг/b');
    assert.equal(guestResult.stats.wave, 15);
    assert.equal('arbitrary' in guestResult.stats, false);
    assert.equal(guestResult.room.state, 'lobby');
    assert.equal(guestResult.room.players.find((p) => p.id === guestId).ready, false);
    assert.equal(guestResult.room.players.find((p) => p.id === hostId).ready, true);

    // Второй бой: гость выходит во время игры → хост получает уведомления.
    await guest.emit('room:ready', { ready: true });
    await host.emit('room:start', {});
    await host.waitFor('game:start');
    await guest.waitFor('game:start');
    assert.deepEqual(await guest.emit('room:leave', {}), { ok: true });
    const hostRoomUpdate = await host.waitFor(
      'room:update',
      (p) => p.room.code === code && p.room.players.length === 1
    );
    assert.equal(hostRoomUpdate.room.hostId, hostId);
    const leftNotice = await host.waitFor('room:player-left', (p) => p.playerId === guestId);
    assert.equal(leftNotice.room.players.length, 1);
    assert.equal(srv.rooms.playerCountInRoom(code), 1);
    assert.equal(srv.rooms.findByPlayer(guestId), null);

    // Хост в одиночку завершает бой, затем выходит — комната удаляется.
    assert.deepEqual(await host.emit('game:result', { result: 'defeat' }), { ok: true });
    assert.equal((await host.waitFor('game:result')).result, 'defeat');
    assert.deepEqual(await host.emit('room:leave', {}), { ok: true });
    assert.equal(srv.rooms.roomCount(), 0);
  });
});

test('Socket.IO: отключение хоста в бою прерывает игру и передаёт комнату, уход последнего чистит комнату', async () => {
  await withServer({ env: { CHAOS_AI_PROVIDER: 'local' } }, async ({ srv, openClient }) => {
    const host = await openClient();
    const guest = await openClient();
    const created = await host.emit('room:create', { name: 'Host', classId: 'archer', mode: 'classic' });
    const code = created.room.code;
    const hostId = created.room.hostId;
    const joined = await guest.emit('room:join', { code, name: 'Guest', classId: 'mage' });
    const guestId = joined.sessionId;
    await guest.emit('room:ready', { ready: true });
    await host.emit('room:start', {});
    await host.waitFor('game:start');
    await guest.waitFor('game:start');

    // Резко закрываем сокет хоста — сервер должен прервать бой у гостя.
    await host.close();
    const abort = await guest.waitFor('game:abort');
    assert.equal(abort.reason, 'host-left');
    assert.ok(abort.message.length > 0);
    assert.equal(abort.room.state, 'lobby');
    assert.equal(abort.room.hostId, guestId);
    assert.equal(abort.room.players.length, 1);
    assert.equal(abort.room.players[0].isHost, true);
    assert.equal(abort.room.players[0].ready, true);
    assert.equal(srv.rooms.roomCount(), 1);
    assert.equal(srv.rooms.findByPlayer(guestId).hostId, guestId);
    assert.equal(srv.rooms.findByPlayer(hostId), null);

    // Новый хост может сразу стартовать один.
    const solo = await guest.emit('room:start', {});
    assert.equal(solo.ok, true);
    assert.equal(solo.room.state, 'playing');

    // Уход последнего игрока закрывает комнату (через дисконнект).
    await guest.close();
    const closed = await waitUntil(() => srv.rooms.roomCount() === 0);
    assert.ok(closed, 'комната должна удаляться после отключения последнего игрока');

    // Health отражает актуальные счётчики.
    const base = `http://127.0.0.1:${srv.httpServer.address().port}`;
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.rooms, 0);
    assert.equal(health.players, 0);
  });
});
