// Интеграционные тесты Game 2.0: кооперативный хост, сетевые снимки,
// союзники/respawn, масштабирование врагов, победа и переходы волн.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../public/js/game/game.js';
import { Player } from '../public/js/entities/player.js';
import { BOSS_DEFS, Boss } from '../public/js/entities/boss.js';
import { CLASSES } from '../public/js/entities/classes.js';
import { GAME, WORLD, BOUNDS } from '../public/js/game/config.js';
import { WAVES } from '../public/js/game/waves.js';
import { makeFx, makeAudio } from './_helpers.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

function makeUi() {
  const calls = {
    screens: [],
    hud: [],
    banners: [],
    victory: [],
    defeat: [],
    networkResult: [],
    themes: [],
    lobbyStatus: [],
    pauses: 0,
    upgrades: 0,
    networkHidden: 0,
  };
  return {
    calls,
    showScreen(s) {
      calls.screens.push(s);
    },
    setHudVisible(v) {
      calls.hud.push(v);
    },
    hidePause() {
      calls.pauses += 1;
    },
    hideUpgrade() {
      calls.upgrades += 1;
    },
    hideNetworkResult() {
      calls.networkHidden += 1;
    },
    updateClassTheme(id) {
      calls.themes.push(id);
    },
    showBanner(title, subtitle, kind) {
      calls.banners.push({ title, subtitle, kind });
    },
    showVictory(stats) {
      calls.victory.push(stats);
    },
    showDefeat(stats) {
      calls.defeat.push(stats);
    },
    showNetworkResult(result, stats) {
      calls.networkResult.push({ result, stats });
    },
    updateMenuRecords() {},
    renderLobby() {},
    setLobbyStatus(msg, error) {
      calls.lobbyStatus.push({ msg, error });
    },
    updateModeSelection() {},
    pulseLevel() {},
  };
}

function makeHostBase() {
  const fx = makeFx();
  fx.reset = () => {};
  const audio = makeAudio();
  const stub = {
    mode: 'classic',
    classId: 'archer',
    state: 'menu',
    player: null,
    allies: [],
    enemies: [],
    orbs: [],
    boss: null,
    time: 0,
    kills: 0,
    damageDealt: 0,
    damageTaken: 0,
    wave: 0,
    coopMul: 1,
    coopDmgMul: 1,
    net: null,
    isNetGuest: false,
    postWaveTimer: 0,
    nextAction: null,
    pendingUpgradeWave: null,
    upgradeWave: 0,
    upgradeChoices: [],
    upgradeLevels: 0,
    upgradeSource: 'wave',
    upgradeLevel: 1,
    pendingLevelUpgrades: 0,
    _lastKnownLevel: 1,
    chaosEventsSurvived: 0,
    records: {},
    endlessRecords: {},
    chaosRecords: {},
    clearedProjectiles: 0,
    startedWaves: [],
    inputResets: 0,
    wavesStopped: 0,
    effects: fx,
    audio,
    combat: {
      arrows: [],
      enemyOrbs: [],
      reset() {},
      clearEnemyProjectiles() {
        stub.clearedProjectiles += 1;
      },
      fireArrows() {
        stub.arrowsFired = (stub.arrowsFired || 0) + 1;
      },
      fireBolts() {
        stub.boltsFired = (stub.boltsFired || 0) + 1;
      },
      playerSlash() {
        stub.slashes = (stub.slashes || 0) + 1;
      },
      playerPulse() {
        stub.pulses = (stub.pulses || 0) + 1;
      },
    },
    waves: {
      phase: 'active',
      def: null,
      queue: { ground: 0, flyer: 0 },
      hasPendingSpawns: () => false,
      reset() {},
      stop() {
        stub.wavesStopped += 1;
      },
      startWave(n, endless) {
        stub.lastWaveCall = { n, endless };
        return { wave: n, boss: null, title: 't', subtitle: 's' };
      },
    },
    chaos: {
      phase: 'idle',
      current: null,
      phaseTimer: 0,
      reset() {},
      update() {},
      setProvider(fn) {
        stub.chaosProvider = fn;
      },
      activeModifier(key, fallback) {
        return fallback;
      },
    },
    ui: makeUi(),
    input: {
      reset() {
        stub.inputResets += 1;
      },
      attach() {},
      getMove: () => ({ x: 0, y: 0 }),
      getAim: () => null,
    },
    camera: { x: 0, y: 0, cssW: 1280, cssH: 720, screenToWorld: () => ({ x: 0, y: 0 }) },
    saveRecords() {
      stub.savedRecords = (stub.savedRecords || 0) + 1;
    },
  };
  stub.chaosProvider = async (ctx) => ctx;
  stub.getRunStats = Game.prototype.getRunStats;
  stub.resetRun = Game.prototype.resetRun;
  stub.startWave = function startWave(n) {
    this.wave = n;
    this.nextAction = null;
    this.postWaveTimer = 0;
    this.pendingUpgradeWave = null;
    this.startedWaves.push(n);
  };
  stub.createGuestProxy = Game.prototype.createGuestProxy;
  return stub;
}

