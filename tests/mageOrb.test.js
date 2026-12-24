// Тесты управляемой сферы мага 2.1: существование и движение, управление
// мышью/правым джойстиком, дальность, периодический урон, мана/усиление,
// три стихии, совместимость улучшений и отсутствие старой снарядной атаки.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Player } from '../public/js/entities/player.js';
import { CLASSES } from '../public/js/entities/classes.js';
import { CombatSystem } from '../public/js/game/combat.js';
import { Enemy } from '../public/js/entities/enemy.js';
import { resetEnemyIds } from '../public/js/entities/enemyBase.js';
import { Input } from '../public/js/core/input.js';
import { BOUNDS, MAGE, MAGE_SPECS, STAT_CAPS } from '../public/js/game/config.js';
import { createUpgradePool, applyUpgrade } from '../public/js/game/upgrades.js';
import { makeFx, makeAudio } from './_helpers.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

function makeOrbWorld(player, input = null) {
  const fx = makeFx();
  const audio = makeAudio();
  const camera = {
    x: 500,
    y: 500,
    zoom: 1,
    cssW: 1280,
    cssH: 720,
    screenToWorld(sx, sy) {
      return {
        x: this.x + (sx - this.cssW / 2) / this.zoom,
        y: this.y + (sy - this.cssH / 2) / this.zoom,
      };
    },
  };
  const game = {
    time: 0,
    state: 'playing',
    player,
    enemies: [],
    kills: 0,
    damageDealt: 0,
    damageTaken: 0,
    damageEvents: [],
    levelUps: [],
    appliedUpgrades: [],
    effects: fx,
    audio,
    camera,
    waves: { killedInWave: 0 },
    onEnemyKilled(enemy) {
      game.kills++;
      enemy.dead = true;
    },
    onLevelUp(level) {
      game.levelUps.push(level);
    },
    onUpgradeApplied(upgrade) {
      game.appliedUpgrades.push(upgrade.id);
    },
    onPlayerDamaged(dmg) {
      game.damageTaken += dmg;
      game.damageEvents.push(dmg);
    },
    onPlayerDeath() {},
    playerSpeedMultiplier: () => 1,
    playerAttackSpeedMultiplier: () => 1,
    damageMultiplier: () => 1,
    input: input || {
      getMove: () => ({ x: 0, y: 0 }),
      getAim: () => null,
    },
  };
  game.combat = new CombatSystem(game);
  return { game, combat: game.combat, fx, audio, camera };
}

function makeEnemy(x, y, opts = {}) {
  resetEnemyIds();
  const e = new Enemy(opts.kind || 'ground', {
    x,
    y,
    facing: 0,
    wave: 1,
    hpMul: 1,
    dmgMul: 1,
    speedMul: 1,
    ...opts,
  });
  e.maxHp = opts.maxHp ?? 500;
  e.hp = e.maxHp;
  e.radius = opts.radius ?? 10;
  return e;
}

function take(player, id) {
  const up = createUpgradePool(player).find((u) => u.id === id);
  assert.ok(up, `улучшение ${id} должно быть в пуле мага`);
  applyUpgrade(player, up);
  return up;
}

test('маг: сфера существует рядом с героем, плавно движется и ограничена дальностью/ареной', () => {
  const p = new Player('mage', 500, 600);
  assert.equal(CLASSES.mage.attackKind, 'sphere');
  assert.equal(p.isMage, true);
  assert.ok(p.sphere, 'у мага должна быть постоянная сфера');
  close(p.getSphereRange(), 430);
  close(
    Math.hypot(p.sphere.x - p.x, p.sphere.y - p.y),
    p.getSphereRange() * MAGE.base.idleDistanceFactor,
    1e-6
  );

  const { game } = makeOrbWorld(p);
  const x0 = p.sphere.x;
  const y0 = p.sphere.y;

  // Плавное движение к точке прицела: не телепорт, а ограниченный шаг.
  p.updateMageSphere(0.1, game, { worldX: 900, worldY: 600, angle: 0, firing: false });
  const moved = Math.hypot(p.sphere.x - x0, p.sphere.y - y0);
  assert.ok(moved > 0);
  assert.ok(moved <= MAGE.base.followSpeed * 0.1 + 1e-9);
  assert.ok(p.sphere.x > x0);
  close(p.sphere.y, y0, 1e-9);

  // Слишком далёкая точка прицела обрезается по радиусу управления.
  p.updateMageSphere(10, game, { worldX: 5000, worldY: 600, angle: 0 });
  close(Math.hypot(p.sphere.x - p.x, p.sphere.y - p.y), p.getSphereRange(), 1e-6);

  // Диагональная точка вне арены: сфера остаётся и в дальности, и в границах.
  p.updateMageSphere(10, game, { worldX: 5000, worldY: 5000, angle: 0 });
  assert.ok(Math.hypot(p.sphere.x - p.x, p.sphere.y - p.y) <= p.getSphereRange() + 1e-6);
  assert.ok(p.sphere.x >= BOUNDS.minX + 8 - 1e-9 && p.sphere.x <= BOUNDS.maxX - 8 + 1e-9);
  assert.ok(p.sphere.y >= BOUNDS.minY + 8 - 1e-9 && p.sphere.y <= BOUNDS.maxY - 8 + 1e-9);

  // Радиус управления ограничен потолком даже после экстремальных улучшений.
  p.range = 5000;
  assert.equal(p.getSphereRange(), STAT_CAPS.mageRange);
  p.updateMageSphere(10, game, { worldX: 10000, worldY: 10000, angle: 0 });
  assert.ok(Math.hypot(p.sphere.x - p.x, p.sphere.y - p.y) <= STAT_CAPS.mageRange + 1e-6);
});

