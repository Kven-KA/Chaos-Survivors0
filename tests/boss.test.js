// Тесты боссов: Мясник Бездны (волна 5) и Владыка Хаоса (волна 10).
// Проверяются телеграфы, урон (включая регрессию NaN из-за touchDamage),
// рывок, круговая нова, зоны взрыва, призыв прислужников и вторая фаза.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Boss, BOSS_DEFS } from '../public/js/entities/boss.js';
import { Player } from '../public/js/entities/player.js';
import { makeFx, makeAudio } from './_helpers.js';

function makeBossGame(player) {
  const fx = makeFx();
  const audio = makeAudio();
  const orbs = [];
  const adds = [];
  const game = {
    time: 0,
    effects: fx,
    audio,
    player,
    enemies: [],
    addsAlive: 0,
    damageEvents: [],
    deathCalls: 0,
    combat: {
      spawnEnemyOrb(x, y, angle, opts = {}) {
        const speed = opts.speed ?? 300;
        const o = {
          x,
          y,
          angle,
          ...opts,
          speed,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
        };
        orbs.push(o);
        return o;
      },
    },
    countAdds() {
      return this.addsAlive;
    },
    spawnBossAdd(type, x, y) {
      adds.push({ type, x, y });
      this.enemies.push({ dead: false, isBoss: false });
    },
    onPlayerDamaged(dmg) {
      this.damageEvents.push(dmg);
    },
    onPlayerDeath() {
      this.deathCalls++;
    },
  };
  const tick = (dt) => {
    game.time += dt;
    player.update(dt, { ...game, input: { getMove: () => ({ x: 0, y: 0 }), getAim: () => null } });
  };
  return { game, orbs, adds, fx, audio, tick };
}

function makePlayer(classId, x, y, hp = 100000) {
  const p = new Player(classId, x, y);
  p.maxHp = hp;
  p.hp = hp;
  return p;
}

function advance(fn, seconds, dt = 1 / 120) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) fn(dt);
}

function newBoss(id, opts = {}) {
  const player = makePlayer('archer', 900, 700);
  const h = makeBossGame(player);
  const boss = new Boss(id, { x: 800, y: 600, facing: 0, dmgMul: 1, ...opts });
  return { boss, player, ...h };
}

test('BOSS_DEFS: характеристики мини-босса и финального босса', () => {
  const b = BOSS_DEFS.butcher;
  assert.equal(b.id, 'butcher');
  assert.equal(b.hp, 1250);
  assert.equal(b.radius, 48);
  assert.equal(b.touchDamage, 14);
  assert.equal(b.slamDamage, 26);
  assert.equal(b.slamRadius, 176);
  assert.equal(b.chargeDamage, 24);
  assert.equal(b.chargeLength, 570);
  assert.equal(b.chargeWidth, 94);
  assert.equal(b.chargeDuration, 0.64);
  assert.equal(b.chargeWindup, 0.85);
  assert.equal(b.chargeWindupEnraged, 0.7);
  assert.equal(b.slamWindup, 0.95);
  assert.equal(b.slamWindupEnraged, 0.78);

  const c = BOSS_DEFS.chaoslord;
  assert.equal(c.id, 'chaoslord');
  assert.equal(c.hp, 3600);
  assert.equal(c.radius, 56);
  assert.equal(c.touchDamage, 16);
  assert.equal(c.novaDamage, 14);
  assert.equal(c.novaWindup, 0.88);
  assert.equal(c.novaWindupPhase2, 0.68);
  assert.equal(c.zonesDamage, 24);
  assert.equal(c.zonesRadius, 92);
  assert.equal(c.zonesWindup, 1.15);
  assert.equal(c.zonesCount, 3);
  assert.equal(c.zonesCountPhase2, 5);
  assert.equal(c.slamDamage, 28);
  assert.equal(c.slamRadius, 220);
  assert.equal(c.summonCount, 3);
  assert.equal(c.summonCountPhase2, 4);
});

