// Тесты комнат мультиплеера и сетевой валидации (RoomManager, sanitizeSnapshot,
// validateInput, RoomError): лобби 1–4 игроков, роли хоста, готовность,
// старт/финиш, передача хоста, очистка и защита от мусорных данных.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RoomManager,
  RoomError,
  ROOM_LIMITS,
  VALID_MODES,
  VALID_CLASSES,
  validateInput,
  sanitizeSnapshot,
  sanitizeText,
  normalizeRoomCode,
  normalizeClassId,
  normalizeMode,
  publicRoom,
} from '../server/rooms.js';

function makeManager() {
  let tick = 0;
  let seq = 0;
  return new RoomManager({
    now: () => 1000 + tick++,
    // Детерминированный «рандом» для предсказуемых кодов.
    rng: () => {
      seq = (seq + 7) % 97;
      return seq / 97;
    },
  });
}

function assertRoomError(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof RoomError, `ожидалась RoomError, получено ${err}`);
    assert.equal(err.code, code);
    return true;
  });
}

test('комнаты: создание, уникальный код из 5 символов, хост всегда готов', () => {
  const mgr = makeManager();
  assert.equal(mgr.roomCount(), 0);

  const { room, sessionId } = mgr.createRoom('host-1', {
    name: '  <b>Хост</b>\u0000  ',
    classId: 'mage',
    mode: 'chaos',
  });
  assert.equal(sessionId, 'host-1');
  assert.equal(room.code.length, ROOM_LIMITS.codeLength);
  assert.match(room.code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
  assert.equal(room.hostId, 'host-1');
  assert.equal(room.mode, 'chaos');
  assert.equal(room.state, 'lobby');
  assert.equal(room.maxPlayers, 4);
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].name, 'bХост/b');
  assert.equal(room.players[0].classId, 'mage');
  assert.equal(room.players[0].ready, true);
  assert.equal(room.players[0].isHost, true);
  // В публичной комнате нет служебных полей вроде joinedAt/sessions.
  assert.deepEqual(Object.keys(room.players[0]).sort(), [
    'classId',
    'id',
    'isHost',
    'name',
    'ready',
  ]);
  assert.equal(mgr.roomCount(), 1);
  assert.equal(mgr.playerCountInRoom(room.code.toLowerCase()), 1);
  assert.equal(mgr.findByPlayer('host-1').code, room.code);
  assert.equal(mgr.findByPlayer('nobody'), null);

  // Два разных хоста получают разные коды.
  const second = mgr.createRoom('host-2', {});
  assert.notEqual(second.room.code, room.code);
  assert.equal(second.room.mode, 'classic');
  assert.equal(second.room.players[0].classId, 'archer');
  assert.equal(second.room.players[0].name, 'Выживший');
  assert.equal(mgr.roomCount(), 2);

  // Некорректные параметры нормализуются, а не ломают создание.
  const third = mgr.createRoom('host-3', { classId: 'wizard', mode: 'unknown', name: 42 });
  assert.equal(third.room.players[0].classId, 'archer');
  assert.equal(third.room.mode, 'classic');
  assert.equal(third.room.players[0].name, 'Выживший');

  assertRoomError(() => mgr.createRoom(''), 'bad_player');
  assertRoomError(() => mgr.createRoom('   '), 'bad_player');
  assertRoomError(() => mgr.createRoom(null), 'bad_player');
});

