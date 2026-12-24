// Тесты конфигурации, данных волн (1–15, боссы, масштабирование) и WaveManager.

import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME, WORLD, BOUNDS, BOSS_IDS } from '../public/js/game/config.js';
import {
  WAVES,
  FINAL_WAVE,
  WaveManager,
  getWaveLabel,
  getWaveBannerTitles,
} from '../public/js/game/waves.js';

const DT = 1 / 60;

function simulateWave(n, maxSeconds = 240) {
  const spawned = [];
  const game = {
    enemies: [],
    spawnEnemy(kind, def) {
      spawned.push({ type: 'enemy', kind, wave: def.wave, hpMul: def.hpMul, dmgMul: def.dmgMul });
    },
    spawnBoss(bossId, def) {
      spawned.push({ type: 'boss', bossId, wave: def.wave, dmgMul: def.dmgMul });
    },
  };
  const wm = new WaveManager(game);
  wm.startWave(n);
  let t = 0;
  while (wm.hasPendingSpawns() && t < maxSeconds) {
    wm.update(DT, game);
    t += DT;
  }
  return { wm, spawned, game, t };
}

test('конфигурация игры: мир, границы и ключевые константы', () => {
  assert.equal(WORLD.w, 1800);
  assert.equal(WORLD.h, 1350);
  assert.equal(WORLD.pad, 78);
  assert.deepEqual(BOUNDS, { minX: 78, maxX: 1722, minY: 78, maxY: 1272 });

  assert.equal(GAME.totalWaves, 15);
  assert.deepEqual(GAME.upgradeWaves, [2, 4, 6, 8, 10, 12, 14]);
  assert.equal(GAME.upgradeChoices, 3);
  assert.equal(GAME.xpBase, 55);
  assert.equal(GAME.xpStep, 38);
  assert.equal(GAME.playerHitIFrames, 0.55);
  assert.equal(GAME.minZoom, 0.72);
  assert.equal(GAME.maxZoom, 1.6);
  assert.equal(GAME.levelUpHeal, 9);
  assert.equal(GAME.levelUpMaxHp, 9);

  assert.deepEqual(BOSS_IDS, { butcher: 'butcher', weaver: 'weaver', chaoslord: 'chaoslord' });
});

test('WAVES: ровно 15 волн, нумерация и обязательные поля', () => {
  assert.equal(WAVES.length, 15);
  assert.equal(FINAL_WAVE, 15);
  assert.equal(GAME.totalWaves, WAVES.length);
  WAVES.forEach((w, i) => {
    assert.equal(w.wave, i + 1);
    assert.equal(typeof w.title, 'string');
    assert.equal(typeof w.subtitle, 'string');
    for (const kind of ['ground', 'flyer', 'runner', 'brute', 'caster', 'support', 'elite']) {
      assert.ok(Number.isInteger(w[kind]) && w[kind] >= 0, `волна ${w.wave}: ${kind}`);
    }
    const total = w.ground + w.flyer + w.runner + w.brute + w.caster + w.support + w.elite;
    assert.ok(total > 0 || w.boss, `волна ${w.wave} должна кого-то спавнить`);
    assert.ok(w.interval > 0);
    assert.ok(w.maxAlive > 0);
    assert.ok(w.hpMul > 0 && w.dmgMul > 0 && w.speedMul > 0);
  });
});

