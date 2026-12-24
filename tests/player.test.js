// Тесты классов и игрока: характеристики, урон (включая защиту от NaN),
// лечение, опыт/уровни, движение и атака.

import test from 'node:test';
import assert from 'node:assert/strict';

import { CLASSES, CLASS_LIST, createBasePlayerState } from '../public/js/entities/classes.js';
import { Player } from '../public/js/entities/player.js';
import { GAME, BOUNDS, WORLD } from '../public/js/game/config.js';
import { makeGame } from './_helpers.js';

test('классы: шесть классов — лучник, мечник, маг, защитник, убийца, жрица', () => {
  assert.deepEqual(CLASS_LIST, ['archer', 'swordsman', 'mage', 'guardian', 'assassin', 'support']);
  assert.deepEqual(Object.keys(CLASSES).sort(), [...CLASS_LIST].sort());
  for (const id of CLASS_LIST) {
    const c = CLASSES[id];
    assert.equal(c.id, id);
    assert.ok(c.name.length > 0);
    assert.ok(c.description.length > 0);
    assert.ok(c.role.length > 0 && c.attackText.length > 0);
    assert.ok(c.hpPerLevel > 0 && c.healPerLevel > 0);
    assert.ok(/^#[0-9a-f]{6}$/i.test(c.color));
    assert.ok(c.icon.length > 0);
  }
});

test('характеристики классов соответствуют балансу', () => {
  const a = CLASSES.archer.base;
  assert.equal(a.maxHp, 120);
  assert.equal(a.speed, 252);
  assert.equal(a.damage, 24);
  assert.equal(a.attackSpeed, 2.7);
  assert.equal(a.range, 640);
  assert.equal(a.projectileSpeed, 900);
  assert.equal(CLASSES.archer.hpPerLevel, 11);
  assert.equal(CLASSES.archer.healPerLevel, 11);

  const s = CLASSES.swordsman.base;
  assert.equal(s.maxHp, 160);
  assert.equal(s.speed, 230);
  assert.equal(s.damage, 42);
  assert.equal(s.attackSpeed, 1.65);
  assert.equal(s.range, 124);
  assert.equal(CLASSES.swordsman.hpPerLevel, 9);
  assert.equal(CLASSES.swordsman.healPerLevel, 9);

  const m = CLASSES.mage.base;
  assert.equal(CLASSES.mage.attackKind, 'sphere');
  assert.equal(CLASSES.mage.hpPerLevel, 8);
  assert.equal(CLASSES.mage.healPerLevel, 8);
  assert.equal(m.maxHp, 112);
  assert.equal(m.speed, 228);
  assert.equal(m.damage, 12);
  assert.equal(m.attackSpeed, 2.2);
  assert.equal(m.range, 430);
  assert.equal(m.radius, 17);
  assert.equal(m.maxMana, 100);
  assert.equal(m.manaRegen, 9);
  assert.equal(m.empoweredDrain, 24);
  assert.equal(m.sphereRadius, 17);
  assert.equal(m.sphereAttackRadius, 62);
  assert.equal(m.sphereTickInterval, 0.42);
  assert.equal(m.projectileSpeed, undefined);
  assert.equal(m.splash, undefined);

  const g = CLASSES.guardian.base;
  assert.equal(g.maxHp, 220);
  assert.ok(g.damageReduction > 0);
  assert.equal(CLASSES.guardian.attackKind, 'slash');

  const as = CLASSES.assassin.base;
  assert.equal(as.speed, 292);
  assert.ok(as.critChance > 0);

  const su = CLASSES.support.base;
  assert.equal(su.pulse, 190);
  assert.ok(su.regen > 0);
  assert.equal(CLASSES.support.attackKind, 'pulse');
});

test('базовое состояние игрока: 6 классов и защита от неизвестного класса', () => {
  const archer = createBasePlayerState('archer');
  assert.equal(archer.classId, 'archer');
  assert.equal(archer.hp, 120);
  assert.equal(archer.maxHp, 120);
  assert.equal(archer.projectileSpeed, 900);
  assert.equal(archer.projectiles, 1);
  assert.equal(archer.pierce, 0);
  assert.equal(archer.lifesteal, 0);
  assert.equal(archer.level, 1);
  assert.equal(archer.xpToNext, 55);
  assert.deepEqual(archer.upgradeStacks, {});

  const swordsman = createBasePlayerState('swordsman');
  assert.equal(swordsman.classId, 'swordsman');
  assert.equal(swordsman.hp, 160);
  assert.equal(swordsman.maxHp, 160);
  assert.equal(swordsman.arc, (130 * Math.PI) / 180);
  // Базовая «жажда боя» мечника: 2 HP за убийство (улучшение «Жажда крови» доводит до 6).
  assert.equal(swordsman.lifesteal, 2);
  assert.equal(swordsman.projectileSpeed, 0);
  assert.equal(swordsman.stunOnHit, 0);
  assert.equal(swordsman.hasShockwave, false);

  // Новые классы создаются со своими базовыми параметрами.
  const mage = createBasePlayerState('mage');
  assert.equal(mage.classId, 'mage');
  assert.equal(mage.maxHp, 112);
  assert.equal(mage.maxMana, 100);
  assert.equal(mage.mana, 100);
  assert.equal(mage.manaRegen, 9);
  assert.equal(mage.empoweredDrain, 24);
  assert.equal(mage.sphereAttackRadius, 62);
  assert.equal(mage.projectileSpeed, 0);
  assert.equal(mage.splash, 0);
  const guardian = createBasePlayerState('guardian');
  assert.equal(guardian.damageReduction, 0.12);
  assert.equal(guardian.lifesteal, 1);
  const assassin = createBasePlayerState('assassin');
  assert.equal(assassin.critChance, 0.22);
  assert.equal(assassin.critMul, 2);
  const support = createBasePlayerState('support');
  assert.equal(support.pulse, 190);
  assert.equal(support.healingPower, 1.2);
  assert.ok(support.regen > 0);

  assert.throws(() => createBasePlayerState('necromancer'), /Unknown class/);
});

test('Player: конструктор и кулдаун атаки', () => {
  const p = new Player('archer', 500, 600);
  assert.equal(p.x, 500);
  assert.equal(p.y, 600);
  assert.equal(p.hp, 120);
  assert.equal(p.dead, false);
  assert.ok(Math.abs(p.attackCooldown - 1 / 2.7) < 1e-9);

  const s = new Player('swordsman', 900, 675);
  assert.equal(s.hp, 160);
  assert.ok(Math.abs(s.attackCooldown - 1 / 1.65) < 1e-9);
});

test('Player.takeDamage: обычный урон, iframes и учёт статистики', () => {
  const p = new Player('archer', 500, 600);
  const game = makeGame({ player: p });

  assert.equal(p.takeDamage(30, game, { source: 'goul' }), true);
  assert.equal(p.hp, 90);
  assert.equal(p.iframes, GAME.playerHitIFrames);
  assert.equal(game.damageTaken, 30);
  assert.deepEqual(game.damageEvents, [30]);

  // Второй удар во время неуязвимости игнорируется.
  assert.equal(p.takeDamage(50, game), false);
  assert.equal(p.hp, 90);
  assert.equal(game.damageTaken, 30);

  // После окончания iframes урон снова проходит.
  p.iframes = 0.05;
  p.update(0.1, { ...game, input: { getMove: () => ({ x: 0, y: 0 }), getAim: () => null } });
  assert.equal(p.iframes, 0);
  assert.equal(p.takeDamage(19.6, game), true);
  assert.equal(p.hp, 70, 'урон округляется до целого');
  assert.equal(game.damageTaken, 50);
});

test('Player.takeDamage: NaN/Infinity не обнуляют и не «замораживают» здоровье (регрессия)', () => {
  const p = new Player('swordsman', 500, 600);
  const game = makeGame({ player: p });

  for (const bad of [NaN, Infinity, -Infinity, undefined, 'abc', null]) {
    assert.equal(p.takeDamage(bad, game), false, `значение ${String(bad)} должно игнорироваться`);
  }
  assert.equal(p.hp, 160);
  assert.ok(Number.isFinite(p.hp));
  assert.equal(game.damageTaken, 0);

  // После некорректных значений нормальный урон продолжает работать.
  assert.equal(p.takeDamage(10, game), true);
  assert.equal(p.hp, 150);
});

test('Player.takeDamage: смертельный урон вызывает onPlayerDeath ровно один раз', () => {
  const p = new Player('archer', 500, 600);
  const game = makeGame({ player: p });

  assert.equal(p.takeDamage(9999, game), true);
  assert.equal(p.hp, 0);
  assert.equal(p.dead, true);
  assert.equal(game.deathCalls, 1);
  assert.equal(game.damageTaken, 9999);

  assert.equal(p.takeDamage(10, game), false);
  assert.equal(game.deathCalls, 1);
});

test('Player.heal: не превышает максимальное здоровье', () => {
  const p = new Player('archer', 500, 600);
  void makeGame({ player: p });
  p.hp = 80;
  const healed = p.heal(25);
  assert.equal(healed, 25);
  assert.equal(p.hp, 105);
  assert.equal(p.heal(100), 15);
  assert.equal(p.hp, 120);

  p.dead = true;
  assert.equal(p.heal(10), undefined);
});

test('Player.gainXp: уровни лучника — +11 HP и лечение 11 за уровень', () => {
  const p = new Player('archer', 500, 600);
  const game = makeGame({ player: p });
  p.hp = 50;

  p.gainXp(GAME.xpBase, game); // 55 XP → 2-й уровень
  assert.equal(p.level, 2);
  assert.equal(p.xp, 0);
  assert.equal(p.xpToNext, 55 + 38);
  assert.equal(p.maxHp, 131);
  assert.equal(p.hp, 61);
  assert.deepEqual(game.levelUps, [2]);
  assert.ok(game.audio.played.includes('levelup'));

  // Сразу несколько уровней за один пакет опыта.
  p.gainXp(93 + 131, game); // хватает на 3-й и 4-й уровни
  assert.equal(p.level, 4);
  assert.equal(p.xp, 0);
  assert.equal(p.xpToNext, 55 + 3 * 38);
  assert.equal(p.maxHp, 120 + 3 * 11);
  assert.equal(p.hp, 61 + 22);
  // onLevelUp вызывается один раз за пакет опыта с итоговым уровнем.
  assert.deepEqual(game.levelUps, [2, 4]);
});

test('Player.gainXp: уровни мечника — +9 HP и лечение 9, но не выше максимума', () => {
  const p = new Player('swordsman', 500, 600);
  const game = makeGame({ player: p });

  p.gainXp(1000, game);
  // Порог опыта: 55, 93, 131, 169, 207, 245 → суммарно 900 XP до 7-го уровня.
  assert.equal(p.level, 7);
  assert.deepEqual(game.levelUps, [7]);
  assert.equal(p.maxHp, 160 + 9 * 6);
  assert.equal(p.hp, p.maxHp, 'лечение за уровни не превышает максимум');
  assert.equal(p.xp, 100);
  assert.equal(p.xpToNext, 55 + 6 * 38);
  assert.ok(p.xp >= 0 && p.xp < p.xpToNext);

  // Мечник растёт по HP медленнее лучника (+9 против +11 за уровень).
  const archer = new Player('archer', 500, 600);
  const g2 = makeGame({ player: archer });
  archer.gainXp(1000, g2);
  assert.equal(archer.maxHp, 120 + 11 * 6);
  assert.ok(archer.maxHp < p.maxHp, 'мечник остаётся живучее лучника');
});

test('Player.update: движение по WASD-вектору, ограничение ареной и атака по прицелу', () => {
  const p = new Player('archer', WORLD.w / 2, WORLD.h / 2);
  const fired = [];
  const game = makeGame({
    player: p,
    combat: { fireArrows: (pl) => fired.push({ angle: pl.facing, t: pl.attackTimer }) },
  });
  let move = { x: 1, y: 0 };
  let aim = { angle: 0.5, firing: false };
  game.input = { getMove: () => move, getAim: () => aim };

  p.update(0.5, game);
  assert.ok(Math.abs(p.x - (WORLD.w / 2 + 252 * 0.5)) < 1e-6);
  assert.equal(p.y, WORLD.h / 2);
  assert.equal(p.moving, true);
  assert.equal(p.facing, 0.5);

  // Без ЛКМ атаки нет.
  assert.equal(fired.length, 0);

  // С ЛКМ — выстрел и кулдаун.
  aim = { angle: -1, firing: true };
  p.update(0.016, game);
  assert.equal(fired.length, 1);
  assert.equal(fired[0].angle, -1);
  assert.ok(Math.abs(fired[0].t - 1 / 2.7) < 1e-9);
  assert.ok(Math.abs(p.attackTimer - 1 / 2.7) < 1e-9);

  // Повторное нажатие до истечения кулдауна не стреляет.
  p.update(0.1, game);
  assert.equal(fired.length, 1);
  p.update(0.3, game);
  assert.equal(fired.length, 2);

  // Герой не выходит за пределы арены.
  move = { x: -1, y: -1 };
  for (let i = 0; i < 60; i++) p.update(0.1, game);
  assert.equal(p.x, BOUNDS.minX + p.radius);
  // y ограничен отдельно: стартовал в центре, двигался вверх-влево 6 секунд.
  assert.ok(p.y >= BOUNDS.minY + p.radius);
});

test('Player: мечник делает взмах вместо выстрела', () => {
  const p = new Player('swordsman', 900, 675);
  const slashes = [];
  const game = makeGame({
    player: p,
    combat: {
      playerSlash: (pl) => slashes.push({ facing: pl.facing, arc: pl.arc, range: pl.range }),
      fireArrows: () => assert.fail('мечник не должен стрелять'),
    },
  });
  game.input = { getMove: () => ({ x: 0, y: 0 }), getAim: () => ({ angle: 1.2, firing: true }) };

  p.update(0.016, game);
  assert.equal(slashes.length, 1);
  assert.equal(slashes[0].facing, 1.2);
  assert.equal(slashes[0].arc, (130 * Math.PI) / 180);
  assert.equal(slashes[0].range, 124);
  assert.ok(p.slashAnim > 0);
  assert.ok(p.getSlashProgress() >= 0 && p.getSlashProgress() <= 1);
});

test('Player.applyUpgrade: применяет улучшение и уведомляет игру', () => {
  const p = new Player('archer', 500, 600);
  const game = makeGame({ player: p });
  p.applyUpgrade(
    {
      id: 'damage',
      apply(pl) {
        pl.damage *= 1.2;
        pl.upgradeStacks.damage = (pl.upgradeStacks.damage || 0) + 1;
      },
    },
    game
  );
  assert.ok(Math.abs(p.damage - 24 * 1.2) < 1e-9);
  assert.equal(p.upgradeStacks.damage, 1);
  assert.deepEqual(p.taken, ['damage']);
  assert.deepEqual(game.appliedUpgrades, ['damage']);
});