test('комнаты: вход 1–4 игроков, лимит мест, нормализация кода и класса', () => {
  const mgr = makeManager();
  const { room } = mgr.createRoom('host', { classId: 'archer', mode: 'endless' });
  const code = room.code;

  const j1 = mgr.joinRoom('p2', { code: `  ${code.toLowerCase()}  `, name: 'Второй', classId: 'guardian' });
  assert.equal(j1.room.players.length, 2);
  assert.equal(j1.room.players[1].name, 'Второй');
  assert.equal(j1.room.players[1].classId, 'guardian');
  assert.equal(j1.room.players[1].ready, false);
  assert.equal(j1.room.players[1].isHost, false);

  // Повторный вход тем же игроком в ту же комнату идемпотентен.
  const again = mgr.joinRoom('p2', { code });
  assert.equal(again.room.players.length, 2);
  assert.equal(again.sessionId, 'p2');

  // Третий без classId получает класс по умолчанию и имя «Игрок 3».
  const j2 = mgr.joinRoom('p3', { code });
  assert.equal(j2.room.players[2].classId, 'archer');
  assert.equal(j2.room.players[2].name, 'Игрок 3');
  const j3 = mgr.joinRoom('p4', { code, classId: 'support' });
  assert.equal(j3.room.players.length, 4);
  assert.equal(j3.room.players[3].classId, 'support');

  // Пятый игрок не помещается.
  assertRoomError(() => mgr.joinRoom('p5', { code }), 'room_full');
  assert.equal(mgr.playerCountInRoom(code), 4);

  // Несуществующая/мусорная комната.
  assertRoomError(() => mgr.joinRoom('p5', { code: 'ZZZZZ' }), 'room_not_found');
  assertRoomError(() => mgr.joinRoom('p5', {}), 'room_not_found');
  assertRoomError(() => mgr.joinRoom('', { code }), 'bad_player');

  // Игрок из другой комнаты уходит из старой при входе в новую.
  const other = mgr.createRoom('p2', {});
  assert.equal(mgr.findByPlayer('p2').code, other.room.code);
  assert.equal(mgr.playerCountInRoom(code), 3);
  assert.equal(mgr.roomCount(), 2);
  // Переключение по коду возвращает в исходную комнату, пустая старая закрывается.
  const back = mgr.joinRoom('p2', { code });
  assert.equal(back.room.code, code);
  assert.equal(mgr.roomCount(), 1);
});

test('комнаты: готовность, смена класса/режима, старт только хостом', () => {
  const mgr = makeManager();
  const { room } = mgr.createRoom('host', { classId: 'swordsman', mode: 'classic' });
  const code = room.code;
  mgr.joinRoom('guest', { code, classId: 'assassin' });

  // Хост всегда готов, даже если пытается снять готовность.
  const hostReady = mgr.setReady('host', false);
  assert.equal(hostReady.players[0].ready, true);
  assert.equal(hostReady.players[1].ready, false);

  // Смена класса гостем сбрасывает готовность гостя.
  mgr.setReady('guest', true);
  assert.equal(mgr.findByPlayer('guest').players[1].ready, true);
  const afterClass = mgr.setClass('guest', 'mage');
  assert.equal(afterClass.players[1].classId, 'mage');
  assert.equal(afterClass.players[1].ready, false);
  // Хост меняет класс и остаётся готовым.
  const hostClass = mgr.setClass('host', 'guardian');
  assert.equal(hostClass.players[0].classId, 'guardian');
  assert.equal(hostClass.players[0].ready, true);
  // Неизвестный класс превращается в лучника.
  assert.equal(mgr.setClass('guest', 'necromancer').players[1].classId, 'archer');

  // Смена режима только хостом и сбрасывает готовность гостей.
  mgr.setReady('guest', true);
  assertRoomError(() => mgr.setMode('guest', 'endless'), 'not_host');
  const modeRoom = mgr.setMode('host', 'endless');
  assert.equal(modeRoom.mode, 'endless');
  assert.equal(modeRoom.players[1].ready, false);
  assert.equal(mgr.setMode('host', 'nonsense').mode, 'classic');
  assert.equal(mgr.setMode('host', 'chaos').mode, 'chaos');

  // Старт: гость не может, хост не может при неготовом госте.
  mgr.setMode('host', 'chaos');
  assertRoomError(() => mgr.startGame('guest'), 'not_host');
  assertRoomError(() => mgr.startGame('host'), 'not_ready');
  mgr.setReady('guest', true);
  const playing = mgr.startGame('host');
  assert.equal(playing.state, 'playing');
  assertRoomError(() => mgr.startGame('host'), 'already_started');
  assertRoomError(() => mgr.setClass('guest', 'mage'), 'room_busy');
  assertRoomError(() => mgr.setReady('guest', false), 'room_busy');
  assertRoomError(() => mgr.setMode('host', 'classic'), 'room_busy');
  assertRoomError(() => mgr.joinRoom('late', { code }), 'room_busy');
});

