// Тесты обычных врагов 2.0: все семь типов — Гуль, Плакальщик, Гончая,
// Громила, Культист, Глашатай и Элита Бездны.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Enemy, ENEMY_TYPES } from '../public/js/entities/enemy.js';
import { resetEnemyIds } from '../public/js/entities/enemyBase.js';
import { Player } from '../public/js/entities/player.js';
import { makeGame } from './_helpers.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

function setup() {
  resetEnemyIds();
  const player = new Player('archer', 900, 700);
  const game = makeGame({ player });
  game.enemies = [];
  game.orbs = [];
  return { player, game };
}

function advance(fn, seconds, dt = 1 / 120) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) fn(dt);
}

test('ENEMY_TYPES: семь типов врагов с разными ролями и характеристиками', () => {
  assert.equal(ENEMY_TYPES.ground.name, 'Гуль');
  assert.equal(ENEMY_TYPES.ground.baseHp, 44);
  assert.equal(ENEMY_TYPES.ground.baseSpeed, 112);
  assert.equal(ENEMY_TYPES.ground.baseDamage, 10);
  assert.equal(ENEMY_TYPES.ground.xp, 10);

  assert.equal(ENEMY_TYPES.flyer.name, 'Плакальщик');
  assert.equal(ENEMY_TYPES.flyer.baseHp, 32);
  assert.equal(ENEMY_TYPES.flyer.baseSpeed, 136);
  assert.equal(ENEMY_TYPES.flyer.baseDamage, 6);
  assert.equal(ENEMY_TYPES.flyer.xp, 14);
  assert.equal(ENEMY_TYPES.flyer.hover, 26);

  assert.equal(ENEMY_TYPES.runner.name, 'Гончая Хаоса');
  assert.equal(ENEMY_TYPES.runner.baseHp, 30);
  assert.equal(ENEMY_TYPES.runner.baseSpeed, 208);
  assert.equal(ENEMY_TYPES.runner.baseDamage, 8);
  assert.equal(ENEMY_TYPES.runner.xp, 13);

  assert.equal(ENEMY_TYPES.brute.name, 'Громила');
  assert.equal(ENEMY_TYPES.brute.baseHp, 138);
  assert.equal(ENEMY_TYPES.brute.baseSpeed, 78);
  assert.equal(ENEMY_TYPES.brute.baseDamage, 16);
  assert.equal(ENEMY_TYPES.brute.xp, 26);

  assert.equal(ENEMY_TYPES.caster.name, 'Культист');
  assert.equal(ENEMY_TYPES.caster.baseHp, 54);
  assert.equal(ENEMY_TYPES.caster.baseSpeed, 104);
  assert.equal(ENEMY_TYPES.caster.baseDamage, 9);
  assert.equal(ENEMY_TYPES.caster.xp, 18);

  assert.equal(ENEMY_TYPES.support.name, 'Глашатай');
  assert.equal(ENEMY_TYPES.support.baseHp, 72);
  assert.equal(ENEMY_TYPES.support.baseSpeed, 118);
  assert.equal(ENEMY_TYPES.support.baseDamage, 5);
  assert.equal(ENEMY_TYPES.support.xp, 24);
  assert.equal(ENEMY_TYPES.support.hover, 10);

  assert.equal(ENEMY_TYPES.elite.name, 'Элита Бездны');
  assert.equal(ENEMY_TYPES.elite.baseHp, 230);
  assert.equal(ENEMY_TYPES.elite.baseSpeed, 122);
  assert.equal(ENEMY_TYPES.elite.baseDamage, 18);
  assert.equal(ENEMY_TYPES.elite.xp, 58);

  assert.equal(Object.keys(ENEMY_TYPES).length, 7);
});

