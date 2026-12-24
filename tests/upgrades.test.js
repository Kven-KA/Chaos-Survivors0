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
import { STAT_CAPS } from '../public/js/game/config.js';
import { makeGame } from './_helpers.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

function take(player, id) {
  const up = createUpgradePool(player).find((u) => u.id === id);
  assert.ok(up, `улучшение ${id} должно быть в пуле`);
  applyUpgrade(player, up);
  return up;
}

test('пул улучшений лучника: 8 общих + 3 уникальных/комбинированных', () => {
  const p = new Player('archer', 500, 600);
  const pool = createUpgradePool(p);
  assert.deepEqual(
    pool.map((u) => u.id),
    [
      'damage',
      'speed',
      'vitality',
      'attackSpeed',
      'armor',
      'regen',
      'healing',
      'range',
      'pierce',
      'doubleShot',
      'stormVolley',
    ]
  );
  for (const u of pool) {
    assert.ok(u.title.length > 0 && u.desc.length > 0 && u.icon.length > 0);
    assert.equal(typeof u.apply, 'function');
  }
  const signatures = pool.filter((u) => u.signature).map((u) => u.id);
  assert.deepEqual(signatures, ['pierce', 'doubleShot', 'stormVolley']);
  for (const id of ['pierce', 'doubleShot', 'stormVolley']) {
    const u = pool.find((x) => x.id === id);
    assert.equal(u.once, true);
  }
  assert.equal(pool.find((x) => x.id === 'pierce').tag, 'Уникальное');
  assert.equal(pool.find((x) => x.id === 'doubleShot').tag, 'Уникальное');
  assert.equal(pool.find((x) => x.id === 'stormVolley').tag, 'Комбинированное');
  // Общие категории не одноразовые.
  for (const id of ['damage', 'speed', 'vitality', 'attackSpeed', 'range', 'armor', 'regen', 'healing']) {
    assert.notEqual(pool.find((x) => x.id === id).once, true);
  }
});

test('пул улучшений мечника: 8 общих + 3 уникальных/комбинированных', () => {
  const p = new Player('swordsman', 500, 600);
  const pool = createUpgradePool(p);
  assert.deepEqual(
    pool.map((u) => u.id),
    [
      'damage',
      'speed',
      'vitality',
      'attackSpeed',
      'armor',
      'regen',
      'healing',
      'range',
      'bloodlust',
      'crushing',
      'titanCleave',
    ]
  );
  const signatures = pool.filter((u) => u.signature).map((u) => u.id);
  assert.deepEqual(signatures, ['bloodlust', 'crushing', 'titanCleave']);
  for (const id of ['bloodlust', 'crushing', 'titanCleave']) {
    assert.equal(pool.find((x) => x.id === id).once, true);
  }
  const blood = pool.find((u) => u.id === 'bloodlust');
  assert.match(blood.desc, /4 здоровья/);
  assert.match(blood.title, /Жажда крови/);
});

test('пул улучшений остальных трёх классов: по 8 общих и 3 сигнатурных', () => {
  const expected = {
    guardian: ['bulwark', 'shieldBash', 'fortress'],
    assassin: ['deadlyPrecision', 'shadowDance', 'executioner'],
    support: ['radiantAura', 'sanctuary', 'holyNova'],
  };
  for (const [classId, signatures] of Object.entries(expected)) {
    const pool = createUpgradePool(new Player(classId, 500, 600));
    assert.equal(pool.length, 11, `${classId}: размер пула`);
    assert.deepEqual(
      pool.filter((u) => u.signature).map((u) => u.id),
      signatures,
      `${classId}: сигнатуры`
    );
    for (const u of pool) {
      assert.ok(u.title.length > 0 && u.desc.length > 0 && u.icon.length > 0);
      assert.equal(typeof u.apply, 'function');
    }
  }
});