test('Boss: конструктор, старт с intro-телеграфом и переход в idle', () => {
  const { boss, game, fx } = newBoss('butcher');
  assert.equal(boss.isBoss, true);
  assert.equal(boss.kind, 'boss');
  assert.equal(boss.bossId, 'butcher');
  assert.equal(boss.maxHp, 1250);
  assert.equal(boss.hp, 1250);
  assert.equal(boss.state, 'intro');
  assert.equal(boss.telegraphing, true);
  // Регрессия: touchDamage раньше не копировался из def → урон превращался в NaN.
  assert.equal(boss.touchDamage, 14);

  boss.update(0.5, game);
  assert.equal(boss.state, 'intro');
  boss.update(0.45, game);
  assert.equal(boss.state, 'idle');
  assert.equal(boss.telegraphing, false);

  const lord = new Boss('chaoslord', { x: 800, y: 600, facing: 0 });
  assert.equal(lord.maxHp, 3600);
  assert.equal(lord.touchDamage, 16);
  assert.equal(lord.phase, 1);
  assert.equal(lord.lastAttack, null);
  assert.throws(() => new Boss('dragon', {}), /Unknown boss/);
});

test('Boss: касание наносит конечный урон, пропорциональный dmgMul (регрессия NaN)', () => {
  const player = makePlayer('swordsman', 810, 600);
  const h = makeBossGame(player);
  const boss = new Boss('butcher', { x: 800, y: 600, facing: 0, dmgMul: 1.3 });
  boss.state = 'idle';
  boss.telegraphing = false;
  boss.attackCd = 99;
  boss.update(0.016, h.game);
  assert.deepEqual(h.game.damageEvents, [Math.round(14 * 1.3)]);
  assert.equal(player.hp, 100000 - 18);
  assert.ok(Number.isFinite(player.hp));

  // Владыка Хаоса: 16 × 1.6 = 25.6 → 26
  const player2 = makePlayer('swordsman', 810, 600);
  const h2 = makeBossGame(player2);
  const lord = new Boss('chaoslord', { x: 800, y: 600, facing: 0, dmgMul: 1.6 });
  lord.state = 'idle';
  lord.telegraphing = false;
  lord.attackCd = 99;
  lord.update(0.016, h2.game);
  assert.deepEqual(h2.game.damageEvents, [26]);
  assert.equal(player2.hp, 100000 - 26);
});

test('Мясник: сокрушающий удар по кругу с телеграфом-зоной', () => {
  const player = makePlayer('swordsman', 900, 600); // 100 px от босса
  const h = makeBossGame(player);
  const boss = new Boss('butcher', { x: 800, y: 600, facing: 0, dmgMul: 1.5 });
  boss.state = 'idle';
  boss.attackCd = 0;
  boss.touchCd = 99;
  boss.update(0.016, h.game);

  assert.equal(boss.state, 'slam');
  assert.equal(h.fx.calls.telegraphs.length, 1);
  const tel = h.fx.calls.telegraphs[0];
  assert.equal(tel.shape, 'circle');
  assert.equal(tel.follow, boss);
  assert.equal(tel.radius, BOSS_DEFS.butcher.slamRadius);
  assert.ok(Math.abs(tel.life - 0.95) < 1e-9);
  assert.equal(tel.source, boss);

  // Во время замаха урона ещё нет.
  advance((dt) => boss.update(dt, h.game), 0.9);
  assert.equal(boss.state, 'slam');
  assert.equal(h.game.damageEvents.length, 0);

  // После замаха — удар: 26 × 1.5 = 39 и переход в recover.
  advance((dt) => boss.update(dt, h.game), 0.1);
  assert.equal(boss.state, 'recover');
  assert.deepEqual(h.game.damageEvents, [39]);
  assert.equal(boss.attackCd, 0.6);
  assert.ok(h.fx.calls.rings.length >= 2);
  assert.ok(h.audio.played.includes('slam'));

  // Игрок вне радиуса (за 176 px) не получает урон.
  const player2 = makePlayer('archer', 990, 600); // 190 px
  const h2 = makeBossGame(player2);
  const boss2 = new Boss('butcher', { x: 800, y: 600, facing: 0 });
  boss2.state = 'idle';
  boss2.attackCd = 0;
  boss2.touchCd = 99;
  // Держим игрока на месте: в idle босс подходит, но за 1.0 с лишь ~94 px;
  // вызываем удар напрямую, чтобы проверить именно радиус.
  boss2.startButcherSlam(h2.game);
  advance((dt) => boss2.update(dt, h2.game), 1.0);
  assert.equal(boss2.state, 'recover');
  assert.equal(h2.game.damageEvents.length, 0);
});