test('startNetworkHost: союзники, классы, позиции, масштабирование и старт волны 1', () => {
  const stub = makeHostBase();
  const room = {
    mode: 'classic',
    players: [
      { id: 'h1', classId: 'guardian' },
      { id: 'g1', classId: 'mage' },
      { id: 'g2', classId: 'support' },
    ],
  };
  const session = { id: 'h1', sent: [] };
  Game.prototype.startNetworkHost.call(stub, room, session);

  assert.equal(stub.mode, 'classic');
  assert.equal(stub.classId, 'guardian');
  assert.equal(stub.net, session);
  assert.equal(stub.isNetGuest, false);
  assert.equal(stub.state, 'playing');
  assert.equal(stub.wave, 1);
  assert.deepEqual(stub.startedWaves, [1]);

  assert.equal(stub.player.classId, 'guardian');
  assert.equal(stub.player.netId, 'h1');
  assert.equal(stub.player.ownerId, 'h1');
  assert.equal(stub.player.isAlly, false);
  assert.equal(stub.allies.length, 2);
  assert.deepEqual(stub.allies.map((a) => a.classId), ['mage', 'support']);
  assert.deepEqual(stub.allies.map((a) => a.ownerId), ['g1', 'g2']);
  for (const a of stub.allies) {
    assert.equal(a.isAlly, true);
    assert.equal(a.netId, a.ownerId);
    assert.deepEqual(a.netInput, { x: 0, y: 0, angle: 0, firing: false });
  }

  // 3 игрока: +35% HP и +12% урона за каждого дополнительного игрока.
  close(stub.coopMul, 1 + 0.35 * 2);
  close(stub.coopDmgMul, 1 + 0.12 * 2);

  // Игроки расставлены по кругу радиусом 48 вокруг центра.
  const cx = WORLD.w / 2;
  const cy = WORLD.h / 2;
  const all = [stub.player, ...stub.allies];
  const positions = new Set();
  for (const p of all) {
    close(Math.hypot(p.x - cx, p.y - cy), 48, 1e-6);
    positions.add(`${p.x.toFixed(3)},${p.y.toFixed(3)}`);
  }
  assert.equal(positions.size, 3, 'позиции игроков различны');
  close(stub.player.x, cx);
  close(stub.player.y, cy - 48);
  assert.equal(stub.camera.x, stub.player.x);
  assert.equal(stub.camera.y, stub.player.y);
  assert.deepEqual(stub.ui.calls.themes, ['guardian']);
  assert.ok(stub.ui.calls.hud.includes(true));
  assert.ok(stub.ui.calls.screens.includes(null));
  assert.ok(stub.inputResets >= 1);

  // Одиночный хост: без союзников и без бонусов.
  const solo = makeHostBase();
  Game.prototype.startNetworkHost.call(
    solo,
    { mode: 'endless', players: [{ id: 'solo', classId: 'assassin' }] },
    { id: 'solo' }
  );
  assert.equal(solo.mode, 'endless');
  assert.equal(solo.allies.length, 0);
  assert.equal(solo.coopMul, 1);
  assert.equal(solo.coopDmgMul, 1);
  close(solo.player.x, cx);
  close(solo.player.y, cy);
  assert.deepEqual(solo.startedWaves, [1]);

  // 4 игрока: +70% HP, +36% урона; Chaos Mode ставит провайдера событий.
  const four = makeHostBase();
  Game.prototype.startNetworkHost.call(
    four,
    {
      mode: 'chaos',
      players: [
        { id: 'p0', classId: 'archer' },
        { id: 'p1', classId: 'swordsman' },
        { id: 'p2', classId: 'mage' },
        { id: 'p3', classId: 'assassin' },
      ],
    },
    { id: 'p0' }
  );
  assert.equal(four.mode, 'chaos');
  assert.equal(four.allies.length, 3);
  close(four.coopMul, 1 + 0.35 * 3);
  close(four.coopDmgMul, 1 + 0.12 * 3);
  assert.equal(typeof four.chaosProvider, 'function');
  assert.equal(four.player.classId, 'archer');

  // Неизвестный класс заменяется на лучника.
  const fallback = makeHostBase();
  Game.prototype.startNetworkHost.call(
    fallback,
    {
      mode: 'classic',
      players: [
        { id: 'x0', classId: 'dragon' },
        { id: 'x1', classId: 'nope' },
      ],
    },
    { id: 'x0' }
  );
  assert.equal(fallback.player.classId, 'archer');
  assert.equal(fallback.allies[0].classId, 'archer');
});

test('getPlayers и getTarget: живые игроки и ближайшая цель', () => {
  const hostPlayer = new Player('archer', 100, 100);
  const ally1 = new Player('mage', 200, 100);
  const ally2 = new Player('guardian', 150, 100);
  ally2.dead = true;
  const stub = { player: hostPlayer, allies: [ally1, ally2, null] };
  stub.getPlayers = Game.prototype.getPlayers;
  stub.getTarget = Game.prototype.getTarget;

  const list = stub.getPlayers();
  assert.equal(list.length, 2);
  assert.ok(list.includes(hostPlayer) && list.includes(ally1));
  assert.ok(!list.includes(ally2), 'мёртвый союзник не цель');
  assert.equal(stub.getTarget(null), hostPlayer);
  assert.equal(stub.getTarget({ x: 180, y: 100 }), ally1);
  assert.equal(stub.getTarget({ x: 110, y: 100 }), hostPlayer);
  assert.equal(stub.getTarget({ x: NaN, y: 100 }), hostPlayer, 'некорректный source → первый игрок');

  // Хост мёртв: целью становится живой союзник.
  hostPlayer.dead = true;
  assert.equal(stub.getPlayers().length, 1);
  assert.equal(stub.getTarget({ x: 100, y: 100 }), ally1);

  // Все мертвы: getPlayers пуст, getTarget возвращает player.
  ally1.dead = true;
  assert.deepEqual(stub.getPlayers(), []);
  assert.equal(stub.getTarget({ x: 150, y: 100 }), hostPlayer);
});