test('Гуль: параметры из конструктора и масштабирование волны', () => {
  resetEnemyIds();
  const g = new Enemy('ground', { x: 400, y: 400, wave: 4, hpMul: 2, dmgMul: 1.5, speedMul: 1.1 });
  assert.equal(g.kind, 'ground');
  assert.equal(g.name, 'Гуль');
  assert.equal(g.isBoss, false);
  assert.equal(g.xp, 10);
  assert.equal(g.state, 'chase');
  assert.ok(g.hp === g.maxHp);
  assert.ok(g.maxHp >= 44 * 2 * 0.92 - 1e-9 && g.maxHp <= 44 * 2 * 1.1 + 1e-9);
  assert.ok(g.speed >= 112 * 1.1 * 0.92 - 1e-9 && g.speed <= 112 * 1.1 * 1.08 + 1e-9);
  assert.equal(g.damage, 15);
  assert.ok(g.radius >= 15.5 && g.radius <= 18.5);
  assert.throws(() => new Enemy('dragon', { x: 0, y: 0 }), /Unknown enemy kind/);
});

test('Гуль преследует игрока', () => {
  const { player, game } = setup();
  const gul = new Enemy('ground', { x: 600, y: 700, facing: 0 });
  gul.attackCd = 99;
  game.enemies.push(gul);
  const d0 = Math.hypot(player.x - gul.x, player.y - gul.y);
  advance((dt) => gul.update(dt, game), 0.5);
  const d1 = Math.hypot(player.x - gul.x, player.y - gul.y);
  assert.ok(d1 < d0 - 35 && d1 > d0 - 75, `Гуль должен приблизиться: ${d0} → ${d1}`);
  assert.ok(Math.abs(player.y - gul.y) < 25, 'движение почти по прямой к игроку');
});

test('Гуль: замах, рывок и урон в ближнем бою', () => {
  const { player, game } = setup();
  player.x = 560;
  player.y = 500;
  const gul = new Enemy('ground', { x: 500, y: 500, facing: 0 });
  gul.attackCd = 0;
  game.enemies.push(gul);

  gul.update(0.001, game);
  assert.equal(gul.state, 'windup');
  assert.ok(game.audio.played.includes('enemyWindup'));
  assert.ok(Math.abs(gul.stateTimer - 0.4) < 0.01);
  assert.equal(player.hp, 120, 'во время замаха урона нет');

  advance((dt) => gul.update(dt, game), 0.42);
  assert.equal(gul.state, 'lunge');
  assert.equal(gul.lungeHit, true);
  assert.equal(player.hp, 110, 'Гуль нанёс 10 урона');
  assert.deepEqual(game.damageEvents, [10]);
  assert.ok(gul.vx > 100, 'рывок задаёт импульс вперёд');

  // Повторного урона во время того же рывка нет.
  advance((dt) => gul.update(dt, game), 0.3);
  assert.equal(player.hp, 110);
  assert.equal(game.damageEvents.length, 1);
});

test('Гуль: если игрок ушёл с линии рывка, урон не проходит', () => {
  const { player, game } = setup();
  player.x = 560;
  player.y = 500;
  const gul = new Enemy('ground', { x: 500, y: 500, facing: 0 });
  gul.attackCd = 0;
  game.enemies.push(gul);

  gul.update(0.001, game);
  assert.equal(gul.state, 'windup');
  // Игрок отходит в сторону до окончания замаха.
  player.x = 900;
  advance((dt) => gul.update(dt, game), 0.45);
  assert.equal(gul.state, 'lunge');
  assert.equal(gul.lungeHit, false);
  assert.equal(player.hp, 120);
  assert.equal(game.damageEvents.length, 0);

  // Восстановление после рывка.
  advance((dt) => gul.update(dt, game), 0.45);
  assert.equal(gul.state, 'recover');
  assert.equal(gul.stateTimer > 0, true);
});

