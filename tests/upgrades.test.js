// Тесты улучшений: пул, уникальные предложения, разовые улучшения,
// применение эффектов и сводка.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createUpgradePool,
  rollUpgradeChoices,
  applyUpgrade,
  getUpgradeSummary,
} from '../public/js/game/upgrades.js';
import { Player } from '../public/js/entities/player.js';
import { makeGame } from './_helpers.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

function take(player, id) {
  const up = createUpgradePool(player).find((u) => u.id === id);
  assert.ok(up, `улучшение ${id} должно быть в пуле`);
  applyUpgrade(player, up);
  return up;
}

test('пул улучшений лучника: 4 общих + дальность + 2 уникальных', () => {
  const p = new Player('archer', 500, 600);
  const pool = createUpgradePool(p);
  assert.deepEqual(
    pool.map((u) => u.id),
    ['damage', 'speed', 'vitality', 'attackSpeed', 'range', 'pierce', 'doubleShot']
  );
  for (const u of pool) {
    assert.ok(u.title.length > 0 && u.desc.length > 0 && u.icon.length > 0);
    assert.equal(typeof u.apply, 'function');
  }
  const signatures = pool.filter((u) => u.signature).map((u) => u.id);
  assert.deepEqual(signatures, ['pierce', 'doubleShot']);
  for (const id of ['pierce', 'doubleShot']) {
    const u = pool.find((x) => x.id === id);
    assert.equal(u.once, true);
    assert.equal(u.tag, 'Уникальное');
  }
  // Общие категории не одноразовые.
  for (const id of ['damage', 'speed', 'vitality', 'attackSpeed', 'range']) {
    assert.notEqual(pool.find((x) => x.id === id).once, true);
  }
});

test('пул улучшений мечника: 4 общих + дальность + 2 уникальных', () => {
  const p = new Player('swordsman', 500, 600);
  const pool = createUpgradePool(p);
  assert.deepEqual(
    pool.map((u) => u.id),
    ['damage', 'speed', 'vitality', 'attackSpeed', 'range', 'bloodlust', 'crushing']
  );
  const signatures = pool.filter((u) => u.signature).map((u) => u.id);
  assert.deepEqual(signatures, ['bloodlust', 'crushing']);
  for (const id of ['bloodlust', 'crushing']) {
    assert.equal(pool.find((x) => x.id === id).once, true);
  }
  const blood = pool.find((u) => u.id === 'bloodlust');
  assert.match(blood.desc, /4 здоровья/);
  assert.match(blood.title, /Жажда крови/);
});

test('названия и описания общих улучшений различаются по классам', () => {
  const a = createUpgradePool(new Player('archer', 500, 600));
  const s = createUpgradePool(new Player('swordsman', 500, 600));
  for (const id of ['damage', 'speed', 'vitality', 'attackSpeed', 'range']) {
    const ua = a.find((u) => u.id === id);
    const us = s.find((u) => u.id === id);
    assert.notEqual(ua.title, us.title, `название ${id} должно отличаться у классов`);
    assert.notEqual(ua.desc, us.desc, `описание ${id} должно отличаться у классов`);
  }
});

test('эффекты общих улучшений', () => {
  // Урон +20%
  let p = new Player('archer', 500, 600);
  take(p, 'damage');
  close(p.damage, 24 * 1.2);
  assert.equal(p.upgradeStacks.damage, 1);
  assert.deepEqual(p.taken, ['damage']);
  // Повторное взятие суммируется.
  take(p, 'damage');
  close(p.damage, 24 * 1.2 * 1.2);
  assert.equal(p.upgradeStacks.damage, 2);

  // Скорость +10%
  p = new Player('swordsman', 500, 600);
  take(p, 'speed');
  close(p.speed, 230 * 1.1);

  // Здоровье +26 и лечение на 26
  p = new Player('archer', 500, 600);
  p.hp = 60;
  take(p, 'vitality');
  assert.equal(p.maxHp, 146);
  assert.equal(p.hp, 86);

  // Скорость атаки +15%
  p = new Player('archer', 500, 600);
  take(p, 'attackSpeed');
  close(p.attackSpeed, 2.7 * 1.15);
});

test('уникальные и классовые улучшения: дальность', () => {
  // Лучник: дальность +18%, скорость стрел +8%
  let p = new Player('archer', 500, 600);
  take(p, 'range');
  close(p.range, 640 * 1.18);
  close(p.projectileSpeed, 900 * 1.08);

  // Мечник: радиус +15%, сектор +12%
  p = new Player('swordsman', 500, 600);
  take(p, 'range');
  close(p.range, 124 * 1.15);
  close(p.arc, ((130 * 1.12) * Math.PI) / 180);

  // Сектор мечника ограничен 200°
  for (let i = 0; i < 20; i++) take(p, 'range');
  close(p.arc, (200 * Math.PI) / 180, 1e-9);
});

test('уникальные улучшения лучника: Пробивная стрела и Двойной залп', () => {
  const p = new Player('archer', 500, 600);
  assert.equal(p.pierce, 0);
  assert.equal(p.projectiles, 1);

  take(p, 'pierce');
  assert.equal(p.pierce, 2);
  assert.equal(p.upgradeStacks.pierce, 1);

  take(p, 'doubleShot');
  assert.equal(p.projectiles, 2);
  assert.equal(p.upgradeStacks.doubleShot, 1);
});

