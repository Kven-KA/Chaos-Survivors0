// Тесты конфигурации, данных волн (1–10, боссы, масштабирование) и WaveManager.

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

  assert.equal(GAME.totalWaves, 10);
  assert.deepEqual(GAME.upgradeWaves, [2, 4, 6, 8]);
  assert.equal(GAME.upgradeChoices, 3);
  assert.equal(GAME.xpBase, 55);
  assert.equal(GAME.xpStep, 38);
  assert.equal(GAME.playerHitIFrames, 0.55);
  assert.equal(GAME.minZoom, 0.72);
  assert.equal(GAME.maxZoom, 1.6);
  assert.equal(GAME.levelUpHeal, 9);
  assert.equal(GAME.levelUpMaxHp, 9);

  assert.deepEqual(BOSS_IDS, { butcher: 'butcher', chaoslord: 'chaoslord' });
});

test('WAVES: ровно 10 волн, нумерация и обязательные поля', () => {
  assert.equal(WAVES.length, 10);
  assert.equal(FINAL_WAVE, 10);
  assert.equal(GAME.totalWaves, WAVES.length);
  WAVES.forEach((w, i) => {
    assert.equal(w.wave, i + 1);
    assert.equal(typeof w.title, 'string');
    assert.equal(typeof w.subtitle, 'string');
    assert.ok(w.ground >= 0 && Number.isInteger(w.ground));
    assert.ok(w.flyer >= 0 && Number.isInteger(w.flyer));
    assert.ok(w.ground + w.flyer > 0 || w.boss, `волна ${w.wave} должна кого-то спавнить`);
    assert.ok(w.interval > 0);
    assert.ok(w.maxAlive > 0);
    assert.ok(w.hpMul > 0 && w.dmgMul > 0 && w.speedMul > 0);
  });
});

test('WAVES: состав врагов по волнам (наземные и летающие)', () => {
  const expected = [
    { wave: 1, ground: 12, flyer: 0 },
    { wave: 2, ground: 12, flyer: 5 },
    { wave: 3, ground: 16, flyer: 7 },
    { wave: 4, ground: 20, flyer: 8 },
    { wave: 5, ground: 6, flyer: 0 },
    { wave: 6, ground: 24, flyer: 10 },
    { wave: 7, ground: 28, flyer: 13 },
    { wave: 8, ground: 32, flyer: 14 },
    { wave: 9, ground: 36, flyer: 16 },
    { wave: 10, ground: 0, flyer: 0 },
  ];
  for (const e of expected) {
    const w = WAVES[e.wave - 1];
    assert.equal(w.ground, e.ground, `волна ${e.wave}: ground`);
    assert.equal(w.flyer, e.flyer, `волна ${e.wave}: flyer`);
  }
  // Летающие враги появляются со 2-й волны и отсутствуют на волнах с боссами без свиты.
  assert.equal(WAVES[0].flyer, 0);
  for (const wave of [2, 3, 4, 6, 7, 8, 9]) assert.ok(WAVES[wave - 1].flyer > 0);
  assert.equal(WAVES[4].flyer, 0);
  assert.equal(WAVES[9].flyer, 0);
});

test('WAVES: боссы — мини-босс на 5-й волне и финальный босс на 10-й', () => {
  assert.equal(WAVES[4].boss, BOSS_IDS.butcher);
  assert.equal(WAVES[9].boss, BOSS_IDS.chaoslord);
  for (let i = 0; i < WAVES.length; i++) {
    if (i !== 4 && i !== 9) assert.equal(WAVES[i].boss, undefined, `волна ${i + 1} без босса`);
  }
  assert.ok(WAVES[4].bossDelay > 0);
  assert.ok(WAVES[9].bossDelay > 0);
  // Финальная волна — только Владыка Хаоса (прислужники призываются его атаками).
  assert.equal(WAVES[9].ground + WAVES[9].flyer, 0);
});

test('WAVES: сложность растёт от волны к волне', () => {
  const hp = WAVES.map((w) => w.hpMul);
  const dmg = WAVES.map((w) => w.dmgMul);
  const speed = WAVES.map((w) => w.speedMul);

  for (let i = 1; i < hp.length; i++) {
    assert.ok(hp[i] > hp[i - 1], `hpMul волны ${i + 1} должен быть больше предыдущего`);
  }
  for (let i = 1; i < 9; i++) {
    assert.ok(dmg[i] >= dmg[i - 1], `dmgMul волны ${i + 1} не должен падать`);
  }
  // Финальный босс компенсирует снижение dmgMul своими атаками и призывом.
  assert.equal(WAVES[9].hpMul, 4.5);
  assert.equal(WAVES[9].dmgMul, 1.6);
  for (let i = 1; i < speed.length; i++) {
    assert.ok(speed[i] >= speed[i - 1], `speedMul волны ${i + 1} не должен падать`);
  }
  assert.equal(WAVES[0].hpMul, 1);
  assert.equal(WAVES[0].dmgMul, 1);
  assert.ok(WAVES[8].hpMul > WAVES[7].hpMul);
});