test('Плакальщик: параметры конструктора (дальний бой, дистанция, темп стрельбы)', () => {
  resetEnemyIds();
  const f = new Enemy('flyer', { x: 400, y: 400, wave: 3, hpMul: 2, dmgMul: 1.5 });
  assert.equal(f.kind, 'flyer');
  assert.equal(f.name, 'Плакальщик');
  assert.equal(f.xp, 14);
  assert.equal(f.hover, 26);
  assert.equal(f.state, 'approach');
  assert.ok(f.preferredRange >= 265 && f.preferredRange <= 345);
  assert.ok(f.shootCd >= 1.2 && f.shootCd <= 2.2);
  assert.equal(f.windupDuration, 0.55);
  assert.ok(f.maxHp >= 32 * 2 * 0.92 - 1e-9 && f.maxHp <= 32 * 2 * 1.1 + 1e-9);
  assert.equal(f.damage, 9);
});

test('Плакальщик держит дистанцию: приближается издалека и отступает вблизи', () => {
  // Издалека (d = 400) — подлетает ближе.
  {
    const { player, game } = setup();
    const flyer = new Enemy('flyer', { x: 1300, y: 700 });
    flyer.shootCd = 99;
    game.enemies.push(flyer);
    advance((dt) => flyer.update(dt, game), 0.5);
    const d = Math.hypot(player.x - flyer.x, player.y - flyer.y);
    assert.ok(d < 400 - 25, `Плакальщик должен приблизиться: 400 → ${d}`);
    assert.ok(d > 400 - 85);
  }
  // Вблизи (d = 150) — отлетает и уклоняется в сторону.
  {
    const { player, game } = setup();
    const flyer = new Enemy('flyer', { x: 1050, y: 700 });
    flyer.shootCd = 99;
    game.enemies.push(flyer);
    advance((dt) => flyer.update(dt, game), 0.5);
    const d = Math.hypot(player.x - flyer.x, player.y - flyer.y);
    assert.ok(d > 150 + 25, `Плакальщик должен отступить: 150 → ${d}`);
  }
});

test('Плакальщик: замах с фиксацией прицела, выстрел снарядом 245 px/с и пауза', () => {
  const { player, game } = setup();
  const flyer = new Enemy('flyer', { x: 1200, y: 700 });
  flyer.dmgMul = 1.5;
  flyer.damage = 6 * flyer.dmgMul;
  flyer.shootCd = 0;
  const orbs = [];
  game.combat = {
    spawnEnemyOrb(x, y, angle, opts) {
      orbs.push({ x, y, angle, ...opts, fx: flyer.x, fy: flyer.y - flyer.hover });
    },
  };
  game.enemies.push(flyer);

  flyer.update(0.001, game);
  assert.equal(flyer.state, 'windup');
  assert.ok(Math.abs(flyer.stateTimer - 0.55) < 0.01);
  const aimAtStart = flyer.aimAngle;
  // Игрок сместился во время замаха — прицел уже зафиксирован.
  const ox = player.x;
  player.y += 120;
  assert.ok(game.audio.played.includes('enemyWindup'));
  assert.equal(orbs.length, 0);

  advance((dt) => flyer.update(dt, game), 0.56);
  assert.equal(orbs.length, 1);
  const orb = orbs[0];
  assert.ok(Math.abs(orb.angle - aimAtStart) < 1e-9, 'снаряд летит по зафиксированному прицелу');
  assert.equal(orb.speed, 245);
  assert.equal(orb.radius, 8.5);
  assert.equal(orb.range, 760);
  assert.equal(orb.source, 'flyer');
  assert.ok(Math.abs(orb.damage - 9) < 1e-9);
  assert.ok(Math.abs(orb.x - (orb.fx + Math.cos(aimAtStart) * 18)) < 1e-9);
  assert.ok(Math.abs(orb.y - (orb.fy + Math.sin(aimAtStart) * 18)) < 1e-9);
  assert.equal(flyer.state, 'approach');
  assert.ok(flyer.shootCd >= 2.25 && flyer.shootCd <= 3.4, 'после выстрела пауза ~2.3–3.4 с');
  assert.ok(game.audio.played.includes('enemyShoot'));
  void ox;
});