test('маг: пул сферы — 8 общих, 4 классовых, 3 стихийных и 3 сигнатурных', () => {
  const common = [
    'damage',
    'speed',
    'vitality',
    'attackSpeed',
    'armor',
    'regen',
    'healing',
    'range',
  ];
  const classUpgrades = ['manaWell', 'arcaneConduit', 'sphereExpansion', 'swiftOrbit'];
  const signatures = ['deepReservoir', 'greaterSphere', 'arcaneResonance'];

  const neutral = createUpgradePool(new Player('mage', 500, 600));
  assert.deepEqual(
    neutral.map((u) => u.id),
    [...common, ...classUpgrades, ...signatures]
  );

  const elementUpgrades = {
    fire: ['fireEmbers', 'fireBlast', 'fireMastery'],
    electric: ['staticField', 'chainConduit', 'stormEye'],
    earth: ['stoneskin', 'heavyGrip', 'earthFortress'],
  };
  const allElementIds = Object.values(elementUpgrades).flat();

  for (const [element, expected] of Object.entries(elementUpgrades)) {
    const p = new Player('mage', 500, 600);
    assert.equal(p.setMageElement(element), true);
    const pool = createUpgradePool(p);
    assert.deepEqual(
      pool.map((u) => u.id),
      [...common, ...classUpgrades, ...expected, ...signatures],
      `${element}: состав пула`
    );
    assert.equal(pool.length, 18, `${element}: размер пула`);
    assert.deepEqual(
      pool.filter((u) => u.requiresSpec).map((u) => u.id),
      expected,
      `${element}: стихийные улучшения`
    );
    for (const other of allElementIds.filter((id) => !expected.includes(id))) {
      assert.ok(!pool.some((u) => u.id === other), `${element}: чужое улучшение ${other}`);
    }
    assert.deepEqual(
      pool.filter((u) => u.signature).map((u) => u.id),
      signatures
    );
    for (const u of pool) {
      assert.ok(u.title.length > 0 && u.desc.length > 0 && u.icon.length > 0);
      assert.equal(typeof u.apply, 'function');
    }
  }
});

test('маг: классовые улучшения сферы и ограничения стаков', () => {
  const p = new Player('mage', 500, 600);
  assert.equal(p.maxMana, 100);
  assert.equal(p.mana, 100);
  assert.equal(p.manaRegen, 9);
  assert.equal(p.manaCostMul, 1);
  assert.equal(p.sphereRadius, 17);
  assert.equal(p.sphereAttackRadius, 62);
  assert.equal(p.sphereTickInterval, 0.42);

  take(p, 'manaWell');
  assert.equal(p.maxMana, 122);
  assert.equal(p.mana, 122);
  close(p.manaRegen, 10.5);
  take(p, 'manaWell');
  take(p, 'manaWell');
  assert.equal(p.maxMana, 166);
  assert.equal(p.mana, 166);
  close(p.manaRegen, 13.5);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'manaWell'), 'лимит 3 стака');

  take(p, 'arcaneConduit');
  close(p.manaCostMul, 0.88);
  close(p.manaRegen, 14.5);
  take(p, 'arcaneConduit');
  close(p.manaCostMul, 0.88 * 0.88);
  close(p.manaRegen, 15.5);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'arcaneConduit'), 'лимит 2 стака');

  for (let i = 0; i < 3; i++) take(p, 'sphereExpansion');
  assert.equal(p.sphereAttackRadius, 89);
  close(p.sphereRadius, 21.5);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'sphereExpansion'));

  for (let i = 0; i < 3; i++) take(p, 'swiftOrbit');
  close(p.sphereTickInterval, 0.3);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'swiftOrbit'));
});

test('маг: стихийные улучшения огня, электричества и земли', () => {
  // Огонь: горение и плоский урон импульса.
  let p = new Player('mage', 500, 600);
  p.setMageElement('fire');
  take(p, 'fireEmbers');
  take(p, 'fireEmbers');
  close(p.burnBonus, 2.4);
  close(p.burnDurationBonus, 1);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'fireEmbers'));
  for (let i = 0; i < 3; i++) take(p, 'fireBlast');
  assert.equal(p.sphereBurst, 12);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'fireBlast'));
  take(p, 'fireMastery');
  assert.equal(p.burnBonus, 4);
  assert.equal(p.burnDurationBonus, 2);
  assert.equal(p.sphereBurst, 17);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'fireMastery'), 'одноразовое');

  // Электричество: оглушение, цели и дальность цепи.
  p = new Player('mage', 500, 600);
  p.setMageElement('electric');
  take(p, 'staticField');
  take(p, 'staticField');
  close(p.mageStunBonus, 0.14);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'staticField'));
  take(p, 'chainConduit');
  take(p, 'chainConduit');
  assert.equal(p.chainBonus, 2);
  assert.equal(p.chainRangeBonus, 50);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'chainConduit'));
  take(p, 'stormEye');
  assert.equal(p.chainBonus, 4);
  assert.equal(p.chainRangeBonus, 90);
  close(p.mageStunBonus, 0.19);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'stormEye'));

  // Земля: здоровье, защита, щит и замедление.
  p = new Player('mage', 500, 600);
  p.setMageElement('earth');
  const earthBaseHp = 112 * 1.2;
  close(p.maxHp, earthBaseHp);
  close(p.damageReduction, 0.1);
  take(p, 'stoneskin');
  take(p, 'stoneskin');
  close(p.maxHp, earthBaseHp + 20);
  close(p.hp, earthBaseHp + 20);
  assert.equal(p.earthShieldBonus, 6);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'stoneskin'));
  take(p, 'heavyGrip');
  take(p, 'heavyGrip');
  close(p.maxHp, earthBaseHp + 32);
  close(p.earthSlowBonus, 0.6);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'heavyGrip'));
  take(p, 'earthFortress');
  close(p.maxHp, earthBaseHp + 57);
  close(p.damageReduction, 0.14);
  assert.equal(p.earthShieldBonus, 11);
  assert.ok(!createUpgradePool(p).some((u) => u.id === 'earthFortress'));
});