test('Мясник: рывок по полосе-телеграфу, урон и дистанция', () => {
  const player = makePlayer('swordsman', 1200, 600); // 400 px вправо от босса
  const h = makeBossGame(player);
  const boss = new Boss('butcher', { x: 800, y: 600, facing: 0, dmgMul: 1 });
  boss.state = 'idle';
  boss.attackCd = 0;
  boss.touchCd = 99;
  boss.update(0.016, h.game);

  assert.equal(boss.state, 'chargeWarn');
  assert.equal(h.fx.calls.telegraphs.length, 1);
  const tel = h.fx.calls.telegraphs[0];
  assert.equal(tel.shape, 'lane');
  assert.equal(tel.follow, boss);
  assert.equal(tel.length, 570);
  assert.equal(tel.width, 94);
  assert.ok(Math.abs(tel.angle) < 1e-6);
  assert.ok(Math.abs(tel.life - 0.85) < 1e-9);

  // Игрок остаётся на пути рывка.
  player.x = 1050;
  player.y = 600;
  const startX = boss.x;
  advance((dt) => boss.update(dt, h.game), 0.8);
  assert.equal(boss.state, 'chargeWarn', 'до конца замаха рывок ещё не начался');
  advance((dt) => boss.update(dt, h.game), 0.06);
  assert.equal(boss.state, 'charge');
  assert.ok(boss.x > startX, 'босс движется по направлению рывка');

  advance((dt) => boss.update(dt, h.game), 1.0);
  assert.equal(boss.state, 'recover');
  assert.deepEqual(h.game.damageEvents, [24], 'урон рывка нанесён ровно один раз');
  const traveled = boss.x - startX;
  // 900 px/с × 0.64 с ≈ 576 px, с допуском на шаг интегрирования.
  assert.ok(traveled > 555 && traveled < 600, `дистанция рывка ${traveled}`);
  assert.equal(boss.chargeHit, true);
  assert.equal(boss.telegraphing, false);
  assert.ok(h.audio.played.includes('charge'));

  // Повторный проход по игроку не наносит второй урон.
  advance((dt) => boss.update(dt, h.game), 0.8);
  assert.deepEqual(h.game.damageEvents, [24]);
});

test('Мясник: рывок упирается в стену арены и не выходит за границы', () => {
  const player = makePlayer('swordsman', 100, 675); // 550 px влево от босса
  const h = makeBossGame(player);
  const boss = new Boss('butcher', { x: 650, y: 675, facing: 0 });
  boss.state = 'idle';
  boss.attackCd = 0;
  boss.touchCd = 99;
  boss.update(0.016, h.game);
  assert.equal(boss.state, 'chargeWarn');
  assert.ok(Math.abs(boss.lockAngle - Math.PI) < 1e-6, 'рывок направлен на игрока (влево)');
  const startX = boss.x;
  advance((dt) => boss.update(dt, h.game), 2.0);
  assert.equal(boss.state, 'recover', 'рывок завершился досрочно о стену');
  // У стены босс останавливается: крampInside(2) оставляет зазор 2 px от края.
  const wallX = 78 + boss.radius * 0.6 + 2;
  assert.ok(Math.abs(boss.x - wallX) < 1e-6, `босс остановлен у стены: ${boss.x} vs ${wallX}`);
  assert.ok(boss.x - startX > -560 && boss.x - startX < -530, 'дистанция меньше полной (576 px)');
  assert.ok(boss.y >= 78 && boss.y <= 1272);
  // Удар о стену: звук 'charge' был при старте рывка, 'slam' не проигрывается (это не слэм).
  assert.ok(h.audio.played.includes('charge'));
  assert.equal(h.game.damageEvents.length, 1, 'игрок на пути рывка получил один удар');
  assert.equal(h.game.damageEvents[0], 24);
});