test('Плакальщик не стреляет, если игрок слишком далеко (> 580 px)', () => {
  const { game } = setup();
  const flyer = new Enemy('flyer', { x: 200, y: 200 });
  flyer.shootCd = 0;
  game.combat = { spawnEnemyOrb: () => assert.fail('не должен стрелять') };
  game.enemies.push(flyer);
  // Игрок в (900, 700): расстояние ≈ 860 px.
  flyer.update(0.001, game);
  assert.notEqual(flyer.state, 'windup');
});

test('Гончая Хаоса: быстрая, короткий замах и рывок с уроном', () => {
  resetEnemyIds();
  const runner = new Enemy('runner', { x: 400, y: 400, wave: 3, hpMul: 2, dmgMul: 1.5 });
  assert.equal(runner.kind, 'runner');
  assert.equal(runner.name, 'Гончая Хаоса');
  assert.equal(runner.xp, 13);
  assert.equal(runner.windupDuration, 0.28);
  assert.equal(runner.lungeImpulse, 520);
  assert.equal(runner.damage, 12);
  assert.ok(runner.maxHp >= 30 * 2 * 0.92 - 1e-9 && runner.maxHp <= 30 * 2 * 1.1 + 1e-9);
  assert.ok(runner.speed >= 208 * 0.92 - 1e-9 && runner.speed <= 208 * 1.08 + 1e-9);
  assert.ok(runner.radius >= 13 && runner.radius <= 15);

  // Очень быстро сокращает дистанцию.
  {
    const { player, game } = setup();
    player.x = 900;
    player.y = 700;
    const chaser = new Enemy('runner', { x: 400, y: 700, facing: 0 });
    chaser.attackCd = 99;
    game.enemies.push(chaser);
    const before = Math.hypot(player.x - chaser.x, player.y - chaser.y);
    advance((dt) => chaser.update(dt, game), 0.5);
    const after = Math.hypot(player.x - chaser.x, player.y - chaser.y);
    assert.ok(before - after > 70 && before - after < 130, `Гончая должна быстро приблизиться: ${before} → ${after}`);
  }

  // Короткий замах (0.28 с) и рывок с импульсом 520.
  const { player, game } = setup();
  player.x = 550;
  player.y = 500;
  const hound = new Enemy('runner', { x: 500, y: 500, facing: 0 });
  hound.attackCd = 0;
  game.enemies.push(hound);

  hound.update(0.001, game);
  assert.equal(hound.state, 'windup');
  assert.ok(Math.abs(hound.stateTimer - 0.28) < 0.01);
  assert.ok(game.audio.played.includes('enemyWindup'));
  assert.equal(player.hp, 120);

  advance((dt) => hound.update(dt, game), 0.3);
  assert.equal(hound.state, 'lunge');
  assert.equal(hound.lungeHit, true);
  assert.equal(player.hp, 112, 'Гончая наносит 8 урона');
  assert.deepEqual(game.damageEvents, [8]);
  assert.ok(hound.vx > 400, 'импульс рывка 520');

  advance((dt) => hound.update(dt, game), 0.4);
  assert.equal(hound.state, 'recover');
  assert.equal(game.damageEvents.length, 1, 'повторного урона нет');
});