test('applyNetInput: нормализация и ограничение ввода союзника', () => {
  const stub = { allies: [{ ownerId: 'g1', netInput: null }] };
  stub.applyNetInput = Game.prototype.applyNetInput;

  stub.applyNetInput('g1', { x: 5, y: -3, angle: Math.PI / 2, firing: 1 });
  assert.deepEqual(stub.allies[0].netInput, { x: 1, y: -1, angle: Math.PI / 2, firing: true });

  stub.applyNetInput('g1', { x: 'abc', y: NaN, angle: Infinity, firing: 0 });
  assert.deepEqual(stub.allies[0].netInput, { x: 0, y: 0, angle: 0, firing: false });

  stub.applyNetInput('g1', { x: 0.25, y: 0.5, angle: -2.5, firing: false });
  assert.deepEqual(stub.allies[0].netInput, { x: 0.25, y: 0.5, angle: -2.5, firing: false });

  // Неизвестный игрок и некорректный ввод игнорируются.
  stub.applyNetInput('ghost', { x: 1, y: 1 });
  stub.applyNetInput('g1', null);
  stub.applyNetInput('g1', 'bad');
  assert.deepEqual(stub.allies[0].netInput, { x: 0.25, y: 0.5, angle: -2.5, firing: false });
  assert.equal(stub.applyNetInput('g1', { x: 1, y: 1 }), undefined);
});

test('buildNetworkSnapshot: компактный снимок игроков, врагов, снарядов и события Chaos', () => {
  const host = makeHostBase();
  host.mode = 'chaos';
  host.classId = 'guardian';
  host.state = 'playing';
  host.wave = 7;
  host.time = 12.3456;
  host.kills = 42;
  host.damageDealt = 1234.6;
  host.damageTaken = 88.2;
  host.chaosEventsSurvived = 2;
  host.chaosRecords = { eventsSurvived: 2, bestWave: 7 };
  host.endlessRecords = { maxWave: 16 };

  const hero = new Player('guardian', 500.123, 600.456);
  hero.ownerId = 'h1';
  hero.netId = 'h1';
  hero.level = 4;
  hero.hp = 150.4;
  hero.maxHp = 200;
  hero.facing = 1.234;
  hero.iframes = 0.456;
  hero.slashAnim = 0.123;
  hero.movePhase = 2.345;
  hero.xp = 33.6;
  hero.xpToNext = 169.2;
  hero.shield = 12.4;

  const ally = new Player('mage', 700, 650);
  ally.ownerId = 'g1';
  ally.netId = 'g1';
  ally.level = 2;
  ally.hp = 80;
  ally.maxHp = 113;
  ally.facing = -0.5;
  ally.dead = false;
  ally.iframes = 0.2;
  ally.slashAnim = 0;
  ally.xp = 20;
  ally.xpToNext = 93;
  ally.shield = 5;

  const boss = new Boss('weaver', { x: 300.4, y: 400.6, facing: 0.5 });
  boss.hp = 1234.6;
  boss.phase = 2;
  const enemy = {
    x: 10.04,
    y: 20.06,
    radius: 14.5,
    facing: 0.77,
    kind: 'runner',
    isBoss: false,
    hp: 9.6,
    maxHp: 30,
    hover: 0,
    seed: 0.46,
  };
  const dead = { x: 1, y: 2, dead: true, kind: 'ground', hp: 1, maxHp: 1 };
  host.player = hero;
  host.allies = [ally];
  host.enemies = [boss, enemy, dead];
  for (let i = 0; i < 64; i++) {
    host.enemies.push({
      x: i,
      y: i,
      radius: 10,
      facing: 0,
      kind: 'ground',
      isBoss: false,
      hp: 10,
      maxHp: 10,
      hover: 0,
      seed: 0,
    });
  }
  host.boss = boss;
  host.combat.arrows = [
    { kind: 'bolt', x: 10, y: 20, angle: 0.5 },
    { kind: 'arrow', x: 1.234, y: 2.5, angle: -1.111 },
  ];
  host.combat.enemyOrbs = [{ x: 1.11, y: 2.22, vx: 3.33, vy: -4.44, rgb: '1, 2, 3' }];
  host.chaos = { current: { name: 'Кровавая луна' }, phase: 'warning', timeLeft: 5.67 };

  const snap = Game.prototype.buildNetworkSnapshot.call(host);
  assert.equal(snap.mode, 'chaos');
  assert.equal(snap.wave, 7);
  assert.equal(snap.kills, 42);
  assert.equal(snap.time, undefined);
  assert.equal(snap.t, 12.35);
  assert.equal(snap.state, 'playing');
  assert.equal(snap.bossId, 'weaver');
  assert.equal(snap.event, 'Кровавая луна');
  assert.equal(snap.eventPhase, 'warning');
  assert.equal(snap.eventLeft, 5.7);

  assert.equal(snap.players.length, 2);
  assert.deepEqual(snap.players[0], [
    'h1', 500.1, 600.5, 150, 200, 1.23, 'guardian', 4, 0, 0.46, 0.12, 2.3, 34, 169, 12,
  ]);
  assert.equal(snap.players[1][0], 'g1');
  assert.equal(snap.players[1][1], 700);
  assert.equal(snap.players[1][6], 'mage');
  assert.equal(snap.players[1][7], 2);
  assert.equal(snap.players[1][14], 5);

  assert.equal(snap.enemies.length, 60, 'не больше 60 врагов');
  assert.equal(snap.enemies[0][5], 1, 'босс помечен флагом');
  assert.equal(snap.enemies[0][6], 'weaver');
  assert.equal(snap.enemies[0][7], 1235);
  assert.equal(snap.enemies[0][8], 2400);
  assert.equal(snap.enemies[0][11], 2, 'фаза босса');
  assert.equal(snap.enemies[1][4], 'runner');
  assert.equal(snap.enemies[1][7], 10);
  assert.equal(snap.enemies.every((row) => row[4] !== undefined), true, 'мёртвые враги не попали в снимок');

  assert.deepEqual(snap.arrows, [
    [1, 10, 20, 0.5],
    [0, 1.2, 2.5, -1.11],
  ]);
  assert.deepEqual(snap.orbs, [[1.1, 2.2, 3.3, -4.4, '1, 2, 3']]);
  assert.equal(snap.stats.classId, 'guardian');
  assert.equal(snap.stats.kills, 42);
  assert.equal(snap.stats.wave, 7);
  assert.equal(snap.stats.level, 4);
  assert.equal(snap.stats.chaosEventsSurvived, 2);
  assert.equal(snap.stats.chaosRecords.bestWave, 7);

  // В Classic событие Chaos не отправляется.
  host.mode = 'classic';
  const classicSnap = Game.prototype.buildNetworkSnapshot.call(host);
  assert.equal(classicSnap.event, null);
  assert.equal(classicSnap.eventPhase, null);
  assert.equal(classicSnap.eventLeft, 0);
  assert.equal(classicSnap.mode, 'classic');

  // Мёртвый босс не указывается как активный.
  boss.dead = true;
  const noBoss = Game.prototype.buildNetworkSnapshot.call(host);
  assert.equal(noBoss.bossId, null);
});