test('Мясник: ярость при HP ≤ 40% усиливает атаки', () => {
  const player = makePlayer('swordsman', 1200, 600); // 400 px — вне радиуса удара, но в зоне рывка
  const h = makeBossGame(player);
  const boss = new Boss('butcher', { x: 800, y: 600, facing: 0 });
  boss.state = 'idle';
  boss.attackCd = 99;
  boss.touchCd = 99;
  assert.equal(boss.enraged, false);
  boss.hp = Math.floor(boss.maxHp * 0.41);
  boss.update(0.016, h.game);
  assert.equal(boss.enraged, false);

  boss.hp = Math.floor(boss.maxHp * 0.4);
  boss.update(0.016, h.game);
  assert.equal(boss.enraged, true);
  assert.ok(h.fx.calls.texts.some((t) => String(t.text).includes('ЯРОСТЬ')));
  assert.ok(h.audio.played.includes('roar'));

  // В ярости замах рывка короче (0.7 с) и полоса длиннее (×1.1).
  boss.state = 'idle';
  boss.attackCd = 0;
  boss.update(0.016, h.game);
  assert.equal(boss.state, 'chargeWarn');
  const tel = h.fx.calls.telegraphs.at(-1);
  assert.equal(tel.shape, 'lane');
  assert.ok(Math.abs(tel.life - 0.7) < 1e-9);
  assert.ok(Math.abs(tel.length - 570 * 1.1) < 1e-9);
  assert.ok(Math.abs(boss.stateTimer - 0.7) < 0.02);
});

test('Владыка Хаоса: вблизи чередует сокрушающий удар с круговой новой', () => {
  const player = makePlayer('swordsman', 920, 600); // 120 px
  const h = makeBossGame(player);
  const boss = new Boss('chaoslord', { x: 800, y: 600, facing: 0, dmgMul: 1 });
  boss.state = 'idle';
  boss.attackCd = 0;
  boss.touchCd = 99;
  boss.update(0.016, h.game);

  // 1) Первая атака вблизи — сокрушающий удар (круг 220 px).
  assert.equal(boss.state, 'slam');
  assert.equal(boss.lastAttack, 'slam');
  let tel = h.fx.calls.telegraphs.at(-1);
  assert.equal(tel.shape, 'circle');
  assert.equal(tel.follow, boss);
  assert.equal(tel.radius, 220);
  assert.ok(Math.abs(tel.life - 0.95) < 1e-9);

  // Игрок выходит из круга до взрыва — урона нет.
  player.x = 920 + 300;
  advance((dt) => boss.update(dt, h.game), 1.0);
  assert.equal(boss.state, 'recover');
  assert.equal(h.game.damageEvents.length, 0);

  advance((dt) => boss.update(dt, h.game), 0.65);
  assert.equal(boss.state, 'idle');

  // 2) Вблизи после удара — не повторный удар, а круговая нова.
  player.x = boss.x + 120;
  player.y = boss.y;
  boss.attackCd = 0;
  boss.touchCd = 99;
  boss.update(0.016, h.game);
  assert.equal(boss.state, 'cast');
  assert.equal(boss.castKind, 'nova');
  assert.equal(boss.lastAttack, 'nova');
  tel = h.fx.calls.telegraphs.at(-1);
  assert.equal(tel.shape, 'radial');
  assert.equal(tel.count, 11);
  assert.equal(tel.radius, 640);
  assert.ok(Math.abs(tel.life - 0.88) < 1e-9);
  assert.equal(h.orbs.length, 0, 'снаряды появляются только после замаха');

  advance((dt) => boss.update(dt, h.game), 0.9);
  assert.equal(h.orbs.length, 11, 'нова выпускает 11 снарядов по кругу');
  assert.equal(boss.state, 'recover');
  for (let i = 0; i < 11; i++) {
    const o = h.orbs[i];
    assert.equal(o.damage, 14);
    assert.equal(o.source, 'boss');
    assert.ok(Math.abs(Math.hypot(o.vx, o.vy) - 266) < 1e-6);
    assert.ok(Math.abs(o.angle - (boss.castOffset + (i / 11) * Math.PI * 2)) < 1e-9);
  }

  // 3) Снова вблизи — снова удар.
  advance((dt) => boss.update(dt, h.game), 0.55);
  assert.equal(boss.state, 'idle');
  player.x = boss.x + 120;
  player.y = boss.y;
  boss.attackCd = 0;
  boss.touchCd = 99;
  boss.update(0.016, h.game);
  assert.equal(boss.state, 'slam');
  assert.equal(boss.lastAttack, 'slam');
});