test('Громила: медленный танк, телеграф-круг и сокрушающий удар по площади', () => {
  resetEnemyIds();
  const brute = new Enemy('brute', { x: 400, y: 400, wave: 4, hpMul: 2, dmgMul: 1.5 });
  assert.equal(brute.kind, 'brute');
  assert.equal(brute.name, 'Громила');
  assert.equal(brute.xp, 26);
  assert.equal(brute.windupDuration, 0.78);
  assert.equal(brute.slamRadius, 96);
  assert.equal(brute.damage, 24);
  assert.ok(Math.abs(brute.slamDamage - 36) < 1e-9);
  assert.ok(brute.speed >= 78 * 0.92 - 1e-9 && brute.speed <= 78 * 1.08 + 1e-9);
  assert.ok(brute.radius >= 23 && brute.radius <= 26);

  const { player, game } = setup();
  player.x = 870;
  player.y = 600;
  const slammer = new Enemy('brute', { x: 800, y: 600, facing: 0 });
  slammer.attackCd = 0;
  game.enemies.push(slammer);

  slammer.update(0.001, game);
  assert.equal(slammer.state, 'windup');
  assert.equal(slammer.telegraphing, true);
  assert.ok(game.audio.played.includes('enemyWindup'));
  const tel = game.effects.calls.telegraphs.at(-1);
  assert.equal(tel.shape, 'circle');
  assert.equal(tel.follow, slammer);
  assert.equal(tel.radius, 96);
  assert.equal(tel.source, slammer);
  assert.equal(game.damageEvents.length, 0, 'во время замаха урона нет');

  advance((dt) => slammer.update(dt, game), 0.6);
  assert.equal(slammer.state, 'windup');
  assert.equal(game.damageEvents.length, 0);

  advance((dt) => slammer.update(dt, game), 0.25);
  assert.equal(slammer.state, 'recover');
  assert.deepEqual(game.damageEvents, [24], '16 × 1.5 = 24');
  assert.ok(game.audio.played.includes('slam'));
  assert.ok(game.effects.calls.shakes.length > 0);
  assert.ok(game.effects.calls.rings.length >= 1);

  // Игрок успел выйти из круга — урона нет.
  const { player: p2, game: g2 } = setup();
  p2.x = 860;
  p2.y = 600;
  const brute2 = new Enemy('brute', { x: 800, y: 600, facing: 0 });
  brute2.attackCd = 0;
  g2.enemies.push(brute2);
  brute2.update(0.001, g2);
  assert.equal(brute2.state, 'windup');
  p2.x = 950; // 150 px от громилы
  advance((dt) => brute2.update(dt, g2), 0.82);
  assert.equal(brute2.state, 'recover');
  assert.equal(g2.damageEvents.length, 0);
});