test('applyNetSnapshot: гость применяет снимок хоста, зеркалит союзников и события', () => {
  const guest = makeHostBase();
  guest.isNetGuest = true;
  guest.net = { id: 'g1' };
  guest.state = 'playing';
  guest.player = guest.createGuestProxy('g1', 'mage');
  guest.allies = [];
  guest.handleNetworkResult = Game.prototype.handleNetworkResult;

  const snap = {
    t: 5.5,
    wave: 3,
    kills: 17,
    state: 'playing',
    players: [
      ['h1', 500, 600, 150, 200, 1.25, 'guardian', 4, 0, 0.4, 0.1, 2.4, 33, 169, 12],
      ['g1', 700, 650, 80, 140, -0.5, 'mage', 3, 0, 0.2, 0.1, 1.5, 20, 131, 5],
      ['g2', 650, 700, 60, 100, 2.0, 'support', 2, 1, 0, 0, 0, 0, 55, 0],
    ],
    enemies: [
      [300, 400, 50, 0.5, 'boss', 1, 'weaver', 1200, 2400, 0, 0.5, 2],
      [100, 200, 14, 0, 'runner', 0, '', 10, 30, 0, 0.2, 0],
    ],
    arrows: [
      [1, 10, 20, 0.5],
      [0, 1, 2, 1],
    ],
    orbs: [[1, 2, 3, -4, '1, 2, 3']],
    event: 'Кровавая луна',
    eventPhase: 'warning',
    eventLeft: 4.2,
    stats: { time: 5.5, wave: 3, kills: 17, level: 3, classId: 'mage', mode: 'chaos' },
  };

  Game.prototype.applyNetSnapshot.call(guest, snap);

  // Локальный игрок — строка g1.
  const me = guest.player;
  assert.equal(me.classId, 'mage');
  assert.equal(me.x, 700);
  assert.equal(me.y, 650);
  assert.equal(me.hp, 80);
  assert.equal(me.maxHp, 140);
  assert.equal(me.facing, -0.5);
  assert.equal(me.level, 3);
  assert.equal(me.dead, false);
  assert.equal(me.iframes, 0.2);
  assert.equal(me.slashAnim, 0.1);
  assert.equal(me.movePhase, 1.5);
  assert.equal(me.xp, 20);
  assert.equal(me.xpToNext, 131);
  assert.equal(me.shield, 5);

  // Остальные игроки — союзники-зеркала (h1 и g2).
  assert.equal(guest.allies.length, 2);
  const hostAlly = guest.allies.find((a) => a.ownerId === 'h1');
  const g2Ally = guest.allies.find((a) => a.ownerId === 'g2');
  assert.ok(hostAlly && g2Ally);
  assert.equal(hostAlly.classId, 'guardian');
  assert.equal(hostAlly.level, 4);
  assert.equal(hostAlly.hp, 150);
  assert.equal(hostAlly.maxHp, 200);
  assert.equal(hostAlly.x, 500);
  assert.equal(hostAlly.y, 600);
  assert.equal(g2Ally.classId, 'support');
  assert.equal(g2Ally.dead, true);
  assert.equal(g2Ally.hp, 60);

  // Враги, босс, стрелы и орбы.
  assert.equal(guest.enemies.length, 2);
  assert.equal(guest.enemies[0].isBoss, true);
  assert.equal(guest.enemies[0].bossId, 'weaver');
  assert.equal(guest.enemies[0].name, 'Ткач Бездны');
  assert.equal(guest.enemies[0].title, 'Мини-босс');
  assert.equal(guest.enemies[0].phase, 2);
  assert.equal(guest.enemies[1].kind, 'runner');
  assert.equal(guest.enemies[1].hp, 10);
  assert.equal(guest.enemies[1].maxHp, 30);
  assert.equal(guest.boss, guest.enemies[0]);
  assert.equal(guest.combat.arrows.length, 2);
  assert.equal(guest.combat.arrows[0].kind, 'bolt');
  assert.equal(guest.combat.arrows[1].kind, 'arrow');
  assert.equal(guest.combat.enemyOrbs.length, 1);
  assert.equal(guest.combat.enemyOrbs[0].rgb, '1, 2, 3');
  assert.equal(guest.combat.enemyOrbs[0].vx, 3);

  // Состояние Chaos и счётчики.
  assert.equal(guest.chaos.phase, 'warning');
  assert.equal(guest.chaos.current.name, 'Кровавая луна');
  assert.equal(guest.chaos.current.description, 'Предвестник события Хаоса');
  assert.equal(guest.chaos.phaseTimer, 4.2);
  assert.equal(guest.wave, 3);
  assert.equal(guest.kills, 17);
  assert.equal(guest.time, 5.5);

  // Повторный снимок обновляет существующих союзников и удаляет выбывших.
  const snap2 = {
    ...snap,
    players: [snap.players[0], snap.players[1]],
    event: null,
    eventPhase: null,
    eventLeft: 0,
    enemies: [],
  };
  Game.prototype.applyNetSnapshot.call(guest, snap2);
  assert.equal(guest.allies.length, 1);
  assert.equal(guest.allies[0].ownerId, 'h1');
  assert.equal(guest.chaos.phase, 'idle');
  assert.equal(guest.chaos.current, null);
  assert.equal(guest.enemies.length, 0);
  assert.equal(guest.boss, null);

  // Некорректные снимки и снимки не-гостя ничего не меняют.
  const before = guest.wave;
  Game.prototype.applyNetSnapshot.call(guest, null);
  Game.prototype.applyNetSnapshot.call(guest, {});
  Game.prototype.applyNetSnapshot.call(guest, { players: 'bad' });
  assert.equal(guest.wave, before);
  const host = makeHostBase();
  host.isNetGuest = false;
  host.player = new Player('archer', 1, 2);
  Game.prototype.applyNetSnapshot.call(host, snap);
  assert.equal(host.player.x, 1);

  // Снимок с state=victory завершает матч у гостя.
  Game.prototype.applyNetSnapshot.call(guest, {
    ...snap2,
    state: 'victory',
    stats: { wave: 15, level: 9, kills: 100, classId: 'mage', mode: 'classic' },
  });
  assert.equal(guest.state, 'victory');
  assert.equal(guest.audio.played.includes('victory'), true);
  assert.equal(guest.ui.calls.networkResult.length, 1);
  assert.equal(guest.ui.calls.networkResult[0].result, 'victory');
  assert.equal(guest.ui.calls.networkResult[0].stats.wave, 15);
});