test('Владыка Хаоса: удар вблизи наносит урон, если игрок не успел выйти из круга', () => {
  const player = makePlayer('swordsman', 920, 600);
  const h = makeBossGame(player);
  const boss = new Boss('chaoslord', { x: 800, y: 600, facing: 0, dmgMul: 1.25 });
  boss.state = 'idle';
  boss.attackCd = 0;
  boss.touchCd = 99;
  boss.update(0.016, h.game);
  assert.equal(boss.state, 'slam');
  // Стоим на месте — получаем 28 × 1.25 = 35.
  advance((dt) => boss.update(dt, h.game), 1.0);
  assert.deepEqual(h.game.damageEvents, [35]);
  assert.equal(boss.state, 'recover');
});

test('Владыка Хаоса: зоны взрыва — 3 круга в первой фазе, урон при взрыве', () => {
  const player = makePlayer('archer', 900, 700);
  const h = makeBossGame(player);
  const boss = new Boss('chaoslord', { x: 700, y: 500, facing: 0, dmgMul: 1.5 });
  boss.state = 'idle';
  boss.attackCd = 0;
  boss.touchCd = 99;
  boss.patternIndex = 1; // порядок: nova → zones → summon
  boss.lastAttack = 'nova'; // исключаем удар вблизи
  boss.chooseChaosAttack(h.game, 400);

  assert.equal(boss.state, 'cast');
  assert.equal(boss.castKind, 'zones');
  assert.equal(boss.pendingZones.length, 3);
  const teles = h.fx.calls.telegraphs.filter((t) => t.shape === 'circle');
  assert.equal(teles.length, 3);
  for (const t of teles) {
    assert.equal(t.radius, 92);
    assert.equal(t.source, boss);
    assert.ok(t.life >= 1.15 - 1e-9);
  }
  assert.ok(Math.abs(teles[0].x - 900) < 1e-9 && Math.abs(teles[0].y - 700) < 1e-9, 'первая зона — под игроком');
  assert.equal(boss.patternIndex, 2);

  // Игрок остаётся в первой зоне. Таймеры: 1.15, 1.24 и 1.33 с.
  advance((dt) => boss.update(dt, h.game), 1.25);
  assert.equal(boss.pendingZones.length, 1, 'последняя зона взорвётся в 1.33 с');
  assert.deepEqual(h.game.damageEvents, [36], '24 × 1.5 = 36, только первая зона накрыла игрока');
  advance((dt) => boss.update(dt, h.game), 0.15);
  assert.equal(boss.pendingZones.length, 0, 'все зоны взорвались');

  // Если игрок убежал из всех зон — урона нет.
  const player2 = makePlayer('archer', 900, 700);
  const h2 = makeBossGame(player2);
  const boss2 = new Boss('chaoslord', { x: 1500, y: 500, facing: 0 });
  boss2.state = 'idle';
  boss2.castKind = null;
  boss2.patternIndex = 1;
  boss2.lastAttack = 'nova';
  boss2.chooseChaosAttack(h2.game, 400);
  // Уводим игрока далеко за пределы арены размещения зон (но в пределах досягаемости урона нет).
  player2.x = 200;
  player2.y = 1200;
  advance((dt) => boss2.update(dt, h2.game), 1.4);
  assert.equal(boss2.pendingZones.length, 0);
  assert.equal(h2.game.damageEvents.length, 0);
});