test('Культист: держит дистанцию, замах-линия и веер снарядов', () => {
  resetEnemyIds();
  const caster = new Enemy('caster', { x: 400, y: 400, wave: 9, hpMul: 2, dmgMul: 1.5 });
  assert.equal(caster.kind, 'caster');
  assert.equal(caster.name, 'Культист');
  assert.equal(caster.xp, 18);
  assert.equal(caster.state, 'approach');
  assert.ok(caster.preferredRange >= 310 && caster.preferredRange <= 410);
  assert.equal(caster.windupDuration, 0.7);
  assert.equal(caster.burstCount, 1);
  assert.equal(caster.damage, 13.5);
  assert.ok(caster.shootCd >= 1.7 && caster.shootCd <= 2.8);
  assert.ok(caster.maxHp >= 54 * 2 * 0.92 - 1e-9 && caster.maxHp <= 54 * 2 * 1.1 + 1e-9);
  assert.ok(caster.radius >= 15 && caster.radius <= 17);
  assert.equal(new Enemy('caster', { x: 400, y: 400, wave: 10 }).burstCount, 3, 'с 10-й волны — 3 снаряда');

  // Издалека подходит, вблизи отступает.
  {
    const { player, game } = setup();
    const c = new Enemy('caster', { x: 1400, y: 700 });
    c.shootCd = 99;
    game.enemies.push(c);
    advance((dt) => c.update(dt, game), 0.5);
    const d = Math.hypot(player.x - c.x, player.y - c.y);
    assert.ok(d < 500 - 25 && d > 500 - 80, `Культист должен приблизиться: 500 → ${d}`);
  }
  {
    const { player, game } = setup();
    const c = new Enemy('caster', { x: 1050, y: 700 }); // 150 px < preferredRange - 70
    c.shootCd = 99;
    game.enemies.push(c);
    advance((dt) => c.update(dt, game), 0.5);
    const d = Math.hypot(player.x - c.x, player.y - c.y);
    assert.ok(d > 150 + 30, `Культист должен отступить: 150 → ${d}`);
  }

  // Замах с фиксацией прицела и одиночный снаряд.
  {
    const { player, game } = setup();
    const c = new Enemy('caster', { x: 1200, y: 700 });
    c.dmgMul = 1.5;
    c.damage = 9 * 1.5;
    c.shootCd = 0;
    const orbs = [];
    game.combat = {
      spawnEnemyOrb(x, y, angle, opts) {
        orbs.push({ x, y, angle, ...opts });
      },
    };
    game.enemies.push(c);

    c.update(0.001, game);
    assert.equal(c.state, 'windup');
    assert.equal(c.telegraphing, true);
    assert.ok(Math.abs(c.stateTimer - 0.7) < 0.01);
    const aimAtStart = c.aimAngle;
    const tel = game.effects.calls.telegraphs.at(-1);
    assert.equal(tel.shape, 'lane');
    assert.equal(tel.follow, c);
    assert.equal(tel.length, 560);
    assert.equal(tel.width, 26);
    assert.equal(tel.color, '168, 85, 247');
    assert.ok(Math.abs(tel.life - 0.7) < 1e-9);
    assert.equal(tel.source, c);
    assert.ok(game.audio.played.includes('enemyWindup'));
    assert.equal(orbs.length, 0);

    player.y += 150; // прицел уже зафиксирован
    advance((dt) => c.update(dt, game), 0.72);
    assert.equal(c.state, 'approach');
    assert.equal(orbs.length, 1);
    const orb = orbs[0];
    assert.ok(Math.abs(orb.angle - aimAtStart) < 1e-9);
    assert.equal(orb.speed, 230);
    assert.equal(orb.radius, 9);
    assert.equal(orb.range, 720);
    assert.equal(orb.source, 'caster');
    assert.equal(orb.rgb, '168, 85, 247');
    assert.ok(Math.abs(orb.damage - 13.5) < 1e-9);
    assert.ok(c.shootCd >= 1.85 && c.shootCd <= 2.95);
    assert.ok(game.audio.played.includes('enemyShoot'));
  }

  // С 10-й волны — веер из трёх снарядов с шагом 0.26.
  {
    const { player, game } = setup();
    const c = new Enemy('caster', { x: 1200, y: 700, wave: 10 });
    c.shootCd = 0;
    const orbs = [];
    game.combat = {
      spawnEnemyOrb(x, y, angle, opts) {
        orbs.push({ x, y, angle, ...opts });
      },
    };
    game.enemies.push(c);
    c.update(0.001, game);
    assert.equal(c.state, 'windup');
    advance((dt) => c.update(dt, game), 0.72);
    assert.equal(orbs.length, 3);
    const base = c.aimAngle;
    assert.ok(Math.abs(orbs[0].angle - (base - 0.26)) < 1e-9);
    assert.ok(Math.abs(orbs[1].angle - base) < 1e-9);
    assert.ok(Math.abs(orbs[2].angle - (base + 0.26)) < 1e-9);
    void player;
  }
});