test('маг: сигнатурные улучшения сферы и общая дальность', () => {
  const p = new Player('mage', 500, 600);
  p.setMageElement('fire');
  take(p, 'deepReservoir');
  assert.equal(p.maxMana, 140);
  assert.equal(p.mana, 140);
  close(p.manaRegen, 13);
  close(p.manaCostMul, 0.85);
  take(p, 'greaterSphere');
  assert.equal(p.sphereAttackRadius, 78);
  assert.equal(p.sphereRadius, 21);
  close(p.sphereAreaMul, 1.15);
  take(p, 'arcaneResonance');
  assert.equal(p.sphereBurst, 6);
  close(p.sphereTickInterval, 0.37);
  close(p.manaRegen, 15);
  for (const id of ['deepReservoir', 'greaterSphere', 'arcaneResonance']) {
    assert.ok(!createUpgradePool(p).some((u) => u.id === id), `${id}: уже взято`);
  }

  // Общая дальность мага растит радиус управления сферой, а не снаряды.
  const m = new Player('mage', 500, 600);
  take(m, 'range');
  close(m.range, 430 * 1.18);
  assert.equal(m.projectileSpeed, 0);
  assert.equal(m.splash, 0);
  assert.ok(
    createUpgradePool(m).find((u) => u.id === 'range').desc.includes('сфер'),
    'описание дальности должно говорить о сфере'
  );
});