test('createGuestProxy: локальный прокси гостя и применение снимка', () => {
  const guest = { createGuestProxy: Game.prototype.createGuestProxy };
  const p = guest.createGuestProxy('g2', 'guardian');
  assert.equal(p.id, 'g2');
  assert.equal(p.netId, 'g2');
  assert.equal(p.ownerId, 'g2');
  assert.equal(p.classId, 'guardian');
  assert.equal(p.isAlly, true);
  assert.equal(p.isGuestProxy, true);
  assert.equal(p.x, WORLD.w / 2);
  assert.equal(p.y, WORLD.h / 2);
  assert.equal(p.radius, CLASSES.guardian.base.radius);
  assert.equal(p.hp, CLASSES.guardian.base.maxHp);
  assert.equal(p.maxHp, CLASSES.guardian.base.maxHp);
  assert.equal(p.level, 1);
  assert.equal(p.dead, false);
  assert.equal(p.attackCooldown, 1);
  assert.equal(p.getSlashProgress(), -1);
  assert.equal(typeof p.update, 'function');
  p.update(0.1);
  assert.equal(p.getSlashProgress(), -1);

  p.applySnapshot({
    x: 10,
    y: 20,
    hp: 55,
    maxHp: 220,
    level: 5,
    facing: 1.5,
    dead: false,
    iframes: 0.3,
    hurtFlash: 0,
    attackTimer: 0.2,
    slashAnim: 0.13,
    moving: true,
    movePhase: 3.5,
    classId: 'guardian',
  });
  assert.equal(p.x, 10);
  assert.equal(p.y, 20);
  assert.equal(p.hp, 55);
  assert.equal(p.maxHp, 220);
  assert.equal(p.level, 5);
  assert.equal(p.facing, 1.5);
  assert.equal(p.moving, true);
  assert.equal(p.movePhase, 3.5);
  close(p.getSlashProgress(), 0.5);
});