test('Глашатай: телеграф-круг и аура усиления/лечения союзников', () => {
  resetEnemyIds();
  const herald = new Enemy('support', { x: 400, y: 400, wave: 7, hpMul: 2, dmgMul: 1.5 });
  assert.equal(herald.kind, 'support');
  assert.equal(herald.name, 'Глашатай');
  assert.equal(herald.xp, 24);
  assert.equal(herald.state, 'approach');
  assert.equal(herald.hover, 10);
  assert.equal(herald.windupDuration, 0.5);
  assert.ok(herald.preferredRange >= 250 && herald.preferredRange <= 330);
  assert.ok(herald.pulseCd >= 2.2 && herald.pulseCd <= 3.6);
  assert.equal(herald.damage, 7.5);
  assert.ok(herald.maxHp >= 72 * 2 * 0.92 - 1e-9 && herald.maxHp <= 72 * 2 * 1.1 + 1e-9);

  const { player, game } = setup();
  player.x = 900;
  player.y = 700;
  const support = new Enemy('support', { x: 1200, y: 700 });
  support.pulseCd = 0;
  const buffed = new Enemy('ground', { x: 1100, y: 700 });
  buffed.maxHp = 100;
  buffed.hp = 50;
  const far = new Enemy('ground', { x: 400, y: 700 });
  far.maxHp = 100;
  far.hp = 50;
  const boss = { isBoss: true, x: 1150, y: 700, radius: 48, hp: 100, maxHp: 100 };
  game.enemies.push(support, buffed, far, boss);

  support.update(0.001, game);
  assert.equal(support.state, 'windup');
  assert.equal(support.telegraphing, true);
  assert.ok(Math.abs(support.stateTimer - 0.5) < 0.01);
  const tel = game.effects.calls.telegraphs.at(-1);
  assert.equal(tel.shape, 'circle');
  assert.equal(tel.follow, support);
  assert.equal(tel.radius, 190);
  assert.equal(tel.source, support);
  assert.ok(game.audio.played.includes('enemyWindup'));

  advance((dt) => support.update(dt, game), 0.52);
  assert.equal(support.state, 'approach');
  assert.equal(support.telegraphing, false);
  assert.ok(game.audio.played.includes('zone'));
  assert.ok(support.pulseCd >= 2.6 && support.pulseCd <= 4.0);

  // Ближний союзник усилен и подлечен на 6% максимума.
  assert.ok(Math.abs(buffed.buffTimer - 4.5) < 0.05);
  assert.equal(buffed.buffSpeed, 1.2);
  assert.equal(buffed.buffDamage, 1.18);
  assert.ok(Math.abs(buffed.hp - 56) < 1e-9);
  assert.ok(Math.abs(buffed.effectiveSpeed() - buffed.speed * 1.2) < 1e-9);
  assert.ok(Math.abs(buffed.effectiveDamage() - buffed.damage * 1.18) < 1e-9);

  // Дальний враг, босс и сам глашатай не получают бафф.
  assert.equal(far.buffTimer, 0);
  assert.equal(far.hp, 50);
  assert.equal(boss.hp, 100);
  assert.equal(support.buffTimer, 0);

  // После истечения баффа бонусы снимаются.
  buffed.buffTimer = 0;
  assert.ok(Math.abs(buffed.effectiveSpeed() - buffed.speed) < 1e-9);
  assert.ok(Math.abs(buffed.effectiveDamage() - buffed.damage) < 1e-9);
});

