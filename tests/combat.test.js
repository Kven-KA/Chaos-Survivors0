// Тесты боевой системы: стрелы лучника (урон, пробивание, дальность),
// взмах мечника (сектор, отбрасывание, оглушение) и снаряды врагов.

import test from 'node:test';
import assert from 'node:assert/strict';

import { CombatSystem } from '../public/js/game/combat.js';
import { Player } from '../public/js/entities/player.js';
import { Enemy } from '../public/js/entities/enemy.js';
import { resetEnemyIds } from '../public/js/entities/enemyBase.js';
import { makeFx, makeAudio } from './_helpers.js';

function makeCombatWorld(player) {
  const fx = makeFx();
  const audio = makeAudio();
  const game = {
    time: 0,
    effects: fx,
    audio,
    player,
    enemies: [],
    kills: 0,
    damageDealt: 0,
    damageTaken: 0,
    onEnemyKilled(enemy) {
      game.kills++;
      enemy.dead = true;
    },
    onPlayerDamaged(dmg) {
      game.damageTaken += dmg;
    },
    onPlayerDeath() {},
  };
  const combat = new CombatSystem(game);
  return { game, combat, fx, audio };
}

function makeEnemy(kind, x, y, opts = {}) {
  const e = new Enemy(kind, { x, y, facing: 0, wave: 1, hpMul: 1, dmgMul: 1, speedMul: 1, ...opts });
  e.maxHp = opts.maxHp ?? 500;
  e.hp = e.maxHp;
  return e;
}

test('fireArrows: одна стрела летит в сторону прицела с параметрами игрока', () => {
  resetEnemyIds();
  const p = new Player('archer', 500, 500);
  p.facing = 0.75;
  const { game, combat, audio } = makeCombatWorld(p);

  combat.fireArrows(p, game);
  assert.equal(combat.arrows.length, 1);
  const a = combat.arrows[0];
  assert.ok(Math.abs(a.angle - 0.75) < 1e-12);
  assert.ok(Math.abs(a.vx - Math.cos(0.75) * 900) < 1e-9);
  assert.ok(Math.abs(a.vy - Math.sin(0.75) * 900) < 1e-9);
  assert.ok(Math.abs(a.x - (500 + Math.cos(0.75) * (p.radius + 4))) < 1e-9);
  assert.ok(Math.abs(a.y - (500 + Math.sin(0.75) * (p.radius + 4))) < 1e-9);
  assert.equal(a.damage, 24);
  assert.equal(a.rangeLeft, 640);
  assert.equal(a.pierce, 0);
  assert.equal(a.speed, 900);
  assert.ok(audio.played.includes('shoot'));
});

test('fireArrows: «Двойной залп» выпускает две стрелы веером', () => {
  resetEnemyIds();
  const p = new Player('archer', 500, 500);
  p.projectiles = 2;
  p.spread = 0.085;
  p.facing = 0;
  const { game, combat } = makeCombatWorld(p);

  combat.fireArrows(p, game);
  assert.equal(combat.arrows.length, 2);
  const angles = combat.arrows.map((a) => a.angle).sort((x, y) => x - y);
  assert.ok(Math.abs(angles[0] + 0.0425) < 1e-9);
  assert.ok(Math.abs(angles[1] - 0.0425) < 1e-9);
  // Обе стрелы стартуют из одной точки (у лука), но расходятся.
  assert.ok(Math.abs(combat.arrows[0].x - combat.arrows[1].x) < 1e-9);
});

test('стрела попадает во врага на пути, наносит урон и исчезает', () => {
  resetEnemyIds();
  const p = new Player('archer', 500, 500);
  const target = makeEnemy('ground', 600, 500);
  const { game, combat } = makeCombatWorld(p);
  game.enemies.push(target);

  combat.fireArrows(p, game);
  combat.updateArrows(0.05, game); // 45 px — стрела ещё не долетела
  assert.equal(target.hp, 500);
  assert.equal(combat.arrows.length, 1);

  combat.updateArrows(0.05, game); // 90 px — проходит через врага (x≈590–610)
  assert.equal(target.hp, 500 - 24);
  assert.equal(game.damageDealt, 24);
  assert.equal(combat.arrows.length, 0, 'обычная стрела исчезает после попадания');
});

test('«Пробивная стрела»: стрела пробивает несколько врагов с падением урона', () => {
  resetEnemyIds();
  const p = new Player('archer', 500, 500);
  p.pierce = 2;
  const e1 = makeEnemy('ground', 600, 500);
  const e2 = makeEnemy('ground', 700, 500);
  const e3 = makeEnemy('ground', 800, 500);
  const e4 = makeEnemy('ground', 900, 500);
  const { game, combat } = makeCombatWorld(p);
  game.enemies.push(e1, e2, e3, e4);

  combat.fireArrows(p, game);
  let shots = 0;
  while (combat.arrows.length > 0 && shots < 50) {
    combat.updateArrows(0.02, game);
    shots++;
  }

  // Пробивает 2 врагов (pierce 2 → 3 попадания) и исчезает на третьем.
  assert.equal(e1.hp, Math.round(500 - 24));
  assert.equal(e2.hp, Math.round(500 - 24 * 0.8));
  assert.equal(e3.hp, Math.round(500 - 24 * 0.8 * 0.8));
  assert.equal(e4.hp, 500, 'четвёртый враг уже не задет');
  assert.equal(combat.arrows.length, 0);
});