test('Владыка Хаоса: призыв прислужников — 3 в первой фазе, 4 во второй', () => {
  const player = makePlayer('archer', 900, 700);
  const h = makeBossGame(player);
  const boss = new Boss('chaoslord', { x: 700, y: 500, facing: 0 });
  boss.state = 'idle';
  boss.patternIndex = 2; // summon
  boss.lastAttack = 'zones';
  boss.chooseChaosAttack(h.game, 400);
  assert.equal(boss.state, 'cast');
  assert.equal(boss.castKind, 'summon');
  assert.equal(boss.pendingSummons.length, 3);
  assert.deepEqual(boss.pendingSummons.map((s) => s.type), ['flyer', 'ground', 'flyer']);
  const teles = h.fx.calls.telegraphs.filter((t) => t.radius === 32);
  assert.equal(teles.length, 3);
  assert.ok(Math.abs(teles[0].life - 0.9) < 1e-9);

  advance((dt) => boss.update(dt, h.game), 1.1);
  assert.equal(boss.pendingSummons.length, 0);
  assert.deepEqual(h.adds.map((a) => a.type), ['flyer', 'ground', 'flyer']);
  for (const a of h.adds) {
    assert.ok(Math.abs(a.x - 700) < 200 && Math.abs(a.y - 500) < 200);
  }

  // Во второй фазе призывается 4 прислужника.
  const h2 = makeBossGame(player);
  const boss2 = new Boss('chaoslord', { x: 700, y: 500, facing: 0 });
  boss2.enterPhase2(h2.game);
  assert.equal(boss2.phase, 2);
  boss2.state = 'idle';
  boss2.patternIndex = 2;
  boss2.lastAttack = 'zones';
  boss2.chooseChaosAttack(h2.game, 400);
  assert.equal(boss2.castKind, 'summon');
  assert.equal(boss2.pendingSummons.length, 4);
  assert.deepEqual(boss2.pendingSummons.map((s) => s.type), ['flyer', 'ground', 'flyer', 'ground']);
  advance((dt) => boss2.update(dt, h2.game), 1.0);
  assert.equal(h2.adds.length, 4);
});

test('Владыка Хаоса: призыв не спамится, если на арене уже достаточно прислужников', () => {
  const player = makePlayer('archer', 900, 700);
  const h = makeBossGame(player);
  const boss = new Boss('chaoslord', { x: 700, y: 500, facing: 0 });
  boss.state = 'idle';
  boss.patternIndex = 2; // должен был быть summon
  boss.lastAttack = 'zones';
  h.game.addsAlive = 3;
  boss.chooseChaosAttack(h.game, 400);
  assert.equal(boss.castKind, 'nova', 'при 3 живых прислужниках summon заменяется нова');
  assert.equal(boss.state, 'cast');
  assert.equal(boss.lastAttack, 'nova');
});