test('Элита Бездны: ближний удар по площади и дальняя радиальная атака', () => {
  resetEnemyIds();
  const elite = new Enemy('elite', { x: 400, y: 400, wave: 8, hpMul: 2, dmgMul: 1.5 });
  assert.equal(elite.kind, 'elite');
  assert.equal(elite.name, 'Элита Бездны');
  assert.equal(elite.xp, 58);
  assert.equal(elite.isElite, true);
  assert.equal(elite.windupDuration, 0.62);
  assert.equal(elite.slamRadius, 126);
  assert.equal(elite.radialCount, 8);
  assert.equal(elite.damage, 27);
  assert.ok(Math.abs(elite.slamDamage - 27 * 1.35) < 1e-9);
  assert.ok(elite.maxHp >= 230 * 2 * 0.92 - 1e-9 && elite.maxHp <= 230 * 2 * 1.1 + 1e-9);
  assert.ok(elite.radius >= 27 && elite.radius <= 30);
  assert.equal(new Enemy('ground', { x: 0, y: 0 }).isElite, false);

  // Ближний удар по кругу при d < 170.
  {
    const { player, game } = setup();
    player.x = 920;
    player.y = 600; // 120 px
    const el = new Enemy('elite', { x: 800, y: 600, facing: 0 });
    el.attackCd = 0;
    game.enemies.push(el);
    el.update(0.001, game);
    assert.equal(el.state, 'windup');
    assert.equal(el.attackMode, 'slam');
    assert.equal(el.telegraphing, true);
    const tel = game.effects.calls.telegraphs.at(-1);
    assert.equal(tel.shape, 'circle');
    assert.equal(tel.radius, 126);
    assert.equal(tel.color, '236, 72, 153');
    assert.equal(tel.source, el);
    assert.ok(game.audio.played.includes('slamWarn'));
    assert.equal(game.damageEvents.length, 0);

    advance((dt) => el.update(dt, game), 0.64);
    assert.equal(el.state, 'recover');
    // 18 × 1.35 = 24.3 → округляется до 24.
    assert.deepEqual(game.damageEvents, [24]);
    assert.ok(game.audio.played.includes('slam'));
  }

  // Дальняя радиальная атака при 170 <= d < 620.
  {
    const { player, game } = setup();
    player.x = 1100;
    player.y = 600; // 300 px
    const el = new Enemy('elite', { x: 800, y: 600, facing: 0 });
    el.attackCd = 0;
    const orbs = [];
    game.combat = {
      spawnEnemyOrb(x, y, angle, opts) {
        orbs.push({ x, y, angle, ...opts });
      },
    };
    game.enemies.push(el);
    el.update(0.001, game);
    assert.equal(el.state, 'windup');
    assert.equal(el.attackMode, 'radial');
    const tel = game.effects.calls.telegraphs.at(-1);
    assert.equal(tel.shape, 'radial');
    assert.equal(tel.count, 8);
    assert.equal(tel.radius, 520);
    assert.equal(tel.color, '236, 72, 153');
    assert.equal(orbs.length, 0, 'снаряды только после замаха');

    advance((dt) => el.update(dt, game), 0.64);
    assert.equal(el.state, 'recover');
    assert.equal(orbs.length, 8);
    for (const o of orbs) {
      assert.equal(o.speed, 220);
      assert.equal(o.radius, 8);
      assert.equal(o.damage, 18);
      assert.equal(o.range, 760);
      assert.equal(o.rgb, '236, 72, 153');
      assert.equal(o.source, 'elite');
    }
    for (let i = 1; i < 8; i++) {
      let diff = orbs[i].angle - orbs[i - 1].angle;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      assert.ok(Math.abs(diff - Math.PI / 4) < 1e-9, `шаг ${i}: ${diff}`);
    }
    assert.ok(game.audio.played.includes('nova'));
  }

  // Вне досягаемости (d > 620) элита не начинает атаку.
  {
    const { player, game } = setup();
    player.x = 900;
    player.y = 700;
    const el = new Enemy('elite', { x: 150, y: 700 });
    el.attackCd = 0;
    game.enemies.push(el);
    el.update(0.001, game);
    assert.equal(el.state, 'chase');
    assert.equal(game.effects.calls.telegraphs.length, 0);
  }
});

test('EnemyBase.takeDamage: урон, гибель и колбэк onEnemyKilled', () => {
  const { game } = setup();
  const gul = new Enemy('ground', { x: 500, y: 500 });
  gul.maxHp = 100;
  gul.hp = 100;
  game.enemies.push(gul);
  game.onEnemyKilled = () => {
    game.kills++;
    game.waves.killedInWave++;
  };

  const dealt = gul.takeDamage(40, game, { knockback: { x: 100, y: -50 } });
  assert.equal(dealt, 40);
  assert.equal(gul.hp, 60);
  assert.equal(gul.flash, 1);
  assert.equal(game.damageDealt, 40);
  assert.ok(Math.abs(gul.vx - 100) < 1e-9);
  assert.ok(Math.abs(gul.vy + 50) < 1e-9);
  assert.equal(gul.dead, false);

  gul.takeDamage(60, game);
  assert.equal(gul.hp, 0);
  assert.equal(gul.dead, true);
  assert.equal(game.kills, 1);
  assert.equal(game.waves.killedInWave, 1);

  // Мёртвого врага нельзя добить повторно.
  assert.equal(gul.takeDamage(10, game), 0);
  assert.equal(game.kills, 1);
});