test('маг: мышь на PC задаёт точку прицела, а ЛКМ усиливает сферу за ману', () => {
  const p = new Player('mage', 500, 500);
  const input = new Input(null);
  const { game } = makeOrbWorld(p, input);
  input.game = game;
  input.canvas = { getBoundingClientRect: () => ({ left: 100, top: 50, width: 1280, height: 720 }) };
  // canvas-точка (790, 410) → мир (650, 550) при камере (500, 500).
  input.mouse = { cx: 890, cy: 460, down: true, moved: true };

  const aim = input.getAim(p, game.camera);
  close(aim.worldX, 650);
  close(aim.worldY, 550);
  close(aim.angle, Math.atan2(50, 150));
  assert.equal(aim.firing, true);
  assert.equal(aim.empower, true);
  assert.equal(aim.stick, false);

  const x0 = p.sphere.x;
  const y0 = p.sphere.y;
  p.update(0.1, game);
  close(p.facing, aim.angle);
  assert.ok(p.sphere.x < x0, 'сфера движется к мыши по X');
  assert.ok(p.sphere.y > y0, 'сфера движется к мыши по Y');
  assert.equal(p.empowered, true);
  assert.equal(p.sphere.empowered, true);
  close(p.mana, 100 - 24 * 0.1);

  // Движение мыши без ЛКМ продолжает управлять сферой, но не тратит ману.
  // canvas-точка (540, 310) → мир (400, 450).
  input.mouse = { cx: 640, cy: 360, down: false, moved: true };
  const aim2 = input.getAim(p, game.camera);
  close(aim2.worldX, 400);
  close(aim2.worldY, 450);
  assert.equal(aim2.firing, false);
  assert.equal(aim2.empower, false);

  const bx = p.sphere.x;
  const by = p.sphere.y;
  const manaAfterHold = p.mana;
  p.update(0.1, game);
  assert.ok(p.sphere.x < bx && p.sphere.y < by, 'сфера следует за мышью без усиления');
  assert.equal(p.empowered, false);
  close(p.mana, Math.min(100, manaAfterHold + 9 * 0.1));
});

test('маг: правый джойстик на мобильном задаёт направление и дальность сферы', () => {
  const p = new Player('mage', 500, 500);
  const input = new Input(null);
  const { game } = makeOrbWorld(p, input);
  input.game = game;
  input.aimStick = {
    active: true,
    pointerId: 1,
    x: 0.6,
    y: 0.8,
    len: 1,
    cx: 0,
    cy: 0,
    release: null,
  };

  const aim = input.getAim(p, game.camera);
  close(aim.angle, Math.atan2(0.8, 0.6));
  assert.equal(aim.firing, true);
  assert.equal(aim.stick, true);
  assert.equal(aim.empower, true);
  close(aim.stickLen, 1);

  const y0 = p.sphere.y;
  p.update(0.1, game);
  assert.ok(p.sphere.y > y0, 'сфера движется по направлению правого стика');
  assert.ok(Math.hypot(p.sphere.x - p.x, p.sphere.y - p.y) <= p.getSphereRange() + 1e-6);
  close(p.facing, aim.angle);
  assert.equal(p.empowered, true);
  close(p.mana, 100 - 24 * 0.1);

  // Короткий стик задаёт меньшую дистанцию удержания сферы.
  const p2 = new Player('mage', 500, 500);
  const input2 = new Input(null);
  const world2 = makeOrbWorld(p2, input2);
  input2.aimStick = {
    active: true,
    pointerId: 2,
    x: 0.3,
    y: 0.4,
    len: 0.5,
    cx: 0,
    cy: 0,
    release: null,
  };
  const shortAim = input2.getAim(p2, world2.game.camera);
  close(shortAim.stickLen, 0.5);
  for (let i = 0; i < 80; i++) p2.update(0.05, world2.game);
  close(
    Math.hypot(p2.sphere.x - p2.x, p2.sphere.y - p2.y),
    430 * (0.28 + 0.72 * 0.5),
    1e-6
  );
});