test('названия и описания общих улучшений различаются по классам', () => {
  const a = createUpgradePool(new Player('archer', 500, 600));
  const s = createUpgradePool(new Player('swordsman', 500, 600));
  for (const id of ['damage', 'speed', 'vitality', 'attackSpeed', 'range', 'armor', 'regen', 'healing']) {
    const ua = a.find((u) => u.id === id);
    const us = s.find((u) => u.id === id);
    assert.notEqual(ua.title, us.title, `название ${id} должно отличаться у классов`);
  }
  for (const id of ['damage', 'speed', 'vitality', 'attackSpeed', 'range']) {
    const ua = a.find((u) => u.id === id);
    const us = s.find((u) => u.id === id);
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

  // Сектор мечника ограничен 210°
  for (let i = 0; i < 20; i++) take(p, 'range');
  close(p.arc, (210 * Math.PI) / 180, 1e-9);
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

test('rollUpgradeChoices: на первом этапе сигнатурные улучшения предлагаются всегда', () => {
  const expected = {
    archer: ['pierce', 'doubleShot', 'stormVolley'],
    swordsman: ['bloodlust', 'crushing', 'titanCleave'],
    mage: ['deepReservoir', 'greaterSphere', 'arcaneResonance'],
    guardian: ['bulwark', 'shieldBash', 'fortress'],
    assassin: ['deadlyPrecision', 'shadowDance', 'executioner'],
    support: ['radiantAura', 'sanctuary', 'holyNova'],
  };
  for (const [classId, sigs] of Object.entries(expected)) {
    // Разные ГПСЧ, включая крайние значения.
    const rngs = [Math.random, () => 0, () => 0.999, () => 0.5];
    for (const rng of rngs) {
      for (let i = 0; i < 30; i++) {
        const p = new Player(classId, 500, 600);
        const choices = rollUpgradeChoices(p, 3, rng);
        assert.equal(choices.length, 3);
        const ids = choices.map((u) => u.id);
        assert.equal(new Set(ids).size, 3, 'варианты не должны повторяться');
        for (const sig of sigs) assert.ok(ids.includes(sig), `${classId}: нет ${sig} в ${ids}`);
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
  assert.equal(rollUpgradeChoices(p, 20).length, 11);
  take(p, 'pierce');
  take(p, 'doubleShot');
  assert.equal(rollUpgradeChoices(p, 20).length, 9);
});

test('applyUpgrade: защита от некорректного улучшения', () => {
  const p = new Player('archer', 500, 600);
  assert.throws(() => applyUpgrade(p, null), /Invalid upgrade/);
  assert.throws(() => applyUpgrade(p, { id: 'x' }), /Invalid upgrade/);
});

test('applyUpgrade: null/undefined/битые и неизвестные id не меняют состояние игрока', () => {
  const p = new Player('archer', 500, 600);
  p.damage = 24;
  p.maxHp = 120;
  p.hp = 100;
  p.upgradeStacks = {};
  p.taken = [];
  const before = JSON.stringify({
    damage: p.damage,
    maxHp: p.maxHp,
    hp: p.hp,
    upgradeStacks: p.upgradeStacks,
    taken: p.taken,
  });

  const bad = [
    null,
    undefined,
    0,
    'damage',
    {},
    { id: '', apply() {} },
    { apply() {} },
    { id: 123, apply() {} },
    { id: 'unknown-upgrade', apply() {} },
    { id: '__proto__', apply() {} },
    { id: 'x', apply() {} },
    { id: 'bloodlust', apply() {} }, // сигнатура чужого класса (мечник)
  ];
  for (const u of bad) {
    assert.throws(() => applyUpgrade(p, u), /Invalid upgrade/, `должно отклоняться: ${String(u?.id)}`);
    assert.equal(
      JSON.stringify({
        damage: p.damage,
        maxHp: p.maxHp,
        hp: p.hp,
        upgradeStacks: p.upgradeStacks,
        taken: p.taken,
      }),
      before,
      `состояние не должно меняться после ${String(u?.id)}`
    );
  }
  assert.equal(p.damage, 24);
  assert.equal(p.hp, 100);

  // После отклонённых значений корректное улучшение применяется как обычно.
  const up = createUpgradePool(p).find((u) => u.id === 'damage');
  applyUpgrade(p, up);
  close(p.damage, 24 * 1.2);
  assert.deepEqual(p.taken, ['damage']);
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

test('маг: старые улучшения сгустков несовместимы с управляемой сферой', () => {
  for (const id of ['twinBolt', 'arcaneOverload', 'novaBurst']) {
    const p = new Player('mage', 500, 600);
    assert.ok(!createUpgradePool(p).some((u) => u.id === id), `${id} не должен быть в пуле`);
    assert.throws(
      () =>
        applyUpgrade(p, {
          id,
          apply() {
            throw new Error('apply не должен вызываться для несовместимого улучшения');
          },
        }),
      /Invalid upgrade/
    );
    assert.equal(p.upgradeStacks[id], undefined);
    assert.ok(!p.taken.includes(id));
  }
});

test('защитник: сигнатурные улучшения — щит, таран и крепость', () => {
  const p = new Player('guardian', 500, 600);
  assert.equal(p.maxHp, 220);
  assert.equal(p.hp, 220);
  close(p.damageReduction, 0.12);
  assert.equal(p.shield, 0);

  take(p, 'bulwark');
  close(p.damageReduction, 0.22);
  assert.equal(p.shield, 35);
  assert.equal(p.upgradeStacks.bulwark, 1);

  take(p, 'shieldBash');
  assert.equal(p.stunOnHit, 0.55);
  close(p.knockbackMul, 1.4);
  assert.equal(p.hasShockwave, true);

  take(p, 'fortress');
  close(p.maxHp, 220 * 1.15);
  close(p.hp, 220 * 1.15, 1e-9);
  assert.equal(p.shield, 75);
  close(p.thorns, 0.2);

  // Дальность защитника: радиус +15%, сектор +12%, с потолками.
  const g = new Player('guardian', 500, 600);
  take(g, 'range');
  close(g.range, 140 * 1.15);
  close(g.arc, (150 * 1.12 * Math.PI) / 180);
  for (let i = 0; i < 60; i++) take(g, 'range');
  close(g.range, STAT_CAPS.guardianRange);
  close(g.arc, STAT_CAPS.arc);
});

test('убийца: сигнатурные улучшения — криты, танец теней и палач', () => {
  const p = new Player('assassin', 500, 600);
  assert.equal(p.critChance, 0.22);
  assert.equal(p.critMul, 2);
  assert.equal(p.lifesteal, 1);
  assert.equal(p.speed, 292);
  assert.equal(p.attackSpeed, 2.5);

  take(p, 'deadlyPrecision');
  close(p.critChance, 0.38);
  close(p.critMul, 2.5);

  take(p, 'shadowDance');
  close(p.speed, 292 * 1.12);
  close(p.attackSpeed, 2.5 * 1.1);
  assert.equal(p.lifesteal, 3);

  take(p, 'executioner');
  close(p.critChance, 0.53);
  close(p.critMul, 2.9);
  assert.equal(p.lifesteal, 6);

  // Дальность убийцы: радиус +15%, сектор +12%, с потолками.
  const a = new Player('assassin', 500, 600);
  take(a, 'range');
  close(a.range, 108 * 1.15);
  close(a.arc, (92 * 1.12 * Math.PI) / 180);
  for (let i = 0; i < 60; i++) take(a, 'range');
  close(a.range, STAT_CAPS.assassinRange);
  close(a.arc, STAT_CAPS.arc);
});

test('жрица: сигнатурные улучшения — аура, святилище, нова и радиус волны', () => {
  const p = new Player('support', 500, 600);
  assert.equal(p.pulse, 190);
  assert.equal(p.range, 190);
  assert.equal(p.regen, 0.4);
  close(p.healingPower, 1.2);
  assert.equal(p.shield, 0);

  take(p, 'radiantAura');
  close(p.pulse, 190 * 1.15);
  close(p.range, 190 * 1.15);
  close(p.healingPower, 1.2 * 1.15);

  take(p, 'sanctuary');
  assert.equal(p.shield, 30);
  close(p.regen, 1.9);

  take(p, 'holyNova');
  close(p.pulse, 190 * 1.15 * 1.2);
  close(p.range, p.pulse);
  assert.equal(p.stunOnHit, 0.35);
  close(p.healingPower, 1.2 * 1.15 + 0.2);

  // Общее улучшение дальности у жрицы растит радиус волны (pulse) до потолка.
  const s = new Player('support', 500, 600);
  take(s, 'range');
  close(s.pulse, 190 * 1.15);
  close(s.range, s.pulse);
  for (let i = 0; i < 60; i++) take(s, 'range');
  close(s.pulse, STAT_CAPS.supportRange);
  close(s.range, STAT_CAPS.supportRange);
});

test('потолки характеристик: сотни повторных улучшений не дают NaN/Infinity', () => {
  for (const classId of ['archer', 'swordsman', 'mage', 'guardian', 'assassin', 'support']) {
    const p = new Player(classId, 500, 600);
    const repeatable = ['damage', 'speed', 'vitality', 'attackSpeed', 'armor', 'regen', 'healing', 'range'];
    // Берём пул один раз: apply-функции не зависят от замыкания на старые статы.
    const pool = createUpgradePool(p);
    for (let i = 0; i < 2500; i++) {
      for (const id of repeatable) applyUpgrade(p, pool.find((u) => u.id === id));
    }
    for (const [key, value] of Object.entries({
      maxHp: p.maxHp,
      hp: p.hp,
      speed: p.speed,
      damage: p.damage,
      attackSpeed: p.attackSpeed,
      range: p.range,
      arc: p.arc,
      damageReduction: p.damageReduction,
      regen: p.regen,
      healingPower: p.healingPower,
      shield: p.shield,
    })) {
      assert.ok(Number.isFinite(value), `${classId}.${key} должно быть конечным: ${value}`);
      assert.ok(value >= 0, `${classId}.${key} не может быть отрицательным: ${value}`);
    }
    assert.equal(p.damage, STAT_CAPS.damage);
    assert.equal(p.speed, STAT_CAPS.speed);
    assert.equal(p.maxHp, STAT_CAPS.maxHp);
    assert.equal(p.hp, STAT_CAPS.maxHp);
    assert.equal(p.attackSpeed, STAT_CAPS.attackSpeed);
    assert.equal(p.damageReduction, STAT_CAPS.damageReduction);
    assert.equal(p.regen, STAT_CAPS.regen);
    assert.equal(p.healingPower, STAT_CAPS.healingPower);
    assert.ok(p.arc <= STAT_CAPS.arc + 1e-9);
    const rangeCap = {
      archer: STAT_CAPS.archerRange,
      swordsman: STAT_CAPS.swordsmanRange,
      mage: STAT_CAPS.mageRange,
      guardian: STAT_CAPS.guardianRange,
      assassin: STAT_CAPS.assassinRange,
      support: STAT_CAPS.supportRange,
    }[classId];
    assert.ok(p.range <= rangeCap + 1e-9, `${classId}: range ${p.range} > ${rangeCap}`);
    assert.ok(p.range >= rangeCap - 1e-9, `${classId}: range не дошёл до потолка ${p.range}`);
    if (classId === 'mage') {
      assert.ok(Number.isFinite(p.projectileSpeed) && p.projectileSpeed <= STAT_CAPS.projectileSpeed);
      assert.ok(Number.isFinite(p.splash) && p.splash <= STAT_CAPS.splash);
    }
    // Скопившиеся стаки учитываются, сводка не падает.
    assert.ok(getUpgradeSummary(p).length >= 8);
  }
});