test('стрела не может поразить одного врага дважды и исчезает по дальности', () => {
  resetEnemyIds();
  const p = new Player('archer', 500, 500);
  p.pierce = 2;
  p.range = 200;
  const target = makeEnemy('ground', 560, 500);
  target.radius = 40; // крупная цель, чтобы стрела оставалась внутри несколько тиков
  const { game, combat } = makeCombatWorld(p);
  game.enemies.push(target);

  combat.fireArrows(p, game);
  for (let i = 0; i < 100; i++) combat.updateArrows(0.005, game);
  assert.equal(target.hp, 500 - 24, 'урон нанесён ровно один раз');
  assert.equal(combat.arrows.length, 0, 'стрела исчезла по исчерпании дальности');
  assert.equal(combat.enemyOrbs.length, 0);
});

test('playerSlash: сектор 130° бьёт врагов впереди, но не сзади и не слишком далеко', () => {
  resetEnemyIds();
  const p = new Player('swordsman', 500, 500);
  p.facing = 0;
  const front = makeEnemy('ground', 590, 500); // 90 px впереди — в секторе
  const side = makeEnemy('ground', 500, 570); // 70 px ровно сбоку — вне сектора 130° (±65°)
  const behind = makeEnemy('ground', 410, 500); // сзади — вне сектора
  const far = makeEnemy('ground', 660, 500); // 160 px — дальше радиуса 124 + 0.8r
  for (const e of [front, side, behind, far]) e.knockbackResist = 0; // фиксируем позиции для проверки
  const { game, combat, fx } = makeCombatWorld(p);
  game.enemies.push(front, side, behind, far);

  combat.playerSlash(p, game);
  assert.equal(front.hp, 500 - 42);
  assert.equal(side.hp, 500);
  assert.equal(behind.hp, 500);
  assert.equal(far.hp, 500);
  assert.equal(fx.calls.slashes.length, 1);
  assert.equal(fx.calls.slashes[0].angle, 0);
  assert.equal(fx.calls.slashes[0].range, 124 + 4, 'при попадании взмах чуть длиннее');
  assert.ok(fx.calls.shakes.length >= 1);
});

test('playerSlash: отбрасывание и оглушение от «Сокрушающего удара» + ударная волна', () => {
  resetEnemyIds();
  const p = new Player('swordsman', 500, 500);
  p.facing = 0;
  p.stunOnHit = 0.7;
  p.knockbackMul = 1.5;
  p.hasShockwave = true;
  const enemy = makeEnemy('ground', 580, 500);
  const { game, combat, fx } = makeCombatWorld(p);
  game.enemies.push(enemy);

  combat.playerSlash(p, game);
  assert.equal(enemy.hp, 500 - 42);
  // Импульс: 430 × 1.5 = 645 в сторону от игрока.
  assert.ok(Math.abs(enemy.vx - 645) < 1e-9);
  assert.ok(Math.abs(enemy.vy) < 1e-9);
  assert.equal(enemy.stun, 0.7 * enemy.stunScale);
  assert.equal(fx.calls.rings.length, 1, 'появилась ударная волна');
  assert.ok(enemy.vx !== 0);
});

test('playerSlash: убитый враг уходит в onEnemyKilled', () => {
  resetEnemyIds();
  const p = new Player('swordsman', 500, 500);
  p.facing = 0;
  const enemy = makeEnemy('ground', 580, 500);
  enemy.hp = 30;
  const { game, combat } = makeCombatWorld(p);
  game.enemies.push(enemy);

  combat.playerSlash(p, game);
  assert.equal(enemy.hp, 0);
  assert.equal(enemy.dead, true);
  assert.equal(game.kills, 1);
});

test('снаряды врагов: попадание по игроку, промах и очистка', () => {
  resetEnemyIds();
  const p = new Player('archer', 500, 500);
  const { game, combat, fx } = makeCombatWorld(p);
  p.iframes = 0;

  // Снаряд летит в игрока.
  combat.spawnEnemyOrb(400, 500, 0, { speed: 300, radius: 8.5, damage: 12, source: 'flyer' });
  assert.equal(combat.enemyOrbs.length, 1);
  combat.updateEnemyOrbs(0.2, game); // 60 px: (460,500) — ещё мимо
  assert.equal(p.hp, 120);
  combat.updateEnemyOrbs(0.2, game); // (520,500) — пролетел сквозь игрока (hitR = 17*0.72+8.5 ≈ 20.7)
  assert.equal(p.hp, 108);
  assert.equal(combat.enemyOrbs.length, 0);
  assert.equal(game.damageTaken, 12);
  assert.ok(fx.calls.texts.some((t) => String(t.text).includes('-12')));

  // Снаряд летит мимо.
  p.iframes = 0;
  combat.spawnEnemyOrb(400, 700, 0, { speed: 300, radius: 8.5, damage: 12 });
  for (let i = 0; i < 70; i++) combat.updateEnemyOrbs(0.05, game);
  assert.equal(p.hp, 108, 'снаряд мимо игрока не наносит урон');
  assert.equal(combat.enemyOrbs.length, 0, 'снаряд исчез за пределами арены');

  // clearEnemyProjectiles очищает список.
  combat.spawnEnemyOrb(500, 400, Math.PI / 2, { speed: 10, damage: 5 });
  assert.equal(combat.enemyOrbs.length, 1);
  combat.clearEnemyProjectiles();
  assert.equal(combat.enemyOrbs.length, 0);
});

test('CombatSystem.reset очищает стрелы и снаряды', () => {
  const p = new Player('archer', 500, 500);
  const { game, combat } = makeCombatWorld(p);
  combat.fireArrows(p, game);
  combat.spawnEnemyOrb(300, 300, 0, {});
  assert.equal(combat.arrows.length, 1);
  assert.equal(combat.enemyOrbs.length, 1);
  combat.reset();
  assert.equal(combat.arrows.length, 0);
  assert.equal(combat.enemyOrbs.length, 0);
});