test('маг: сфера периодически наносит урон врагам в области вокруг себя', () => {
  const p = new Player('mage', 500, 600);
  const { game } = makeOrbWorld(p);
  const near = makeEnemy(p.sphere.x + 20, p.sphere.y);
  const far = makeEnemy(p.sphere.x + 200, p.sphere.y);
  game.enemies.push(near, far);

  close(p.getSphereTickInterval(), 0.42);
  p.update(0.19, game); // первый импульс (таймер 0.18)
  assert.equal(near.hp, 500 - 12, 'враг рядом со сферой получает урон');
  assert.equal(far.hp, 500, 'далёкий враг не задет');

  p.update(0.2, game); // интервал ещё не истёк
  assert.equal(near.hp, 488);

  p.update(0.23, game); // следующий импульс
  assert.equal(near.hp, 476);
  assert.equal(far.hp, 500);
});

test('маг: усиление за ману, истощение и восстановление после отпускания', () => {
  const p = new Player('mage', 500, 600);
  const { game } = makeOrbWorld(p);
  const holdAim = () => ({
    worldX: 700,
    worldY: 600,
    angle: 0,
    firing: true,
    empower: true,
  });

  game.input = { getMove: () => ({ x: 0, y: 0 }), getAim: holdAim };
  const baseRadius = p.sphereRadius;
  const baseAttack = p.sphereAttackRadius;
  p.update(0.5, game);
  assert.equal(p.empowered, true);
  assert.equal(p.sphere.empowered, true);
  close(p.mana, 100 - 24 * 0.5);
  close(p.getSphereRadius(), baseRadius * MAGE.empowered.radiusMul);
  close(p.getSphereAttackRadius(), baseAttack * MAGE.empowered.areaMul);
  close(p.sphere.radius, p.getSphereRadius());
  close(p.sphere.attackRadius, p.getSphereAttackRadius());

  // Отпустили — усиление снято, мана восстанавливается.
  game.input = { getMove: () => ({ x: 0, y: 0 }), getAim: () => ({ angle: 0, firing: false }) };
  p.update(1, game);
  assert.equal(p.empowered, false);
  assert.equal(p.sphere.empowered, false);
  close(p.mana, 88 + 9);

  game.input = { getMove: () => ({ x: 0, y: 0 }), getAim: () => null };
  p.update(1, game);
  close(p.mana, 100, 1e-9);

  // Истощение: при нуле маны усиление выключается и не включается,
  // пока способность удерживается, даже после восстановления части маны.
  p.mana = 10;
  game.input = { getMove: () => ({ x: 0, y: 0 }), getAim: holdAim };
  p.update(0.5, game);
  assert.equal(p.mana, 0);
  assert.equal(p.manaExhausted, true);
  assert.equal(p.empowered, false);
  assert.equal(p.sphere.empowered, false);

  p.update(0.2, game);
  close(p.mana, 1.8);
  assert.equal(p.manaExhausted, true);
  assert.equal(p.empowered, false);

  p.update(0.2, game);
  close(p.mana, 3.6);
  assert.equal(p.empowered, false);

  // Отпустили — истощение сбрасывается, затем усиление снова доступно.
  game.input = { getMove: () => ({ x: 0, y: 0 }), getAim: () => ({ angle: 0, firing: false }) };
  p.update(0.1, game);
  assert.equal(p.manaExhausted, false);
  close(p.mana, 4.5);

  game.input = { getMove: () => ({ x: 0, y: 0 }), getAim: () => ({ angle: 0, firing: true }) };
  p.update(0.1, game);
  assert.equal(p.empowered, true);
  close(p.mana, 4.5 - 24 * 0.1);
});