test('уникальные улучшения мечника: Жажда крови и Сокрушающий удар', () => {
  const p = new Player('swordsman', 500, 600);
  // Базовое восстановление 2 HP за убийство, «Жажда крови» добавляет +4 (итого 6).
  assert.equal(p.lifesteal, 2);
  take(p, 'bloodlust');
  assert.equal(p.lifesteal, 6);
  assert.equal(p.upgradeStacks.bloodlust, 1);

  assert.equal(p.stunOnHit, 0);
  assert.equal(p.knockbackMul, 1);
  assert.equal(p.hasShockwave, false);
  take(p, 'crushing');
  assert.equal(p.stunOnHit, 0.7);
  assert.equal(p.knockbackMul, 1.5);
  assert.equal(p.hasShockwave, true);
  assert.equal(p.upgradeStacks.crushing, 1);
});

test('rollUpgradeChoices: на первом этапе уникальные улучшения предлагаются всегда', () => {
  for (const classId of ['archer', 'swordsman']) {
    const expected = classId === 'archer' ? ['pierce', 'doubleShot'] : ['bloodlust', 'crushing'];
    // Разные ГПСЧ, включая крайние значения.
    const rngs = [Math.random, () => 0, () => 0.999, () => 0.5];
    for (const rng of rngs) {
      for (let i = 0; i < 30; i++) {
        const p = new Player(classId, 500, 600);
        const choices = rollUpgradeChoices(p, 3, rng);
        assert.equal(choices.length, 3);
        const ids = choices.map((u) => u.id);
        assert.equal(new Set(ids).size, 3, 'варианты не должны повторяться');
        for (const sig of expected) assert.ok(ids.includes(sig), `${classId}: нет ${sig} в ${ids}`);
        const others = ids.filter((id) => !expected.includes(id));
        assert.equal(others.length, 1);
        assert.ok(!['pierce', 'doubleShot', 'bloodlust', 'crushing'].includes(others[0]));
      }
    }
  }
});

test('rollUpgradeChoices: взятые одноразовые улучшения больше не выпадают', () => {
  const p = new Player('archer', 500, 600);
  take(p, 'pierce');

  for (let i = 0; i < 40; i++) {
    const choices = rollUpgradeChoices(p, 3);
    const ids = choices.map((u) => u.id);
    assert.equal(ids.length, 3);
    assert.equal(new Set(ids).size, 3);
    assert.ok(!ids.includes('pierce'), 'взятая «Пробивная стрела» не должна выпадать снова');
  }
  // doubleShot ещё не взят — он остаётся в пуле (6 доступных, выбирается 3).
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    for (const u of rollUpgradeChoices(p, 3, () => (i * 7919) % 1000 / 1000)) seen.add(u.id);
  }
  assert.ok(seen.has('doubleShot'));
  assert.ok(!seen.has('pierce'));
});

test('rollUpgradeChoices: после первого этапа уникальные не навязываются, но остаются в пуле', () => {
  const p = new Player('swordsman', 500, 600);
  // Имитируем, что игрок уже брал улучшения, но не уникальные.
  p.upgradeStacks.damage = 1;
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const ids = rollUpgradeChoices(p, 3, () => ((i * 37) % 101) / 101).map((u) => u.id);
    assert.equal(ids.length, 3);
    assert.equal(new Set(ids).size, 3);
    for (const id of ids) seen.add(id);
  }
  assert.ok(seen.has('bloodlust'));
  assert.ok(seen.has('crushing'));
  assert.ok(seen.has('damage'));
});

test('rollUpgradeChoices: если взяты оба уникальных, выбираются только классические', () => {
  const p = new Player('archer', 500, 600);
  take(p, 'pierce');
  take(p, 'doubleShot');
  for (let i = 0; i < 20; i++) {
    const ids = rollUpgradeChoices(p, 3).map((u) => u.id);
    assert.equal(ids.length, 3);
    for (const id of ids) assert.ok(!['pierce', 'doubleShot'].includes(id));
  }
});

test('rollUpgradeChoices: count меньше/больше доступного', () => {
  const p = new Player('archer', 500, 600);
  assert.equal(rollUpgradeChoices(p, 1).length, 1);
  assert.equal(rollUpgradeChoices(p, 10).length, 7);
  take(p, 'pierce');
  take(p, 'doubleShot');
  assert.equal(rollUpgradeChoices(p, 10).length, 5);
});

test('applyUpgrade: защита от некорректного улучшения', () => {
  const p = new Player('archer', 500, 600);
  assert.throws(() => applyUpgrade(p, null), /Invalid upgrade/);
  assert.throws(() => applyUpgrade(p, { id: 'x' }), /Invalid upgrade/);
});

test('getUpgradeSummary: подписи и количество стаков', () => {
  const p = new Player('swordsman', 500, 600);
  assert.deepEqual(getUpgradeSummary(p), []);
  take(p, 'damage');
  take(p, 'bloodlust');
  take(p, 'damage');
  take(p, 'crushing');
  assert.deepEqual(getUpgradeSummary(p), [
    { id: 'damage', label: 'Урон', count: 2 },
    { id: 'bloodlust', label: 'Жажда крови', count: 1 },
    { id: 'crushing', label: 'Сокрушающий удар', count: 1 },
  ]);
});

test('Player.applyUpgrade: улучшение применяется через игровой метод', () => {
  const p = new Player('archer', 500, 600);
  const game = makeGame({ player: p });
  const up = createUpgradePool(p).find((u) => u.id === 'vitality');
  p.applyUpgrade(up, game);
  assert.equal(p.maxHp, 146);
  assert.equal(p.hp, 146, 'лечение на 26 поднимает здоровье до нового максимума');
  assert.deepEqual(game.appliedUpgrades, ['vitality']);
});