test('WAVES: состав врагов по волнам (все типы)', () => {
  const expected = [
    { wave: 1, ground: 12, flyer: 0, runner: 0, brute: 0, caster: 0, support: 0, elite: 0 },
    { wave: 2, ground: 12, flyer: 5, runner: 0, brute: 0, caster: 0, support: 0, elite: 0 },
    { wave: 3, ground: 14, flyer: 6, runner: 4, brute: 0, caster: 0, support: 0, elite: 0 },
    { wave: 4, ground: 18, flyer: 7, runner: 5, brute: 3, caster: 0, support: 0, elite: 0 },
    { wave: 5, ground: 6, flyer: 0, runner: 0, brute: 0, caster: 0, support: 0, elite: 0 },
    { wave: 6, ground: 20, flyer: 8, runner: 6, brute: 4, caster: 3, support: 0, elite: 0 },
    { wave: 7, ground: 22, flyer: 10, runner: 7, brute: 5, caster: 4, support: 2, elite: 0 },
    { wave: 8, ground: 24, flyer: 11, runner: 8, brute: 6, caster: 5, support: 2, elite: 1 },
    { wave: 9, ground: 26, flyer: 12, runner: 10, brute: 7, caster: 6, support: 3, elite: 2 },
    { wave: 10, ground: 4, flyer: 2, runner: 0, brute: 0, caster: 2, support: 0, elite: 0 },
    { wave: 11, ground: 28, flyer: 13, runner: 12, brute: 9, caster: 7, support: 4, elite: 2 },
    { wave: 12, ground: 30, flyer: 14, runner: 14, brute: 10, caster: 8, support: 4, elite: 3 },
    { wave: 13, ground: 32, flyer: 15, runner: 16, brute: 12, caster: 9, support: 5, elite: 4 },
    { wave: 14, ground: 34, flyer: 16, runner: 18, brute: 14, caster: 10, support: 5, elite: 5 },
    { wave: 15, ground: 0, flyer: 0, runner: 0, brute: 0, caster: 0, support: 2, elite: 0 },
  ];
  for (const e of expected) {
    const w = WAVES[e.wave - 1];
    for (const kind of ['ground', 'flyer', 'runner', 'brute', 'caster', 'support', 'elite']) {
      assert.equal(w[kind], e[kind], `волна ${e.wave}: ${kind}`);
    }
  }
  // Летающие враги появляются со 2-й волны, новые типы — постепенно.
  assert.equal(WAVES[0].flyer, 0);
  for (const wave of [2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
    assert.ok(WAVES[wave - 1].flyer > 0, `волна ${wave}: летающие`);
  }
  assert.ok(WAVES[2].runner > 0, 'гончие со 2-й волны (индекс 2 = волна 3)');
  assert.ok(WAVES[3].brute > 0, 'громилы с волны 4');
  assert.ok(WAVES[5].caster > 0, 'культисты с волны 6');
  assert.ok(WAVES[6].support > 0, 'глашатаи с волны 7');
  assert.ok(WAVES[7].elite > 0, 'элита с волны 8');
});

test('WAVES: боссы — Мясник на 5-й, Ткач на 10-й, Владыка Хаоса на 15-й', () => {
  assert.equal(WAVES[4].boss, BOSS_IDS.butcher);
  assert.equal(WAVES[9].boss, BOSS_IDS.weaver);
  assert.equal(WAVES[14].boss, BOSS_IDS.chaoslord);
  for (let i = 0; i < WAVES.length; i++) {
    if (i !== 4 && i !== 9 && i !== 14) assert.equal(WAVES[i].boss, undefined, `волна ${i + 1} без босса`);
  }
  for (const i of [4, 9, 14]) assert.ok(WAVES[i].bossDelay > 0, `волна ${i + 1}: bossDelay`);
  // Финальная волна — Владыка Хаоса со свитой из двух глашатаев.
  assert.equal(WAVES[14].ground + WAVES[14].flyer + WAVES[14].runner + WAVES[14].brute + WAVES[14].caster + WAVES[14].elite, 0);
  assert.equal(WAVES[14].support, 2);
  assert.equal(WAVES[14].finalBoss, true);
  assert.ok(WAVES[14].bossHpMul > 1, 'финальный босс усилен');
});

test('WAVES: сложность растёт от волны к волне', () => {
  const hp = WAVES.map((w) => w.hpMul);
  const dmg = WAVES.map((w) => w.dmgMul);
  const speed = WAVES.map((w) => w.speedMul);

  for (let i = 1; i < hp.length; i++) {
    assert.ok(hp[i] > hp[i - 1], `hpMul волны ${i + 1} должен быть больше предыдущего`);
  }
  for (let i = 1; i < dmg.length; i++) {
    assert.ok(dmg[i] >= dmg[i - 1], `dmgMul волны ${i + 1} не должен падать`);
  }
  assert.equal(WAVES[14].hpMul, 6.4);
  assert.equal(WAVES[14].dmgMul, 2.35);
  for (let i = 1; i < speed.length; i++) {
    assert.ok(speed[i] >= speed[i - 1], `speedMul волны ${i + 1} не должен падать`);
  }
  assert.equal(WAVES[0].hpMul, 1);
  assert.equal(WAVES[0].dmgMul, 1);
  assert.ok(WAVES[13].hpMul > WAVES[12].hpMul);
});

test('getWaveLabel и getWaveBannerTitles', () => {
  assert.equal(getWaveLabel(1), 'Волна 1');
  assert.equal(getWaveLabel(3), 'Волна 3');
  assert.equal(getWaveLabel(5), 'Волна 5 · Босс');
  assert.equal(getWaveLabel(10), 'Волна 10 · Босс');
  assert.equal(getWaveLabel(15), 'Волна 15 · Босс');
  assert.equal(getWaveLabel(42), 'Волна 42');

  assert.deepEqual(getWaveBannerTitles(WAVES[4]), {
    title: 'МИНИ-БОСС',
    subtitle: 'Мясник Бездны выходит на арену',
  });
  assert.deepEqual(getWaveBannerTitles(WAVES[9]), {
    title: 'ТКАЧ БЕЗДНЫ',
    subtitle: 'Нити Хаоса плетут смерть',
  });
  assert.deepEqual(getWaveBannerTitles(WAVES[14]), {
    title: 'АБСОЛЮТНЫЙ ВЛАДЫКА',
    subtitle: 'Финал: Хаос обнажает истинное лицо',
  });
  assert.deepEqual(getWaveBannerTitles(WAVES[0]), {
    title: 'ВОЛНА 1',
    subtitle: WAVES[0].subtitle,
  });
});

test('WaveManager.startWave: инициализация очереди, босса и общего числа врагов', () => {
  const wm = new WaveManager({});
  const def = wm.startWave(3);
  assert.equal(def, WAVES[2]);
  assert.equal(wm.wave, 3);
  assert.equal(wm.phase, 'active');
  assert.deepEqual(wm.queue, { ground: 14, flyer: 6, runner: 4, brute: 0, caster: 0, support: 0, elite: 0 });
  assert.equal(wm.totalToSpawn, 24);
  assert.equal(wm.bossSpawned, true, 'на обычной волне босса нет');
  assert.equal(wm.hasPendingSpawns(), true);
  assert.equal(wm.pendingCount(), 24);

  wm.startWave(5);
  assert.equal(wm.bossSpawned, false);
  assert.equal(wm.totalToSpawn, 6 + 0 + 1);
  assert.equal(wm.pendingCount(), 7);

  assert.throws(() => wm.startWave(16), /Unknown wave/);
  assert.throws(() => wm.startWave(0), /Unknown wave/);
});

test('WaveManager: обычная волна спавнит ровно всех врагов из состава волны', () => {
  for (const n of [1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14]) {
    const { wm, spawned, t } = simulateWave(n);
    const def = WAVES[n - 1];
    for (const kind of ['ground', 'flyer', 'runner', 'brute', 'caster', 'support', 'elite']) {
      assert.equal(wm.queue[kind], 0, `волна ${n}: очередь ${kind}`);
      assert.equal(
        spawned.filter((s) => s.type === 'enemy' && s.kind === kind).length,
        def[kind],
        `волна ${n}: ${kind}`
      );
    }
    const total = def.ground + def.flyer + def.runner + def.brute + def.caster + def.support + def.elite;
    assert.equal(spawned.length, total);
    assert.equal(spawned.some((s) => s.type === 'boss'), false);
    assert.equal(wm.hasPendingSpawns(), false);
    assert.ok(t < 240, `волна ${n} должна успеть заспавниться`);
    assert.equal(wm.remaining({ enemies: [] }), 0);
  }
});

test('WaveManager: на волнах 5, 10 и 15 после задержки появляется босс', () => {
  const w5 = simulateWave(5);
  const bosses5 = w5.spawned.filter((s) => s.type === 'boss');
  assert.equal(bosses5.length, 1);
  assert.equal(bosses5[0].bossId, 'butcher');
  assert.equal(w5.spawned.filter((s) => s.kind === 'ground').length, 6);

  const w10 = simulateWave(10);
  const bosses10 = w10.spawned.filter((s) => s.type === 'boss');
  assert.equal(bosses10.length, 1);
  assert.equal(bosses10[0].bossId, 'weaver');
  assert.equal(bosses10[0].dmgMul, WAVES[9].dmgMul);
  const w10Enemies = w10.spawned.filter((s) => s.type === 'enemy');
  assert.equal(w10Enemies.length, 4 + 2 + 2);

  const w15 = simulateWave(15);
  const bosses15 = w15.spawned.filter((s) => s.type === 'boss');
  assert.equal(bosses15.length, 1);
  assert.equal(bosses15[0].bossId, 'chaoslord');
  assert.equal(bosses15[0].dmgMul, WAVES[14].dmgMul);
  const w15Enemies = w15.spawned.filter((s) => s.type === 'enemy');
  assert.equal(w15Enemies.length, 2);
  assert.ok(w15Enemies.every((s) => s.kind === 'support'));
});

test('WaveManager: босс не спавнится раньше bossDelay', () => {
  const spawned = [];
  const game = {
    enemies: [],
    spawnEnemy: () => {},
    spawnBoss: (id) => spawned.push(id),
  };
  const wm = new WaveManager(game);
  wm.startWave(5); // bossDelay = 1.1 c
  wm.update(0.5, game);
  assert.equal(spawned.length, 0);
  wm.update(0.5, game); // 1.0 < 1.1
  assert.equal(spawned.length, 0);
  wm.update(0.15, game); // 1.15 >= 1.1
  assert.deepEqual(spawned, ['butcher']);
  assert.equal(wm.bossSpawned, true);
});

test('WaveManager: лимит одновременно живых врагов соблюдается', () => {
  const alive = [];
  const game = {
    enemies: alive,
    spawnEnemy(kind) {
      alive.push({ kind, dead: false });
    },
    spawnBoss() {},
  };
  const wm = new WaveManager(game);
  wm.startWave(1); // maxAlive = 8
  for (let i = 0; i < 60 * 12; i++) wm.update(DT, game);
  assert.equal(alive.length, 8, 'не больше maxAlive живых врагов');
  assert.ok(wm.queue.ground + wm.queue.flyer > 0, 'оставшиеся враги ждут своей очереди');

  // Убиваем часть — спавн продолжается.
  alive.splice(0, 4);
  for (let i = 0; i < 60 * 6; i++) wm.update(DT, game);
  assert.equal(alive.length, 8);
});

test('WaveManager: stop() и reset() очищают состояние', () => {
  const wm = new WaveManager({});
  wm.startWave(4);
  wm.stop();
  assert.equal(wm.phase, 'idle');
  assert.deepEqual(wm.queue, { ground: 0, flyer: 0, runner: 0, brute: 0, caster: 0, support: 0, elite: 0 });
  // В idle update ничего не делает.
  let spawned = false;
  wm.update(10, { spawnEnemy: () => (spawned = true), spawnBoss: () => (spawned = true) });
  assert.equal(spawned, false);

  wm.reset();
  assert.equal(wm.wave, 0);
  assert.equal(wm.def, null);
  assert.equal(wm.phase, 'idle');
  assert.deepEqual(wm.queue, { ground: 0, flyer: 0, runner: 0, brute: 0, caster: 0, support: 0, elite: 0 });
  assert.equal(wm.killedInWave, 0);
  // В idle update ничего не делает.
  let spawned2 = false;
  wm.update(10, { spawnEnemy: () => (spawned2 = true), spawnBoss: () => (spawned2 = true) });
  assert.equal(spawned2, false);
});