test('Владыка Хаоса: вторая фаза при HP ≤ 50% — усиленные атаки и вторая волна новы', () => {
  const player = makePlayer('archer', 900, 700);
  const h = makeBossGame(player);
  const boss = new Boss('chaoslord', { x: 700, y: 500, facing: 0, dmgMul: 1 });
  boss.state = 'idle';
  boss.attackCd = 99;
  boss.touchCd = 99;
  const orbitBefore = boss.orbitDir;
  boss.hp = boss.maxHp * 0.51;
  boss.update(0.016, h.game);
  assert.equal(boss.phase, 1);

  boss.hp = boss.maxHp * 0.5;
  boss.update(0.016, h.game);
  assert.equal(boss.phase, 2);
  assert.equal(boss.orbitDir, -orbitBefore);
  assert.ok(h.fx.calls.texts.some((t) => String(t.text).includes('ЯРОСТЬ ХАОСА')));
  assert.ok(h.audio.played.includes('roar'));

  // Нова во второй фазе: 14 сфер, замах 0.68 с, скорость 282, затем вторая волна из 7 сфер.
  boss.state = 'idle';
  boss.patternIndex = 0;
  boss.lastAttack = 'slam';
  boss.chooseChaosAttack(h.game, 400);
  assert.equal(boss.castKind, 'nova');
  const tel = h.fx.calls.telegraphs.at(-1);
  assert.equal(tel.shape, 'radial');
  assert.equal(tel.count, 14);
  assert.ok(Math.abs(tel.life - 0.68) < 1e-9);

  advance((dt) => boss.update(dt, h.game), 0.7);
  assert.equal(h.orbs.length, 14);
  for (const o of h.orbs) assert.ok(Math.abs(Math.hypot(o.vx, o.vy) - 282) < 1e-6);
  // Замах 0.68 с: после шага 0.7 с таймер второй волны уже чуть уменьшился.
  assert.ok(Math.abs(boss.secondWaveTimer - 0.46) < 0.03, `secondWaveTimer=${boss.secondWaveTimer}`);
  assert.equal(boss.secondCount, 7);

  advance((dt) => boss.update(dt, h.game), 0.25);
  assert.equal(h.orbs.length, 14, 'вторая волна ещё не вылетела');
  advance((dt) => boss.update(dt, h.game), 0.25);
  assert.equal(h.orbs.length, 21, 'вторая волна добавила 7 сфер');
  assert.equal(boss.secondWaveTimer, 0);

  // Зоны во второй фазе: 5 зон.
  boss.state = 'idle';
  boss.patternIndex = 1;
  boss.lastAttack = 'nova';
  boss.chooseChaosAttack(h.game, 400);
  assert.equal(boss.castKind, 'zones');
  assert.equal(boss.pendingZones.length, 5);
  assert.ok(Math.abs(boss.stateTimer - 0.95) < 1e-9);

  // Удар во второй фазе: радиус 234, замах 0.8 с.
  boss.state = 'idle';
  boss.lastAttack = 'nova';
  boss.chooseChaosAttack(h.game, 100);
  assert.equal(boss.state, 'slam');
  assert.equal(boss.slamRadius, 234);
  assert.ok(Math.abs(boss.stateTimer - 0.8) < 1e-9);
});

test('Владыка Хаоса: призыв и зоны не срабатывают после смерти босса', () => {
  const player = makePlayer('archer', 900, 700);
  const h = makeBossGame(player);
  const boss = new Boss('chaoslord', { x: 700, y: 500, facing: 0 });
  boss.state = 'idle';
  boss.patternIndex = 1;
  boss.lastAttack = 'nova';
  boss.chooseChaosAttack(h.game, 400); // zones
  boss.pendingSummons.push({ type: 'flyer', x: 710, y: 510, timer: 0.1 });
  boss.secondWaveTimer = 0.1;
  boss.secondCount = 7;
  boss.secondOffset = 0;
  boss.dead = true;
  advance((dt) => boss.update(dt, h.game), 0.5);
  assert.equal(h.orbs.length, 0, 'мёртвый босс не выпускает нову');
  assert.equal(h.adds.length, 0, 'мёртвый босс не призывает прислужников');
});