test('комнаты: смена готовности/режима/старта вне комнаты и завершение боя', () => {
  const mgr = makeManager();
  for (const fn of [
    () => mgr.setClass('ghost', 'mage'),
    () => mgr.setReady('ghost', true),
    () => mgr.setMode('ghost', 'chaos'),
    () => mgr.startGame('ghost'),
  ]) {
    assertRoomError(fn, 'not_in_room');
  }

  const { room } = mgr.createRoom('host', { mode: 'chaos' });
  const code = room.code;
  mgr.joinRoom('guest', { code });
  mgr.setReady('guest', true);
  mgr.startGame('host');

  // Не-хост не может завершить игру.
  assert.equal(mgr.finishGame('guest', 'victory', { kills: 10 }), null);
  assert.equal(mgr.findByPlayer('host').state, 'playing');

  const finished = mgr.finishGame('host', 'victory', {
    classId: 'mage',
    className: 'Маг',
    mode: 'chaos',
    time: 123.456,
    timeStr: '2:03',
    kills: 42,
    level: 7,
    wave: 15,
    damageDealt: 9999,
    damageTaken: 321,
    upgrades: Array.from({ length: 30 }, (_, i) => ({ label: `Улучшение ${i}`, count: 2 })),
  });
  assert.equal(finished.room.state, 'lobby');
  assert.equal(finished.room.players[0].ready, true);
  assert.equal(finished.room.players[1].ready, false);
  assert.equal(finished.outcome.result, 'victory');
  assert.equal(finished.outcome.stats.classId, 'mage');
  assert.equal(finished.outcome.stats.level, 7);
  assert.equal(finished.outcome.stats.wave, 15);
  assert.equal(finished.outcome.stats.upgrades.length, 24);

  // Неизвестный результат трактуется как поражение, статистика санитизируется.
  const lost = mgr.finishGame('host', 'nonsense', {
    classId: 'bogus',
    kills: Infinity,
    level: -5,
    wave: 999999,
    time: NaN,
    damageDealt: 'много',
    upgrades: 'not-an-array',
  });
  assert.equal(lost.outcome.result, 'defeat');
  assert.equal(lost.outcome.stats.classId, 'archer');
  assert.equal(lost.outcome.stats.kills, 0);
  assert.equal(lost.outcome.stats.level, 1);
  assert.equal(lost.outcome.stats.wave, 100000);
  assert.equal(lost.outcome.stats.time, 0);
  assert.equal(lost.outcome.stats.damageDealt, 0);
  assert.deepEqual(lost.outcome.stats.upgrades, []);
  // finishGame без статистики тоже безопасен.
  assert.equal(mgr.finishGame('host', 'defeat').outcome.stats.classId, 'archer');

  // Гость покидает комнату — хост остаётся, комната не закрывается.
  const leftGuest = mgr.leave('guest');
  assert.equal(leftGuest.removed, true);
  assert.equal(leftGuest.roomClosed, false);
  assert.equal(leftGuest.room.players.length, 1);
  assert.equal(mgr.findByPlayer('guest'), null);
  // Повторный leave несуществующего — безопасный результат.
  assert.deepEqual(mgr.leave('guest'), {
    room: null,
    removed: false,
    hostChanged: false,
    roomClosed: true,
    code: null,
  });
});