test('маг: три стихии, переключение и бонусы Земли к здоровью/защите', () => {
  assert.deepEqual(MAGE_SPECS, ['fire', 'electric', 'earth']);
  const p = new Player('mage', 500, 600);
  assert.equal(p.getMageSpec().id, 'neutral');
  assert.equal(p.setMageElement('air'), false);

  for (const element of MAGE_SPECS) {
    assert.equal(p.setMageElement(element), true);
    assert.equal(p.getMageSpec().id, element);
  }

  p.setMageElement('earth');
  close(p.maxHp, 112 * 1.2);
  close(p.hp, 112 * 1.2);
  close(p.damageReduction, MAGE.earth.damageReduction);

  // Уход с Земли снимает её бонусы.
  p.setMageElement('fire');
  close(p.maxHp, 112);
  close(p.damageReduction, 0);
  assert.equal(p.getMageSpec().id, 'fire');

  p.setMageElement('earth');
  close(p.maxHp, 112 * 1.2);
  p.setMageElement('neutral');
  close(p.maxHp, 112);
  close(p.damageReduction, 0);
  assert.equal(p.getMageSpec().id, 'neutral');
});

test('маг: Огонь поджигает цели, наносит повышенный урон и усиливает горение', () => {
  const p = new Player('mage', 500, 600);
  p.setMageElement('fire');
  const { game, combat } = makeOrbWorld(p);
  const target = makeEnemy(p.sphere.x + 20, p.sphere.y);
  game.enemies.push(target);

  const res = combat.mageSphereTick(p, game, false);
  assert.equal(res.hits, 1);
  const direct = Math.round(12 * MAGE.fire.damageMul);
  assert.equal(target.hp, 500 - direct);
  assert.ok(target.mageBurn, 'цель должна загореться');
  close(target.mageBurn.timer, MAGE.fire.burnDuration);
  close(target.mageBurn.damage, MAGE.fire.burnDamage);

  // Горение периодически добивает урон.
  const hpBeforeDot = target.hp;
  combat.update(0.25, game);
  assert.equal(target.hp, hpBeforeDot - MAGE.fire.burnDamage);

  // Усиленная сфера бьёт сильнее и поджигает сильнее.
  const target2 = makeEnemy(p.sphere.x + 20, p.sphere.y);
  game.enemies.push(target2);
  combat.mageSphereTick(p, game, true);
  const empoweredDirect = Math.round(12 * MAGE.fire.damageMul * MAGE.empowered.damageMul);
  assert.equal(target2.hp, 500 - empoweredDirect);
  assert.ok(target2.mageBurn.damage > MAGE.fire.burnDamage);
});

test('маг: Электричество оглушает и цепляет молниями, усиление добавляет цели', () => {
  const offsets = [20, 150, 280, 410, 540];

  const p = new Player('mage', 500, 600);
  p.setMageElement('electric');
  p.sphere.x = 700;
  p.sphere.y = 600;
  const world = makeOrbWorld(p);
  const enemies = offsets.map((off) => makeEnemy(700 + off, 600, { maxHp: 1000 }));
  world.game.enemies.push(...enemies);

  const normal = world.combat.mageSphereTick(p, world.game, false);
  assert.equal(normal.hits, 1, 'в область сферы попал только ближайший враг');
  assert.equal(normal.chained, 2, 'базовая цепь электричества задевает 2 дополнительных цели');
  for (const e of enemies.slice(0, 3)) {
    assert.ok(e.hp < 1000, 'первая цель и две цели цепи получили урон');
    assert.ok(e.stun > 0, 'электричество оглушает поражённые цели');
  }
  assert.equal(enemies[3].hp, 1000);
  assert.equal(enemies[4].hp, 1000);

  const p2 = new Player('mage', 500, 600);
  p2.setMageElement('electric');
  p2.sphere.x = 700;
  p2.sphere.y = 600;
  const world2 = makeOrbWorld(p2);
  const enemies2 = offsets.map((off) => makeEnemy(700 + off, 600, { maxHp: 1000 }));
  world2.game.enemies.push(...enemies2);
  const empowered = world2.combat.mageSphereTick(p2, world2.game, true);
  assert.equal(empowered.hits, 1);
  assert.equal(empowered.chained, 4, 'усиление электричества добавляет 2 цели цепи');
  for (const e of enemies2) assert.ok(e.hp < 1000);
});