test('scheduleVictory: очистка поля, телеграфы, кадры и идемпотентность', () => {
  const alive = { x: 10, y: 20, dead: false };
  const dead = { x: 30, y: 40, dead: true };
  const telegraphs = [{ life: 2, source: 1 }, { life: 0.05, source: 2 }];
  const stub = {
    nextAction: null,
    postWaveTimer: 0,
    pendingUpgradeWave: 4,
    waves: {
      stopped: 0,
      queue: { ground: 5, flyer: 3 },
      stop() {
        this.stopped += 1;
      },
    },
    enemies: [alive, dead],
    effects: {
      bursts: [],
      telegraphs,
      burst(x, y, opts) {
        this.bursts.push({ x, y, opts });
      },
    },
    combat: {
      cleared: 0,
      clearEnemyProjectiles() {
        this.cleared += 1;
      },
    },
    player: { iframes: 0 },
    boss: { bossId: 'chaoslord' },
  };
  stub.scheduleVictory = Game.prototype.scheduleVictory;

  stub.scheduleVictory();
  assert.equal(stub.nextAction, 'victory');
  assert.equal(stub.postWaveTimer, GAME.victoryDelay);
  assert.equal(stub.pendingUpgradeWave, null);
  assert.equal(stub.waves.stopped, 1);
  assert.equal(stub.waves.queue.ground, 0);
  assert.equal(stub.waves.queue.flyer, 0);
  assert.equal(alive.dead, true);
  assert.equal(stub.effects.bursts.length, 1, 'вспышка только для живого врага');
  assert.equal(stub.effects.bursts[0].x, 10);
  assert.deepEqual(stub.enemies, []);
  assert.equal(stub.combat.cleared, 1);
  assert.equal(telegraphs[0].life, 0.15);
  assert.equal(telegraphs[1].life, 0.05);
  assert.equal(stub.player.iframes, 999);
  assert.equal(stub.boss, null);

  // Повторный вызов ничего не делает.
  stub.scheduleVictory();
  assert.equal(stub.waves.stopped, 1);
  assert.equal(stub.effects.bursts.length, 1);
});

test('triggerVictory: статистика, рекорды, UI и отправка результата по сети', () => {
  function makeVictoryStub() {
    const stub = makeHostBase();
    stub.state = 'playing';
    stub.mode = 'classic';
    stub.time = 120.5;
    stub.wave = 15;
    stub.kills = 99;
    stub.classId = 'assassin';
    stub.player = new Player('assassin', 500, 500);
    stub.player.level = 7;
    stub.records = {};
    return stub;
  }

  const stub = makeVictoryStub();
  Game.prototype.triggerVictory.call(stub);
  assert.equal(stub.state, 'victory');
  assert.ok(stub.audio.played.includes('victory'));
  assert.ok(stub.inputResets >= 1);
  assert.equal(stub.records.bestTime, 120.5);
  assert.equal(stub.records.victories, 1);
  assert.equal(stub.savedRecords, 1);
  assert.equal(stub.ui.calls.victory.length, 1);
  const stats = stub.ui.calls.victory[0];
  assert.equal(stats.classId, 'assassin');
  assert.equal(stats.className, CLASSES.assassin.name);
  assert.equal(stats.time, 120.5);
  assert.equal(stats.wave, 15);
  assert.equal(stats.kills, 99);
  assert.equal(stats.level, 7);
  assert.equal(stats.mode, 'classic');
  assert.equal(stats.newRecord, true);
  assert.equal(stats.bestTime, 120.5);
  assert.equal(stats.victories, 1);

  // Более быстрое прохождение обновляет рекорд, медленное — нет.
  stub.state = 'playing';
  stub.time = 90.25;
  Game.prototype.triggerVictory.call(stub);
  assert.equal(stub.records.bestTime, 90.25);
  assert.equal(stub.records.victories, 2);
  assert.equal(stub.savedRecords, 2);
  assert.equal(stub.ui.calls.victory[1].newRecord, true);
  assert.equal(stub.ui.calls.victory[1].bestTime, 90.25);
  assert.equal(stub.ui.calls.victory[1].victories, 2);

  stub.state = 'playing';
  stub.time = 200;
  Game.prototype.triggerVictory.call(stub);
  assert.equal(stub.records.bestTime, 90.25);
  assert.equal(stub.records.victories, 3);
  assert.equal(stub.ui.calls.victory[2].newRecord, false);
  assert.equal(stub.ui.calls.victory[2].bestTime, 90.25);
  assert.equal(stub.ui.calls.victory[2].victories, 3);

  // В сетевой игре результат уходит хосту/серверу, а не локальный экран.
  const netStub = makeVictoryStub();
  const sent = [];
  netStub.net = {
    sendResult(result, data) {
      sent.push({ result, data });
    },
  };
  Game.prototype.triggerVictory.call(netStub);
  assert.equal(netStub.state, 'victory');
  assert.equal(netStub.ui.calls.victory.length, 0);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].result, 'victory');
  assert.equal(sent[0].data.time, 120.5);
  assert.equal(netStub.ui.calls.networkResult.length, 1);
  assert.equal(netStub.ui.calls.networkResult[0].result, 'victory');
  assert.equal(netStub.ui.calls.networkResult[0].stats.wave, 15);
});

