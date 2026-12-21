// Тесты Endless Mode: продолжение после волны 10, улучшения за уровни,
// повторяемые улучшения, масштабирование врагов, рекорды и неизменность Classic.

import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME, BOSS_IDS, STAT_CAPS, ENDLESS_LIMITS } from '../public/js/game/config.js';
import {
  WAVES,
  FINAL_WAVE,
  WaveManager,
  getWaveDefinition,
  getEndlessWave,
  getUpcomingBoss,
} from '../public/js/game/waves.js';
import {
  createUpgradePool,
  rollUpgradeChoices,
  applyUpgrade,
} from '../public/js/game/upgrades.js';
import { Player } from '../public/js/entities/player.js';
import { Game } from '../public/js/game/game.js';
import {
  CLASSIC_RECORDS_KEY,
  ENDLESS_RECORDS_KEY,
  loadClassicRecords,
  saveClassicRecords,
  loadEndlessRecords,
  saveEndlessRecords,
  updateEndlessRecords,
} from '../public/js/game/records.js';
import { makeGame } from './_helpers.js';

const DT = 1 / 60;

function makeStorage() {
  const data = new Map();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

function simulateWave(n, endless, maxSeconds = 240) {
  const spawned = [];
  const game = {
    enemies: [],
    spawnEnemy(kind, def) {
      spawned.push({ type: 'enemy', kind, wave: def.wave, def });
    },
    spawnBoss(bossId, def) {
      spawned.push({ type: 'boss', bossId, wave: def.wave, def });
    },
  };
  const wm = new WaveManager(game);
  wm.startWave(n, endless);
  let t = 0;
  while (wm.hasPendingSpawns() && t < maxSeconds) {
    wm.update(DT, game);
    t += DT;
  }
  return { wm, spawned, t };
}

test('Endless: после волны 10 игра продолжается с волны 11', () => {
  assert.equal(FINAL_WAVE, 10);
  assert.equal(getWaveDefinition(11, false), undefined, 'Classic по-прежнему ограничен 10 волнами');
  assert.equal(getWaveDefinition(11, true).wave, 11);

  const wm = new WaveManager({});
  assert.throws(() => wm.startWave(11), /Unknown wave/, 'Classic не знает волну 11');
  const def = wm.startWave(11, true);
  assert.equal(def.wave, 11);
  assert.equal(wm.phase, 'active');
  assert.ok(wm.queue.ground + wm.queue.flyer > 0);

  const { wm: wm2, spawned } = simulateWave(11, true);
  assert.equal(wm2.hasPendingSpawns(), false);
  assert.equal(spawned.length, wm2.totalToSpawn);
  assert.ok(spawned.every((s) => s.wave === 11));
  assert.equal(spawned.some((s) => s.type === 'boss'), false);
});

test('Endless: зачистка волны 10 не завершает забег, а запускает волну 11', () => {
  const endless = {
    mode: 'endless',
    waves: { stop() {}, def: WAVES[9] },
    ui: { showBanner() {} },
    recordEndlessRun() {},
    victoryCalls: 0,
    scheduleVictory() {
      this.victoryCalls++;
    },
  };
  Game.prototype.onWaveCleared.call(endless, 10);
  assert.equal(endless.victoryCalls, 0);
  assert.equal(endless.nextAction, 'nextWave');

  const classic = {
    mode: 'classic',
    waves: { stop() {}, def: WAVES[9] },
    ui: { showBanner() {} },
    recordEndlessRun() {},
    victoryCalls: 0,
    scheduleVictory() {
      this.victoryCalls++;
    },
  };
  Game.prototype.onWaveCleared.call(classic, 10);
  assert.equal(classic.victoryCalls, 1, 'Classic завершается победой на волне 10');
  assert.equal(classic.nextAction, undefined);
});

test('Endless: выбор улучшения открывается после каждого второго уровня', () => {
  const state = {
    mode: 'endless',
    player: { level: 1 },
    pendingLevelUpgrades: 0,
    _lastKnownLevel: 1,
    ui: { pulseLevel() {} },
  };
  const levelUp = Game.prototype.onLevelUp.bind(state);

  state.player.level = 2;
  levelUp(2);
  assert.equal(state.pendingLevelUpgrades, 1);

  state.player.level = 3;
  levelUp(3);
  assert.equal(state.pendingLevelUpgrades, 1, 'нечётный уровень не даёт улучшение');

  state.player.level = 4;
  levelUp(4);
  assert.equal(state.pendingLevelUpgrades, 2);

  // Прыжок через несколько уровней: награды за все чётные уровни.
  state.player.level = 8;
  levelUp(8);
  assert.equal(state.pendingLevelUpgrades, 4);

  const classic = {
    mode: 'classic',
    player: { level: 4 },
    pendingLevelUpgrades: 0,
    _lastKnownLevel: 1,
    ui: { pulseLevel() {} },
  };
  Game.prototype.onLevelUp.call(classic, 4);
  assert.equal(classic.pendingLevelUpgrades, 0, 'Classic не меняет систему уровней');
});

test('Endless: Player.gainXp через onLevelUp ставит улучшение на 2-м уровне', () => {
  const p = new Player('archer', 500, 600, 'endless');
  const state = {
    mode: 'endless',
    player: p,
    pendingLevelUpgrades: 0,
    _lastKnownLevel: 1,
    ui: { pulseLevel() {} },
  };
  const game = makeGame({
    player: p,
    onLevelUp: Game.prototype.onLevelUp.bind(state),
  });
  p.gainXp(GAME.xpBase, game);
  assert.equal(p.level, 2);
  assert.equal(state.pendingLevelUpgrades, 1);
});

test('Endless: пул добавляет повторяемые улучшения, а уникальные не повторяются', () => {
  for (const classId of ['archer', 'swordsman']) {
    const p = new Player(classId, 500, 600, 'endless');
    const pool = createUpgradePool(p);
    const ids = pool.map((u) => u.id);
    assert.ok(ids.includes('healing'), 'есть усиление лечения');
    assert.ok(ids.includes('armor'), 'есть защита');
    assert.ok(ids.includes('damage') && ids.includes('speed') && ids.includes('vitality'));
    assert.ok(ids.includes('attackSpeed') && ids.includes('range'));

    // Забираем все уникальные.
    const uniques = pool.filter((u) => u.once);
    for (const u of uniques) applyUpgrade(p, u);
    const uniqueIds = uniques.map((u) => u.id);

    for (let i = 0; i < 60; i++) {
      const choices = rollUpgradeChoices(p, 3);
      assert.equal(choices.length, 3, 'после всех уникальных всё ещё есть 3 варианта');
      const choiceIds = choices.map((u) => u.id);
      assert.equal(new Set(choiceIds).size, 3);
      for (const id of uniqueIds) assert.ok(!choiceIds.includes(id), `уникальное ${id} не повторяется`);
    }
  }
});

test('Endless: повторяемые улучшения масштабируются, но характеристики остаются конечными и ограниченными', () => {
  for (const classId of ['archer', 'swordsman']) {
    const p = new Player(classId, 500, 600, 'endless');
    const pool = createUpgradePool(p);
    const repeatable = pool.filter((u) => !u.once);
    assert.ok(repeatable.length >= 7);

    // 500 применений каждого повторяемого улучшения — экстремальная прокачка.
    for (let i = 0; i < 500; i++) {
      for (const u of repeatable) u.apply(p);
    }
    for (const key of ['maxHp', 'damage', 'speed', 'attackSpeed', 'range', 'projectileSpeed', 'healingPower', 'damageReduction', 'hp']) {
      assert.ok(Number.isFinite(p[key]), `${classId}.${key} должно быть конечным: ${p[key]}`);
    }
    assert.ok(p.damage <= STAT_CAPS.damage + 1e-9);
    assert.ok(p.speed <= STAT_CAPS.speed + 1e-9);
    assert.ok(p.attackSpeed <= STAT_CAPS.attackSpeed + 1e-9);
    assert.ok(p.maxHp <= STAT_CAPS.maxHp + 1e-9);
    assert.ok(p.healingPower <= STAT_CAPS.healingPower + 1e-9);
    assert.ok(p.damageReduction <= STAT_CAPS.damageReduction + 1e-9);
    if (classId === 'archer') assert.ok(p.range <= STAT_CAPS.archerRange + 1e-9);
    else {
      assert.ok(p.range <= STAT_CAPS.swordsmanRange + 1e-9);
      assert.ok(p.arc <= STAT_CAPS.arc + 1e-9);
    }

    // Даже после экстремальной прокачки список улучшений не пустой.
    for (let i = 0; i < 20; i++) {
      const choices = rollUpgradeChoices(p, 3);
      assert.equal(choices.length, 3);
    }
  }
});

test('Endless: масштабирование волн плавное и ограничено на очень высоких волнах', () => {
  const w10 = WAVES[9];
  const w11 = getEndlessWave(11);
  const w12 = getEndlessWave(12);
  assert.ok(w11.hpMul > w10.hpMul);
  assert.ok(w11.hpMul < w10.hpMul * 1.25, 'волна 11 не должна быть чрезмерно сильной');
  assert.ok(w11.dmgMul >= w10.dmgMul);
  assert.ok(w11.dmgMul < w10.dmgMul * 1.15);
  assert.ok(w12.hpMul >= w11.hpMul);
  assert.ok(w12.dmgMul >= w11.dmgMul);

  let prevHp = 0;
  for (let n = 11; n <= 80; n++) {
    const def = getEndlessWave(n);
    assert.equal(def.wave, n);
    assert.ok(def.hpMul >= prevHp, `hpMul не падает на волне ${n}`);
    prevHp = def.hpMul;
    assert.ok(def.maxAlive > 0 && def.maxAlive <= ENDLESS_LIMITS.maxAlive);
    assert.ok(def.ground + def.flyer > 0 || def.boss, `волна ${n} кого-то спавнит`);
  }

  // Боссы каждые 5 волн, особо сложный — каждые 10.
  for (let n = 11; n <= 100; n++) {
    const def = getEndlessWave(n);
    if (n % 10 === 0) {
      assert.equal(def.boss, BOSS_IDS.chaoslord, `волна ${n}`);
      assert.ok(def.bossHpMul > 0 && Number.isFinite(def.bossHpMul));
    } else if (n % 5 === 0) {
      assert.equal(def.boss, BOSS_IDS.butcher, `волна ${n}`);
    } else {
      assert.equal(def.boss, undefined, `волна ${n}`);
    }
  }

  // Очень высокие волны: значения конечны и упираются в лимиты.
  for (const n of [500, 5000, 100000, 10000000]) {
    const def = getEndlessWave(n);
    assert.ok(Number.isFinite(def.hpMul) && def.hpMul <= ENDLESS_LIMITS.maxHpMul);
    assert.ok(Number.isFinite(def.dmgMul) && def.dmgMul <= ENDLESS_LIMITS.maxDmgMul);
    assert.ok(Number.isFinite(def.speedMul) && def.speedMul <= ENDLESS_LIMITS.maxSpeedMul);
    assert.ok(Number.isFinite(def.xpMul) && def.xpMul <= ENDLESS_LIMITS.maxXpMul);
    assert.ok(Number.isFinite(def.bossHpMul) && def.bossHpMul <= ENDLESS_LIMITS.maxBossHpMul);
    assert.ok(def.maxAlive <= ENDLESS_LIMITS.maxAlive);
    assert.ok(Number.isFinite(def.interval) && def.interval > 0);
  }
});

test('Endless: контролируемая очередь появления и лимит активных врагов на высокой волне', () => {
  const alive = [];
  const game = {
    enemies: alive,
    spawnEnemy(kind, def) {
      alive.push({ kind, dead: false, wave: def.wave });
    },
    spawnBoss() {},
  };
  const wm = new WaveManager(game);
  const def = wm.startWave(1001, true);
  assert.ok(def.maxAlive <= ENDLESS_LIMITS.maxAlive);
  for (let i = 0; i < 60 * 60; i++) wm.update(DT, game);
  assert.equal(alive.length, def.maxAlive, 'живых не больше лимита волны');
  assert.ok(wm.queue.ground + wm.queue.flyer > 0, 'остальные враги ждут в очереди');
});

test('Endless: информация о предстоящем боссе', () => {
  assert.deepEqual(
    { wave: getUpcomingBoss(9, 'endless').wave, bossId: getUpcomingBoss(9, 'endless').bossId },
    { wave: 10, bossId: BOSS_IDS.chaoslord }
  );
  assert.deepEqual(
    { wave: getUpcomingBoss(10, 'endless').wave, bossId: getUpcomingBoss(10, 'endless').bossId },
    { wave: 15, bossId: BOSS_IDS.butcher }
  );
  assert.equal(getUpcomingBoss(20, 'endless').wave, 25);
  assert.equal(getUpcomingBoss(5, 'classic').wave, 10);
  assert.equal(getUpcomingBoss(10, 'classic'), null);
});

test('Рекорды Classic и Endless хранятся раздельно и обновляются по максимумам', () => {
  assert.notEqual(CLASSIC_RECORDS_KEY, ENDLESS_RECORDS_KEY);
  const storage = makeStorage();

  saveClassicRecords({ victories: 2, bestTime: 123.4 }, storage);
  saveEndlessRecords({ maxWave: 17, maxLevel: 9, maxTime: 400, maxKills: 250 }, storage);

  assert.deepEqual(loadClassicRecords(storage), { victories: 2, bestTime: 123.4 });
  assert.deepEqual(loadEndlessRecords(storage), { maxWave: 17, maxLevel: 9, maxTime: 400, maxKills: 250 });

  // Обновление Endless не трогает Classic.
  const res = updateEndlessRecords(loadEndlessRecords(storage), {
    wave: 15,
    level: 12,
    time: 350,
    kills: 300,
  });
  assert.deepEqual(res.records, { maxWave: 17, maxLevel: 12, maxTime: 400, maxKills: 300 });
  assert.equal(res.newRecords.maxWave, false);
  assert.equal(res.newRecords.maxLevel, true);
  assert.equal(res.newRecords.maxTime, false);
  assert.equal(res.newRecords.maxKills, true);
  saveEndlessRecords(res.records, storage);
  assert.deepEqual(loadClassicRecords(storage), { victories: 2, bestTime: 123.4 });
  assert.deepEqual(loadEndlessRecords(storage), { maxWave: 17, maxLevel: 12, maxTime: 400, maxKills: 300 });

  // Битые/некорректные данные не ломают загрузку.
  storage.setItem(ENDLESS_RECORDS_KEY, '{not json');
  assert.deepEqual(loadEndlessRecords(storage), { maxWave: 0, maxLevel: 0, maxTime: 0, maxKills: 0 });
  storage.setItem(ENDLESS_RECORDS_KEY, JSON.stringify({ maxWave: Infinity, maxLevel: -5, maxTime: 'x', maxKills: 3.7 }));
  assert.deepEqual(loadEndlessRecords(storage), { maxWave: 0, maxLevel: 0, maxTime: 0, maxKills: 3 });
});

test('Classic Mode не изменился: пул, волны и условия победы', () => {
  const p = new Player('archer', 500, 600);
  assert.equal(p.mode, 'classic');
  assert.deepEqual(
    createUpgradePool(p).map((u) => u.id),
    ['damage', 'speed', 'vitality', 'attackSpeed', 'range', 'pierce', 'doubleShot']
  );
  assert.equal(WAVES.length, 10);
  assert.equal(rollUpgradeChoices(p, 10).length, 7);
  assert.equal(getUpcomingBoss(1, 'classic').wave, 5);
});