test('комнаты: выход хоста передаёт роль, последний игрок закрывает комнату', () => {
  const mgr = makeManager();
  const { room } = mgr.createRoom('host', { mode: 'endless' });
  const code = room.code;
  mgr.joinRoom('a', { code });
  mgr.joinRoom('b', { code });
  mgr.joinRoom('c', { code });

  // Хост выходит — новым хостом становится следующий игрок, он автоматически готов.
  const res = mgr.leave('host');
  assert.equal(res.removed, true);
  assert.equal(res.hostChanged, true);
  assert.equal(res.wasHost, true);
  assert.equal(res.roomClosed, false);
  assert.equal(res.room.hostId, 'a');
  assert.equal(res.room.players.find((p) => p.id === 'a').isHost, true);
  assert.equal(res.room.players.find((p) => p.id === 'a').ready, true);
  assert.equal(res.room.players.length, 3);

  // Новый хост может менять режим и стартовать после готовности остальных.
  assert.equal(mgr.setMode('a', 'chaos').mode, 'chaos');
  assertRoomError(() => mgr.startGame('a'), 'not_ready');
  mgr.setReady('b', true);
  mgr.setReady('c', true);
  assert.equal(mgr.startGame('a').state, 'playing');

  // Выходят все по очереди: комната живёт до последнего игрока, затем удаляется.
  assert.equal(mgr.leave('b').roomClosed, false);
  assert.equal(mgr.leave('c').roomClosed, false);
  const last = mgr.leave('a');
  assert.equal(last.roomClosed, true);
  assert.equal(last.room, null);
  assert.equal(last.code, code);
  assert.equal(mgr.roomCount(), 0);
  assert.equal(mgr.playerCountInRoom(code), 0);
});

test('комнаты: resetToLobby и publicRoom(null)', () => {
  const mgr = makeManager();
  const { room } = mgr.createRoom('host', { mode: 'classic' });
  mgr.joinRoom('guest', { code: room.code });
  mgr.setReady('guest', true);
  const playing = mgr.startGame('host');
  assert.equal(playing.state, 'playing');

  const lobby = mgr.resetToLobby(mgr.findByPlayer('host'), 'host-left');
  assert.equal(lobby.state, 'lobby');
  assert.equal(lobby.players[0].ready, true);
  assert.equal(lobby.players[1].ready, false);
  assert.equal(mgr.findByPlayer('host').lastReason, 'host-left');
  assert.equal(mgr.resetToLobby(null), null);
  assert.equal(publicRoom(null), null);
});

test('валидация ввода: только x/y/angle/firing, NaN и лишние поля отбрасываются', () => {
  assert.equal(validateInput(null), null);
  assert.equal(validateInput([]), null);
  assert.equal(validateInput('input'), null);
  assert.equal(validateInput(42), null);

  const clean = validateInput({
    x: 2.5,
    y: -3,
    angle: 100,
    firing: 1,
    cheat: 'god',
    kills: 999,
  });
  assert.deepEqual(Object.keys(clean).sort(), ['angle', 'firing', 'x', 'y']);
  assert.deepEqual(clean, { x: 1, y: -1, angle: 12.566, firing: true });

  const bad = validateInput({ x: NaN, y: Infinity, angle: 'left', firing: 0 });
  assert.deepEqual(bad, { x: 0, y: 0, angle: 0, firing: false });
  const tiny = validateInput({ x: 0.12345, y: -0.98765, angle: 0.12345, firing: false });
  assert.equal(tiny.x, 0.123);
  assert.equal(tiny.y, -0.988);
  assert.equal(tiny.angle, 0.123);
});