test('updateFlow: переходы между волнами, экран улучшений и победа', () => {
  // Волна 3 → 4 после задержки.
  {
    const flow = {
      state: 'playing',
      mode: 'classic',
      pendingLevelUpgrades: 0,
      nextAction: 'nextWave',
      postWaveTimer: GAME.nextWaveDelay,
      wave: 3,
      player: { dead: false },
      waves: { phase: 'active', hasPendingSpawns: () => true },
      enemies: [],
      started: [],
      startWave(n) {
        this.started.push(n);
        this.wave = n;
        this.nextAction = null;
        this.postWaveTimer = 0;
      },
      openUpgradeScreen() {
        throw new Error('не должно быть экрана улучшений');
      },
      triggerVictory() {
        throw new Error('победы быть не должно');
      },
    };
    Game.prototype.updateFlow.call(flow, GAME.nextWaveDelay + 0.01);
    assert.deepEqual(flow.started, [4]);
    assert.equal(flow.wave, 4);
    assert.equal(flow.nextAction, null);
  }

  // Волна 2 (этап улучшения) → экран выбора.
  {
    const opened = [];
    const flow = {
      state: 'playing',
      mode: 'classic',
      pendingLevelUpgrades: 0,
      nextAction: 'upgrade',
      pendingUpgradeWave: 2,
      postWaveTimer: GAME.postWaveDelay,
      wave: 2,
      player: { dead: false },
      waves: { phase: 'paused', hasPendingSpawns: () => true },
      enemies: [],
      startWave() {
        throw new Error('волна не должна стартовать');
      },
      openUpgradeScreen(wave, opts) {
        opened.push({ wave, opts });
        this.nextAction = null;
        this.postWaveTimer = 0;
      },
      triggerVictory() {
        throw new Error('победы быть не должно');
      },
    };
    Game.prototype.updateFlow.call(flow, GAME.postWaveDelay + 0.01);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].wave, 2);
    assert.deepEqual(opened[0].opts, { source: 'wave' });
  }

  // Отложенная победа после 15-й волны Classic.
  {
    let triggered = 0;
    const flow = {
      state: 'playing',
      mode: 'classic',
      pendingLevelUpgrades: 0,
      nextAction: 'victory',
      postWaveTimer: GAME.victoryDelay,
      wave: 15,
      player: { dead: false },
      waves: { phase: 'paused', hasPendingSpawns: () => true },
      enemies: [],
      startWave() {
        throw new Error('волна не должна стартовать');
      },
      openUpgradeScreen() {
        throw new Error('экран улучшений не нужен');
      },
      triggerVictory() {
        triggered += 1;
        this.state = 'victory';
      },
    };
    Game.prototype.updateFlow.call(flow, GAME.victoryDelay + 0.01);
    assert.equal(triggered, 1);
    assert.equal(flow.state, 'victory');
    assert.equal(flow.nextAction, null);
  }

  // Endless: волна 15 → 16 (продолжение, а не победа).
  {
    const state = {
      mode: 'endless',
      wave: 15,
      waves: { stop() {}, def: WAVES[14] },
      ui: { showBanner() {} },
      recordEndlessRun() {},
      victoryCalls: 0,
      scheduleVictory() {
        this.victoryCalls += 1;
      },
    };
    Game.prototype.onWaveCleared.call(state, 15);
    assert.equal(state.victoryCalls, 0);
    assert.equal(state.nextAction, 'nextWave');
    state.state = 'playing';
    state.pendingLevelUpgrades = 0;
    state.player = { dead: false };
    state.enemies = [];
    state.waves.phase = 'active';
    state.waves.hasPendingSpawns = () => true;
    state.startWave = function (n) {
      this.wave = n;
      this.nextAction = null;
      this.postWaveTimer = 0;
      this.nextStarted = n;
    };
    Game.prototype.updateFlow.call(state, GAME.nextWaveDelay + 0.01);
    assert.equal(state.nextStarted, 16);
    assert.equal(state.wave, 16);
    assert.equal(state.victoryCalls, 0);
  }

  // Endless: экран улучшения за уровень открывается раньше перехода волны.
  {
    let opened = null;
    const flow = {
      state: 'playing',
      mode: 'endless',
      pendingLevelUpgrades: 1,
      nextAction: 'nextWave',
      postWaveTimer: 1,
      wave: 5,
      player: { dead: false, level: 4 },
      waves: { phase: 'active', hasPendingSpawns: () => true },
      enemies: [],
      openUpgradeScreen(wave, opts) {
        opened = { wave, opts };
      },
      startWave() {
        throw new Error('волна не должна стартовать');
      },
    };
    Game.prototype.updateFlow.call(flow, 0.016);
    assert.deepEqual(opened, { wave: 5, opts: { source: 'level', level: 4 } });
  }

  // Автоочистка волны, когда врагов и очереди нет.
  {
    let cleared = null;
    const flow = {
      state: 'playing',
      mode: 'classic',
      pendingLevelUpgrades: 0,
      nextAction: null,
      postWaveTimer: 0,
      wave: 4,
      player: { dead: false },
      waves: { phase: 'active', hasPendingSpawns: () => false },
      enemies: [],
      onWaveCleared(w) {
        cleared = w;
      },
    };
    Game.prototype.updateFlow.call(flow, 0.016);
    assert.equal(cleared, 4);
  }
});

