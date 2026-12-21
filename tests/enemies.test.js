// Тесты обычных врагов: Гуль (наземный ближний бой) и Плакальщик (летающий дальний бой).

import test from 'node:test';
import assert from 'node:assert/strict';

import { Enemy, ENEMY_TYPES } from '../public/js/entities/enemy.js';
import { resetEnemyIds } from '../public/js/entities/enemyBase.js';
import { Player } from '../public/js/entities/player.js';
import { makeGame } from './_helpers.js';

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

test('ENEMY_TYPES: два типа врагов с разными ролями', () => {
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
  assert.ok(f.maxHp >= 32 * 2 * 0.92 - 1e-9 && f.maxHp <= 32 * 2 * 1.08 + 1e-9);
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