test('санитизация снимка: лимиты, типы, NaN/Infinity и белый список полей', () => {
  assert.equal(sanitizeSnapshot(null, 'host'), null);
  assert.equal(sanitizeSnapshot([], 'host'), null);
  assert.equal(sanitizeSnapshot('snap', 'host'), null);
  const cyclic = {};
  cyclic.self = cyclic;
  assert.equal(sanitizeSnapshot(cyclic, 'host'), null);
  assert.equal(sanitizeSnapshot({ huge: 'x'.repeat(ROOM_LIMITS.maxSnapshotBytes) }, 'host'), null);

  const rawPlayers = [['p1', 10.123, 20.456, 150, 200, 0.123, 'mage', 4, 0, 1.234, 2.5, -3.4, 55.6, 0.1, 50000]];
  for (let i = 0; i < 8; i++) {
    rawPlayers.push([
      `p${i + 2}`,
      Infinity,
      NaN,
      -50,
      0,
      'bad',
      'hacker',
      -3,
      1,
      -1,
      999,
      'x',
      -20,
      Infinity,
      -10,
    ]);
  }
  // Строка короче 4 элементов отфильтровывается.
  rawPlayers.push(['short', 1, 2]);
  // Игрок без id получает id хоста.
  rawPlayers[1][0] = '';

  const rawEnemies = [];
  for (let i = 0; i < 80; i++) {
    rawEnemies.push([
      i,
      i,
      9999,
      999,
      '<b>slime</b>',
      1,
      '<script>boss</script>',
      -5,
      0,
      Infinity,
      NaN,
      99,
    ]);
  }
  rawEnemies.push(['short', 1, 2, 3]);

  const rawArrows = [];
  for (let i = 0; i < 100; i++) rawArrows.push([i % 2, i, i + 1, 999]);
  const rawOrbs = [];
  for (let i = 0; i < 120; i++) rawOrbs.push([i, i + 1, 1e9, -1e9, '<x>xp</x>']);
  rawOrbs.push(['short']);

  const snap = sanitizeSnapshot(
    {
      t: -5,
      wave: 999999999,
      kills: Infinity,
      state: 'hacked',
      mode: 'superchaos',
      bossId: '<b>chaoslord</b>',
      players: rawPlayers,
      enemies: rawEnemies,
      arrows: rawArrows,
      orbs: rawOrbs,
      event: '<script>blood-moon</script>',
      eventPhase: 'weird',
      eventLeft: 9999,
      stats: {
        classId: 'nope',
        className: '<i>Test</i>',
        time: Infinity,
        kills: -100,
        level: 0,
        wave: Infinity,
        mode: 'chaos',
        damageDealt: 1e20,
        damageTaken: -1,
        upgrades: [{ label: '<b>Сила</b>', count: 1e9 }, null, { label: 5, count: 0 }],
        extra: 'drop me',
      },
      secret: 'drop me',
    },
    'host-id'
  );
  assert.ok(snap);
  assert.deepEqual(Object.keys(snap).sort(), [
    'arrows',
    'bossId',
    'enemies',
    'event',
    'eventLeft',
    'eventPhase',
    'kills',
    'mode',
    'orbs',
    'players',
    'state',
    'stats',
    't',
    'wave',
  ]);
  assert.equal(snap.t, 0);
  assert.equal(snap.wave, 100000);
  assert.equal(snap.kills, 0);
  assert.equal(snap.state, 'playing');
  assert.equal(snap.mode, 'classic');
  assert.equal(snap.bossId, 'bchaoslord/b');
  assert.equal(snap.players.length, 4);
  assert.equal(snap.enemies.length, ROOM_LIMITS.maxEnemies);
  assert.equal(snap.arrows.length, ROOM_LIMITS.maxArrows);
  assert.equal(snap.orbs.length, ROOM_LIMITS.maxOrbs);
  assert.equal(snap.event, 'scriptblood-moon/script');
  assert.equal(snap.eventPhase, 'active');
  assert.equal(snap.eventLeft, 120);

  const first = snap.players[0];
  assert.deepEqual(first, [
    'p1',
    10.1,
    20.5,
    150,
    200,
    0.12,
    'mage',
    4,
    0,
    1.23,
    2.5,
    -3.4,
    56,
    1,
    50000,
  ]);
  // Игрок без id получает hostId; мусорные значения → безопасные fallback.
  const fallbackPlayer = snap.players[1];
  assert.equal(fallbackPlayer[0], 'host-id');
  assert.equal(fallbackPlayer[1], 0);
  assert.equal(fallbackPlayer[2], 0);
  assert.equal(fallbackPlayer[3], 0);
  assert.equal(fallbackPlayer[4], 1);
  assert.equal(fallbackPlayer[5], 0);
  assert.equal(fallbackPlayer[6], 'archer');
  assert.equal(fallbackPlayer[7], 1);
  assert.equal(fallbackPlayer[8], 1);
  assert.equal(fallbackPlayer[9], 0);
  assert.equal(fallbackPlayer[10], 10);
  assert.equal(fallbackPlayer[11], 0);
  assert.equal(fallbackPlayer[12], 0);
  assert.equal(fallbackPlayer[13], 55);
  assert.equal(fallbackPlayer[14], 0);

  const enemy = snap.enemies[0];
  assert.equal(enemy[0], 0);
  assert.equal(enemy[1], 0);
  assert.equal(enemy[2], 200); // радиус ограничен 200
  assert.equal(enemy[3], 100); // угол ограничен 100
  assert.equal(enemy[4], 'bslime/b');
  assert.equal(enemy[5], 1);
  assert.equal(enemy[6], 'scriptboss/script');
  assert.equal(enemy[7], 0);
  assert.equal(enemy[8], 1);
  assert.equal(enemy[9], 0);
  assert.equal(enemy[10], 0);
  assert.equal(enemy[11], 10);

  const arrow = snap.arrows[0];
  assert.equal(arrow.length, 4);
  assert.equal(arrow[3], 100);
  const orb = snap.orbs[0];
  assert.equal(orb.length, 5);
  assert.equal(orb[2], 5000);
  assert.equal(orb[3], -5000);
  assert.equal(orb[4], 'xxp/x');

  // Статистика снимка.
  assert.equal(snap.stats.classId, 'archer');
  assert.equal(snap.stats.className, 'iTest/i');
  assert.equal(snap.stats.time, 0);
  assert.equal(snap.stats.kills, 0);
  assert.equal(snap.stats.level, 1);
  assert.equal(snap.stats.wave, 1);
  assert.equal(snap.stats.mode, 'chaos');
  assert.equal(snap.stats.damageDealt, 1e9);
  assert.equal(snap.stats.damageTaken, 0);
  assert.equal(snap.stats.upgrades.length, 3);
  assert.equal(snap.stats.upgrades[0].label, 'bСила/b');
  assert.equal(snap.stats.upgrades[0].count, 999);
  assert.equal(snap.stats.upgrades[1].label, 'Улучшение');
  assert.equal(snap.stats.upgrades[1].count, 1);
  assert.equal('extra' in snap.stats, false);
  assert.equal('secret' in snap, false);

  // Явные victory/defeat и warning сохраняются; пустые массивы допустимы.
  const minimal = sanitizeSnapshot({ state: 'victory', event: 'blood-moon', eventPhase: 'warning' }, null);
  assert.equal(minimal.state, 'victory');
  assert.equal(minimal.eventPhase, 'warning');
  assert.deepEqual(minimal.players, []);
  assert.deepEqual(minimal.enemies, []);
  assert.equal(minimal.bossId, null);
  assert.equal(sanitizeSnapshot({ state: 'defeat' }, null).state, 'defeat');
});

test('валидация: sanitizeText/normalize* и константы режимов/классов', () => {
  assert.deepEqual(VALID_MODES, ['classic', 'endless', 'chaos']);
  assert.deepEqual(VALID_CLASSES, ['archer', 'swordsman', 'mage', 'guardian', 'assassin', 'support']);
  assert.equal(sanitizeText('<b>Имя</b>\u0000', 16, 'fallback'), 'bИмя/b');
  assert.equal(sanitizeText('abcdef', 3, 'x'), 'abc');
  assert.equal(sanitizeText(null, 10, 'fallback'), 'fallback');
  assert.equal(sanitizeText('   ', 10, 'fallback'), 'fallback');
  assert.equal(normalizeRoomCode(' ab-cd 12!'), 'ABCD1');
  assert.equal(normalizeRoomCode(null), '');
  assert.equal(normalizeClassId('mage'), 'mage');
  assert.equal(normalizeClassId(null), 'archer');
  assert.equal(normalizeMode('endless'), 'endless');
  assert.equal(normalizeMode('x'), 'classic');
});