test('getWaveLabel и getWaveBannerTitles', () => {
  assert.equal(getWaveLabel(1), 'Волна 1');
  assert.equal(getWaveLabel(3), 'Волна 3');
  assert.equal(getWaveLabel(5), 'Волна 5 · Босс');
  assert.equal(getWaveLabel(10), 'Волна 10 · Босс');
  assert.equal(getWaveLabel(42), 'Волна 42');

  assert.deepEqual(getWaveBannerTitles(WAVES[4]), {
    title: 'МИНИ-БОСС',
    subtitle: 'Мясник Бездны выходит на арену',
  });
  assert.deepEqual(getWaveBannerTitles(WAVES[9]), {
    title: 'ВЛАДЫКА ХАОСА',
    subtitle: 'Финальное испытание',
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
  assert.deepEqual(wm.queue, { ground: 16, flyer: 7 });
  assert.equal(wm.totalToSpawn, 23);
  assert.equal(wm.bossSpawned, true, 'на обычной волне босса нет');
  assert.equal(wm.hasPendingSpawns(), true);
  assert.equal(wm.pendingCount(), 23);

  wm.startWave(5);
  assert.equal(wm.bossSpawned, false);
  assert.equal(wm.totalToSpawn, 6 + 0 + 1);
  assert.equal(wm.pendingCount(), 7);

  assert.throws(() => wm.startWave(11), /Unknown wave/);
  assert.throws(() => wm.startWave(0), /Unknown wave/);
});

test('WaveManager: обычная волна спавнит ровно ground + flyer врагов', () => {
  for (const n of [1, 2, 3, 4, 6, 7, 8, 9]) {
    const { wm, spawned, t } = simulateWave(n);
    assert.equal(wm.queue.ground, 0, `волна ${n}`);
    assert.equal(wm.queue.flyer, 0, `волна ${n}`);
    const ground = spawned.filter((s) => s.kind === 'ground').length;
    const flyer = spawned.filter((s) => s.kind === 'flyer').length;
    assert.equal(ground, WAVES[n - 1].ground, `волна ${n}: ground`);
    assert.equal(flyer, WAVES[n - 1].flyer, `волна ${n}: flyer`);
    assert.equal(spawned.length, WAVES[n - 1].ground + WAVES[n - 1].flyer);
    assert.equal(spawned.some((s) => s.type === 'boss'), false);
    assert.equal(wm.hasPendingSpawns(), false);
    assert.ok(t < 240, `волна ${n} должна успеть заспавниться`);
    assert.equal(wm.remaining({ enemies: [] }), 0);
  }
});

test('WaveManager: на волнах 5 и 10 после задержки появляется босс', () => {
  const w5 = simulateWave(5);
  const bosses5 = w5.spawned.filter((s) => s.type === 'boss');
  assert.equal(bosses5.length, 1);
  assert.equal(bosses5[0].bossId, 'butcher');
  assert.equal(w5.spawned.filter((s) => s.kind === 'ground').length, 6);
  assert.equal(w5.spawned.filter((s) => s.kind === 'flyer').length, 0);

  const w10 = simulateWave(10);
  const bosses10 = w10.spawned.filter((s) => s.type === 'boss');
  assert.equal(bosses10.length, 1);
  assert.equal(bosses10[0].bossId, 'chaoslord');
  assert.equal(bosses10[0].dmgMul, WAVES[9].dmgMul);
  assert.equal(w10.spawned.filter((s) => s.type === 'enemy').length, 0);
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
  assert.deepEqual(wm.queue, { ground: 0, flyer: 0 });
  // В idle update ничего не делает.
  let spawned = false;
  wm.update(10, { spawnEnemy: () => (spawned = true), spawnBoss: () => (spawned = true) });
  assert.equal(spawned, false);

  wm.reset();
  assert.equal(wm.wave, 0);
  assert.equal(wm.def, null);
  assert.equal(wm.phase, 'idle');
  assert.deepEqual(wm.queue, { ground: 0, flyer: 0 });
  assert.equal(wm.killedInWave, 0);
  // В idle update ничего не делает.
  let spawned2 = false;
  wm.update(10, { spawnEnemy: () => (spawned2 = true), spawnBoss: () => (spawned2 = true) });
  assert.equal(spawned2, false);
});