test('updateAllies: движение по сетевому вводу, стрельба, respawn и onAllyDeath', () => {
  const fx = makeFx();
  const audio = makeAudio();
  const host = new Player('archer', 500, 500);
  const mover = new Player('mage', 800, 500);
  mover.isAlly = true;
  mover.ownerId = 'g1';
  mover.netInput = { x: 1, y: 0, angle: 0, firing: false };
  const shooter = new Player('mage', 400, 500);
  shooter.isAlly = true;
  shooter.ownerId = 'g2';
  shooter.netInput = { x: 0, y: 0, angle: 1, firing: true };
  shooter.attackTimer = 0;
  shooter.sphere.tickTimer = 0;
  const deadAlly = new Player('guardian', 600, 500);
  deadAlly.isAlly = true;
  deadAlly.ownerId = 'g3';
  deadAlly.dead = true;
  deadAlly.hp = 0;
  deadAlly.respawnTimer = 0.05;

  const stub = {
    player: host,
    allies: [mover, shooter, deadAlly],
    effects: fx,
    audio,
    camera: {},
    enemies: [],
    input: { getMove: () => ({ x: 0, y: 0 }), getAim: () => null },
    combat: {
      boltsFired: 0,
      sphereTicks: 0,
      lastSphereEmpowered: false,
      fireBolts() {
        this.boltsFired += 1;
      },
      mageSphereTick(player, game, empowered) {
        this.sphereTicks += 1;
        this.lastSpherePlayer = player;
        this.lastSphereEmpowered = !!empowered;
      },
      fireArrows() {},
      playerSlash() {},
      playerPulse() {},
    },
    playerSpeedMultiplier: () => 1,
    playerAttackSpeedMultiplier: () => 1,
    onAllyDeath: Game.prototype.onAllyDeath,
  };

  Game.prototype.updateAllies.call(stub, 0.1);

  // Союзник-маг движется вправо со своей скоростью.
  assert.ok(mover.x > 800 + 20, `союзник сдвинулся: ${mover.x}`);
  assert.equal(mover.moving, true);
  close(mover.y, 500);
  assert.ok(fx.calls.particles.length > 0, 'пыль от движения');
  // Второй союзник-маг бьёт управляемой сферой, а не старым снарядом.
  assert.equal(stub.combat.boltsFired, 0, 'старый fireBolts не должен вызываться');
  assert.equal(stub.combat.sphereTicks, 1);
  assert.equal(stub.combat.lastSpherePlayer, shooter);
  assert.equal(stub.combat.lastSphereEmpowered, true);
  assert.ok(shooter.empowered);
  close(shooter.facing, 1);
  // Мёртвый союзник возродился рядом с хостом.
  assert.equal(deadAlly.dead, false);
  assert.equal(deadAlly.hp, Math.round(deadAlly.maxHp * 0.5));
  assert.equal(deadAlly.iframes, 2);
  assert.ok(Math.abs(deadAlly.x - host.x) <= 40);
  assert.ok(Math.abs(deadAlly.y - host.y) <= 40);
  assert.ok(deadAlly.x >= BOUNDS.minX + deadAlly.radius && deadAlly.x <= BOUNDS.maxX - deadAlly.radius);
  assert.ok(fx.calls.rings.some((r) => r.endRadius === 110));
  assert.ok(fx.calls.texts.some((t) => t.text === 'Возвращение!'));

  // Если хост мёртв, союзник не возрождается.
  host.dead = true;
  deadAlly.dead = true;
  deadAlly.hp = 0;
  deadAlly.respawnTimer = 0.05;
  Game.prototype.updateAllies.call(stub, 0.1);
  assert.equal(deadAlly.dead, true);
  assert.equal(deadAlly.hp, 0);

  // onAllyDeath выставляет таймер и показывает сообщение.
  const fx2 = makeFx();
  const onDeath = { effects: fx2 };
  const fallen = { x: 10, y: 20, dead: true, respawnTimer: 0 };
  Game.prototype.onAllyDeath.call(onDeath, fallen);
  assert.equal(fallen.respawnTimer, 6);
  assert.ok(fx2.calls.texts.some((t) => t.text === 'Союзник пал'));
  const alive = { dead: false, respawnTimer: 0 };
  Game.prototype.onAllyDeath.call(onDeath, alive);
  assert.equal(alive.respawnTimer, 0);
});

test('спавн врагов и боссов учитывает кооперативное масштабирование', () => {
  const fx = makeFx();
  const audio = makeAudio();
  const stub = {
    player: { x: 900, y: 675 },
    wave: 5,
    mode: 'classic',
    enemies: [],
    boss: null,
    coopMul: 1.7,
    coopDmgMul: 1.24,
    effects: fx,
    audio,
    enemyHpMultiplier: () => 1,
    xpMultiplier: () => 1,
    findSpawnPoint: Game.prototype.findSpawnPoint,
  };

  const enemy = Game.prototype.spawnEnemy.call(stub, 'runner', {
    wave: 5,
    hpMul: 1,
    dmgMul: 1,
    speedMul: 1,
    xpMul: 1,
  });
  assert.equal(enemy.kind, 'runner');
  assert.equal(enemy.coopHp, 1.7);
  assert.equal(stub.enemies.length, 1);
  // hpMul × coopMul = 1.7 (с разбросом конструктора 0.92..1.1).
  assert.ok(enemy.maxHp >= 30 * 1.7 * 0.92 - 1e-9 && enemy.maxHp <= 30 * 1.7 * 1.1 + 1e-9);
  close(enemy.damage, 8 * 1.24);
  assert.equal(enemy.xp, 13);
  assert.ok(fx.calls.rings.length >= 1);
  assert.ok(fx.calls.bursts.length >= 1);

  const def = { dmgMul: 1.1, bossHpMul: 1.2, xpMul: 1, wave: 10 };
  const boss = Game.prototype.spawnBoss.call(stub, 'weaver', def);
  assert.equal(boss.bossId, 'weaver');
  assert.equal(stub.boss, boss);
  assert.equal(stub.enemies.length, 2);
  close(boss.maxHp, BOSS_DEFS.weaver.hp * 1.2 * 1.7);
  assert.equal(boss.hp, boss.maxHp);
  close(boss.dmgMul, 1.1);
  assert.equal(boss.xp, BOSS_DEFS.weaver.xp);
  assert.ok(audio.played.includes('roar'));
  assert.ok(fx.calls.shakes.includes(12));

  // countAdds считает только живых не-боссов.
  stub.enemies.push({ dead: true, isBoss: false });
  assert.equal(Game.prototype.countAdds.call(stub), 1);
});