test('маг: Земля замедляет врагов, даёт щит за импульсы и усиливает выживаемость', () => {
  const p = new Player('mage', 500, 600);
  p.setMageElement('earth');
  const { game, combat } = makeOrbWorld(p);
  p.sphere.x = 700;
  p.sphere.y = 600;
  const target = makeEnemy(720, 600, { maxHp: 500 });
  game.enemies.push(target);
  const baseSpeed = target.effectiveSpeed();

  const res = combat.mageSphereTick(p, game, false);
  assert.equal(res.hits, 1);
  assert.ok(target.hp < 500);
  assert.ok(target.slowTimer > 0);
  close(target.slowMul, MAGE.earth.slowMul);
  close(target.effectiveSpeed(), baseSpeed * MAGE.earth.slowMul);
  assert.ok(p.shield > 0, 'импульс Земли даёт щит');
  close(p.shield, MAGE.earth.shieldPerPulse);

  // Замедление действительно истекает и сбрасывается.
  target.decayTimers(target.slowTimer + 0.01);
  assert.equal(target.slowTimer, 0);
  close(target.slowMul, 1);
  close(target.effectiveSpeed(), baseSpeed);

  // Усиленный импульс даёт больше щита.
  const beforeShield = p.shield;
  combat.mageSphereTick(p, game, true);
  assert.ok(p.shield > beforeShield);
});

test('маг: старая снарядная атака fireBolts и bolt-улучшения не используются', () => {
  const p = new Player('mage', 500, 600);
  const calls = { fireBolts: 0, fireArrows: 0, sphereTicks: 0, lastEmpowered: null };
  const { game } = makeOrbWorld(p);
  game.combat = {
    fireBolts() {
      calls.fireBolts++;
    },
    fireArrows() {
      calls.fireArrows++;
    },
    mageSphereTick(player, g, empowered) {
      calls.sphereTicks++;
      calls.lastEmpowered = empowered;
    },
    playerSlash() {
      assert.fail('маг не должен использовать взмах');
    },
    playerPulse() {
      assert.fail('маг не должен использовать аурный импульс');
    },
  };
  game.input = {
    getMove: () => ({ x: 0, y: 0 }),
    getAim: () => ({ angle: 0.4, firing: true }),
  };
  p.sphere.tickTimer = 0;
  p.update(0.1, game);
  assert.equal(calls.fireBolts, 0, 'fireBolts не должен вызываться');
  assert.equal(calls.fireArrows, 0);
  assert.equal(calls.sphereTicks, 1);
  assert.equal(calls.lastEmpowered, true);

  p.performAttack(game);
  assert.equal(calls.fireBolts, 0);
  assert.equal(calls.fireArrows, 0);
  assert.equal(calls.sphereTicks, 2, 'performAttack мага ведёт в механику сферы');
});

test('маг: общие и сферные улучшения совместимы с уроном, темпом, маной и радиусом', () => {
  const p = new Player('mage', 500, 600);
  p.setMageElement('fire');
  const { game, combat, fx } = makeOrbWorld(p);
  const spec = p.getMageSpec();
  const baseTick = combat.getSphereTickDamage(p, spec, false);
  close(baseTick, 12 * MAGE.fire.damageMul);

  take(p, 'damage');
  close(p.damage, 12 * 1.2);
  close(combat.getSphereTickDamage(p, spec, false), baseTick * 1.2);

  const baseInterval = p.getSphereTickInterval();
  take(p, 'attackSpeed');
  assert.ok(p.getSphereTickInterval() < baseInterval, 'скорость атаки ускоряет импульсы сферы');

  take(p, 'range');
  close(p.range, 430 * 1.18);
  assert.ok(p.getSphereRange() > 430);

  const beforeBurst = combat.getSphereTickDamage(p, spec, false);
  take(p, 'fireBlast');
  close(combat.getSphereTickDamage(p, spec, false), beforeBurst + 4);

  take(p, 'deepReservoir');
  assert.equal(p.maxMana, 140);
  assert.equal(p.mana, 140);
  close(p.manaCostMul, 0.85);
  p.updateMageMana(0.5, { empower: true });
  close(p.mana, 140 - 24 * 0.85 * 0.5);

  // Улучшение «Великая сфера» через игровой applyUpgrade сразу обновляет сферу.
  const attackBefore = p.getSphereAttackRadius();
  const radiusBefore = p.getSphereRadius();
  const greater = createUpgradePool(p).find((u) => u.id === 'greaterSphere');
  assert.ok(greater);
  p.applyUpgrade(greater, game);
  assert.ok(p.getSphereAttackRadius() > attackBefore);
  assert.ok(p.getSphereRadius() > radiusBefore);
  assert.ok(p.sphere.attackRadius > attackBefore);
  assert.ok(p.sphere.radius > radiusBefore);
  assert.ok(fx.calls);
});
