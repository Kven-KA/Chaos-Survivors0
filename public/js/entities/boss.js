// Боссы:
//  - Мясник Бездны (волна 5, мини-босс): рывок по полосе и сокрушающий удар по кругу;
//  - Ткач Бездны (волна 10, мини-босс): паутина-полосы, выводок и круговая нова;
//  - Владыка Хаоса (волна 15, финальный босс): круговая нова, зоны взрыва,
//    призыв прислужников и ближний удар. Со второй фазы (50% HP) атаки усилены.
// Все особые атаки имеют телеграфы (см. render/effects.js).

import { EnemyBase } from './enemyBase.js';
import { BOUNDS } from '../game/config.js';
import { TAU, rand, clamp, normAngle, angleDiff, damp, pick } from '../core/utils.js';

export const BOSS_DEFS = {
  butcher: {
    id: 'butcher',
    name: 'Мясник Бездны',
    title: 'Мини-босс',
    hp: 1250,
    radius: 48,
    speed: 94,
    xp: 180,
    touchDamage: 14,
    slamDamage: 26,
    slamRadius: 176,
    slamWindup: 0.95,
    slamWindupEnraged: 0.78,
    chargeDamage: 24,
    chargeLength: 570,
    chargeWidth: 94,
    chargeSpeed: 900,
    // 900 px/с × 0.64 с ≈ 576 px — дистанция рывка совпадает с полосой телеграфа (570 px).
    chargeDuration: 0.64,
    chargeWindup: 0.85,
    chargeWindupEnraged: 0.7,
    colorRgb: '255, 96, 56',
  },
  weaver: {
    id: 'weaver',
    name: 'Ткач Бездны',
    title: 'Мини-босс',
    hp: 2400,
    radius: 50,
    speed: 88,
    xp: 320,
    touchDamage: 13,
    colorRgb: '168, 85, 247',
    webDamage: 18,
    webWindup: 0.95,
    webWindupPhase2: 0.75,
    webLength: 560,
    webWidth: 58,
    webCount: 3,
    webCountPhase2: 4,
    broodCount: 3,
    broodCountPhase2: 4,
    broodWindup: 0.9,
    broodWindupPhase2: 0.72,
    novaDamage: 12,
    novaWindup: 0.8,
    novaWindupPhase2: 0.64,
    novaCount: 10,
    novaCountPhase2: 14,
    blinkDistance: 260,
  },
  chaoslord: {
    id: 'chaoslord',
    name: 'Владыка Хаоса',
    title: 'Финальный босс',
    hp: 3600,
    radius: 56,
    speed: 82,
    xp: 600,
    touchDamage: 16,
    colorRgb: '196, 104, 255',
    novaDamage: 14,
    novaWindup: 0.88,
    novaWindupPhase2: 0.68,
    zonesDamage: 24,
    zonesRadius: 92,
    zonesWindup: 1.15,
    zonesWindupPhase2: 0.95,
    zonesCount: 3,
    zonesCountPhase2: 5,
    slamDamage: 28,
    slamRadius: 220,
    slamWindup: 0.95,
    slamWindupPhase2: 0.8,
    summonCount: 3,
    summonCountPhase2: 4,
  },
};

const NOVA_COUNT_P1 = 11;
const NOVA_COUNT_P2 = 14;
const NOVA_SECOND_COUNT = 7;

export class Boss extends EnemyBase {
  constructor(bossId, opts = {}) {
    const def = BOSS_DEFS[bossId];
    if (!def) throw new Error(`Unknown boss: ${bossId}`);
    super(opts.x, opts.y, def.radius);

    this.bossId = bossId;
    this.def = def;
    this.isBoss = true;
    this.kind = 'boss';
    this.name = def.name;
    this.title = def.title;

    const hpMul = Number.isFinite(opts.hpMul) && opts.hpMul > 0 ? opts.hpMul : 1;
    this.maxHp = def.hp * hpMul;
    this.hp = this.maxHp;
    this.speed = def.speed;
    this.xp = Math.round(def.xp * (Number.isFinite(opts.xpMul) ? opts.xpMul : 1));
    this.dmgMul = opts.dmgMul || 1;
    this.touchDamage = def.touchDamage;
    this.facing = opts.facing ?? 0;
    this.knockbackResist = bossId === 'butcher' ? 0.18 : bossId === 'weaver' ? 0.12 : 0.08;
    this.stunScale = bossId === 'butcher' ? 0.15 : bossId === 'weaver' ? 0.12 : 0.08;

    this.state = 'intro';
    this.stateTimer = 0.9;
    this.telegraphing = true;

    if (bossId === 'butcher') {
      this.attackCd = 1.15;
      this.touchCd = 0;
      this.enraged = false;
      this.lockAngle = this.facing;
      this.chargeHit = false;
      this.armSwing = 0;
      this.armTarget = 0;
    } else if (bossId === 'weaver') {
      this.phase = 1;
      this.attackCd = 1.1;
      this.touchCd = 0;
      this.patternIndex = 0;
      this.lastAttack = null;
      this.orbitDir = Math.random() < 0.5 ? -1 : 1;
      this.castKind = null;
      this.castCount = 0;
      this.castOffset = 0;
      this.pendingSummons = [];
      this.blinkCd = 3;
      this.webAngles = [];
    } else {
      this.phase = 1;
      this.attackCd = 1.0;
      this.touchCd = 0;
      this.patternIndex = 0;
      this.lastAttack = null;
      this.orbitDir = Math.random() < 0.5 ? -1 : 1;
      this.castKind = null;
      this.castCount = 0;
      this.castOffset = 0;
      this.secondWaveTimer = 0;
      this.secondCount = 0;
      this.secondOffset = 0;
      this.pendingZones = [];
      this.pendingSummons = [];
    }
  }

  update(dt, game) {
    if (this.dead) return;
    this.decayTimers(dt);
    if (this.bossId === 'butcher') this.updateButcher(dt, game);
    else if (this.bossId === 'weaver') this.updateWeaver(dt, game);
    else this.updateChaosLord(dt, game);
  }

  clampInside(margin = 4) {
    const lo = BOUNDS.minX + this.radius * 0.6 + margin;
    const hiX = BOUNDS.maxX - this.radius * 0.6 - margin;
    const hiY = BOUNDS.maxY - this.radius * 0.6 - margin;
    this.x = clamp(this.x, lo, hiX);
    this.y = clamp(this.y, lo, hiY);
  }

  clearOwnTelegraphs(game) {
    for (const t of game.effects.telegraphs) {
      if (t.source === this) t.life = Math.min(t.life, 0.12);
    }
  }

  // ============================================================ МЯСНИК БЕЗДНЫ
  updateButcher(dt, game) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    const def = this.def;
    this.touchCd = Math.max(0, this.touchCd - dt);

    // Переход в ярость при < 40% HP
    if (!this.enraged && this.hp / this.maxHp <= 0.4) {
      this.enraged = true;
      game.audio.play('roar');
      game.effects.flash('255, 70, 40', 0.22, 3);
      game.effects.shake(11);
      game.effects.ring(this.x, this.y, { startRadius: 30, endRadius: 280, life: 0.6, width: 9, color: '255, 90, 55' });
      game.effects.burst(this.x, this.y, { count: 26, colors: ['#ff7a45', '#ffd166', '#b91c1c'], speed: [100, 380], life: [0.4, 0.9], size: [2, 5], type: 'spark' });
      game.effects.text(this.x, this.y - this.radius - 34, 'ЯРОСТЬ!', { color: '#ff8a5c', size: 26, life: 1.3 });
    }

    this.armSwing = damp(this.armSwing || 0, this.armTarget || 0, 11, dt);

    if (this.stun > 0) {
      this.stun -= dt;
      this.moveWithKnockback(dt);
      return;
    }

    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const toPlayer = Math.atan2(dy, dx);
    const speed = this.speed * (this.enraged ? 1.26 : 1) * this.slowFactor();

    switch (this.state) {
      case 'intro': {
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 5));
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.state = 'idle';
          this.telegraphing = false;
        }
        break;
      }

      case 'idle': {
        this.attackCd -= dt;
        this.armTarget = 0;
        this.moveWithKnockback(dt);
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 7));

        if (d < this.radius + p.radius - 4 && this.touchCd <= 0 && !p.dead) {
          if (p.takeDamage(this.touchDamage * this.dmgMul, game, { source: 'boss' })) this.touchCd = 0.85;
        }

        if (d > this.radius + p.radius + 6) {
          const wob = Math.sin(game.time * 2.2 + this.seed) * 0.24;
          this.x += Math.cos(toPlayer + wob) * speed * dt;
          this.y += Math.sin(toPlayer + wob) * speed * dt;
        }

        if (this.attackCd <= 0 && !p.dead) {
          // Рывок начинается в пределах видимости камеры, чтобы телеграф-полоса
          // не появлялся из-за края экрана.
          if (d < 195) this.startButcherSlam(game);
          else if (d < 610) this.startButcherCharge(game, toPlayer);
        }
        break;
      }

      case 'slam': {
        this.stateTimer -= dt;
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 1.5));
        this.armTarget = 0.9;
        this.moveWithKnockback(dt);
        if (this.stateTimer <= 0) this.executeButcherSlam(game);
        break;
      }

      case 'chargeWarn': {
        this.stateTimer -= dt;
        this.facing = this.lockAngle;
        this.armTarget = -0.2;
        this.moveWithKnockback(dt);
        if (this.stateTimer <= 0) {
          this.state = 'charge';
          this.stateTimer = def.chargeDuration * (this.enraged ? 1.12 : 1);
          this.chargeHit = false;
          this.vx = 0;
          this.vy = 0;
          game.audio.play('charge');
          game.effects.shake(5);
        }
        break;
      }

      case 'charge': {
        this.stateTimer -= dt;
        this.armTarget = 0.3;
        const sp = def.chargeSpeed * (this.enraged ? 1.15 : 1);
        const nx = this.x + Math.cos(this.lockAngle) * sp * dt;
        const ny = this.y + Math.sin(this.lockAngle) * sp * dt;
        this.x = nx;
        this.y = ny;

        // Искры из-под ног
        if (Math.random() < dt * 60) {
          game.effects.burst(this.x - Math.cos(this.lockAngle) * 30, this.y + rand(-16, 16), {
            count: 1,
            colors: ['#ff7a45', '#ffd166', '#7f1d1d'],
            speed: [30, 120],
            life: [0.25, 0.55],
            size: [2, 4.5],
            type: 'ember',
            angle: this.lockAngle + Math.PI,
            spread: 1.2,
          });
        }

        if (!this.chargeHit && !p.dead) {
          if (Math.hypot(p.x - this.x, p.y - this.y) <= this.radius + p.radius + 4) {
            if (p.takeDamage(def.chargeDamage * this.dmgMul, game, { source: 'charge' })) {
              this.chargeHit = true;
            }
          }
        }

        const marginX = BOUNDS.minX + this.radius * 0.6;
        const maxX = BOUNDS.maxX - this.radius * 0.6;
        const marginY = BOUNDS.minY + this.radius * 0.6;
        const maxY = BOUNDS.maxY - this.radius * 0.6;
        const hitWall = this.x < marginX || this.x > maxX || this.y < marginY || this.y > maxY;
        if (hitWall) {
          this.x = clamp(this.x, marginX, maxX);
          this.y = clamp(this.y, marginY, maxY);
        }
        if (hitWall || this.stateTimer <= 0) this.endButcherCharge(game, hitWall);
        break;
      }

      case 'recover': {
        this.stateTimer -= dt;
        this.armTarget = 0;
        this.moveWithKnockback(dt);
        if (this.stateTimer <= 0) this.state = 'idle';
        break;
      }

      default:
        this.state = 'idle';
    }

    this.clampInside(2);
  }

  startButcherSlam(game) {
    const def = this.def;
    const windup = this.enraged ? def.slamWindupEnraged : def.slamWindup;
    this.state = 'slam';
    this.stateTimer = windup;
    this.slamWindup = windup;
    this.telegraphing = true;
    this.attackCd = 1.0;
    game.effects.telegraph({
      shape: 'circle',
      follow: this,
      radius: def.slamRadius,
      life: windup,
      color: '255, 96, 56',
      source: this,
    });
    game.audio.play('slamWarn');
  }

  executeButcherSlam(game) {
    const def = this.def;
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    this.telegraphing = false;
    this.armTarget = -0.4;
    const radius = def.slamRadius;

    game.effects.ring(this.x, this.y, { startRadius: 50, endRadius: radius + 34, life: 0.5, width: 11, color: '255, 110, 60' });
    game.effects.ring(this.x, this.y, { startRadius: 30, endRadius: radius * 0.7, life: 0.35, width: 6, color: '255, 220, 160' });
    game.effects.burst(this.x, this.y, {
      count: 30,
      colors: ['#ff8a4c', '#ffd166', '#7f1d1d', '#fff3c4'],
      speed: [120, 460],
      life: [0.35, 0.8],
      size: [2, 5.5],
      type: 'spark',
    });
    game.effects.burst(this.x, this.y, { count: 8, colors: ['#3b2a2a', '#4b3434'], speed: [20, 120], life: [0.5, 0.9], size: [10, 18], type: 'smoke', drag: 2 });
    game.effects.shake(16);
    game.effects.flash('255, 100, 50', 0.13, 4);
    game.audio.play('slam');

    if (!p.dead && Math.hypot(p.x - this.x, p.y - this.y) <= radius + 4) {
      p.takeDamage(def.slamDamage * this.dmgMul, game, { source: 'slam' });
    }

    this.state = 'recover';
    this.stateTimer = this.enraged ? 0.5 : 0.7;
    this.attackCd = this.enraged ? 0.35 : 0.6;
  }

  startButcherCharge(game, angle) {
    const def = this.def;
    const windup = this.enraged ? def.chargeWindupEnraged : def.chargeWindup;
    this.lockAngle = angle;
    this.state = 'chargeWarn';
    this.stateTimer = windup;
    this.telegraphing = true;
    this.attackCd = 1.0;
    game.effects.telegraph({
      shape: 'lane',
      follow: this,
      angle,
      length: def.chargeLength * (this.enraged ? 1.1 : 1),
      width: def.chargeWidth,
      life: windup,
      color: '255, 96, 56',
      source: this,
    });
    game.audio.play('slamWarn');
  }

  endButcherCharge(game, hitWall) {
    this.state = 'recover';
    this.stateTimer = this.enraged ? 0.6 : 0.8;
    this.attackCd = this.enraged ? 0.35 : 0.6;
    this.telegraphing = false;
    this.vx = 0;
    this.vy = 0;
    if (hitWall) {
      game.effects.shake(9);
      game.effects.burst(this.x, this.y, {
        count: 18,
        colors: ['#a8a29e', '#57534e', '#ffd166'],
        speed: [80, 320],
        life: [0.3, 0.6],
        size: [2, 5],
        type: 'spark',
      });
      game.effects.ring(this.x, this.y, { startRadius: 20, endRadius: 120, life: 0.35, width: 6, color: '200, 190, 180' });
    }
  }

  // ============================================================ ТКАЧ БЕЗДНЫ
  updateWeaver(dt, game) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    const def = this.def;
    this.touchCd = Math.max(0, this.touchCd - dt);
    this.blinkCd = Math.max(0, (this.blinkCd || 0) - dt);

    if (this.phase === 1 && this.hp <= this.maxHp * 0.5) this.enterWeaverPhase2(game);
    this.updatePendingWeaver(dt, game);

    if (this.stun > 0) {
      this.stun -= dt;
      this.moveWithKnockback(dt);
      return;
    }

    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const toPlayer = Math.atan2(dy, dx);
    const enr = this.phase === 2;
    const speed = this.speed * (enr ? 1.22 : 1) * this.slowFactor();
    this.clampInside(2);

    switch (this.state) {
      case 'intro': {
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 5));
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.state = 'idle';
          this.telegraphing = false;
        }
        break;
      }

      case 'idle': {
        this.attackCd -= dt;
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 5));
        this.moveWithKnockback(dt);

        // Держит среднюю дистанцию, кружит и отступает при сближении.
        let mx = 0;
        let my = 0;
        if (d > 420) {
          mx = dx / d;
          my = dy / d;
        } else if (d < 230) {
          mx = -dx / d;
          my = -dy / d;
        } else {
          mx = (-dy / d) * this.orbitDir * 0.65;
          my = (dx / d) * this.orbitDir * 0.65;
        }
        const edge = 150;
        if (this.x < BOUNDS.minX + edge) mx += 1;
        else if (this.x > BOUNDS.maxX - edge) mx -= 1;
        if (this.y < BOUNDS.minY + edge) my += 1;
        else if (this.y > BOUNDS.maxY - edge) my -= 1;
        const ml = Math.hypot(mx, my);
        if (ml > 1) {
          mx /= ml;
          my /= ml;
        }
        this.x += mx * speed * dt;
        this.y += my * speed * dt;

        if (d < this.radius + p.radius - 8 && this.touchCd <= 0 && !p.dead) {
          if (p.takeDamage(this.touchDamage * this.dmgMul, game, { source: 'boss' })) this.touchCd = 0.9;
        }

        if (this.blinkCd <= 0 && d < 190 && !p.dead) {
          this.startWeaverBlink(game, toPlayer);
        } else if (this.attackCd <= 0 && !p.dead) {
          this.chooseWeaverAttack(game, d);
        }
        break;
      }

      case 'cast': {
        this.stateTimer -= dt;
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 1.2));
        this.moveWithKnockback(dt);
        if (this.stateTimer <= 0) this.executeWeaverCast(game);
        break;
      }

      case 'recover': {
        this.stateTimer -= dt;
        this.moveWithKnockback(dt);
        if (this.stateTimer <= 0) {
          this.state = 'idle';
          this.telegraphing = false;
        }
        break;
      }

      default:
        this.state = 'idle';
    }

    this.clampInside(2);
  }

  enterWeaverPhase2(game) {
    this.phase = 2;
    this.orbitDir *= -1;
    this.attackCd = Math.min(this.attackCd, 0.6);
    this.stun = 0;
    game.audio.play('roar');
    game.effects.flash('150, 60, 255', 0.38, 2.4);
    game.effects.shake(15);
    game.effects.ring(this.x, this.y, { startRadius: 30, endRadius: 330, life: 0.8, width: 11, color: '216, 120, 255' });
    game.effects.ring(this.x, this.y, { startRadius: 18, endRadius: 210, life: 0.6, width: 7, color: '255, 240, 255' });
    game.effects.burst(this.x, this.y, {
      count: 30,
      colors: ['#c084fc', '#f0abfc', '#67e8f9', '#ffffff'],
      speed: [100, 380],
      life: [0.45, 0.9],
      size: [2, 5.5],
      type: 'spark',
    });
    game.effects.text(this.x, this.y - this.radius - 40, 'ПАУТИНА ПЛОТНЕЕТ!', { color: '#e9d5ff', size: 25, life: 1.4 });
  }

  chooseWeaverAttack(game, d) {
    if (d < 170 && this.lastAttack !== 'web') {
      this.lastAttack = 'web';
      this.startWeaverWeb(game);
      return;
    }
    const order = ['web', 'brood', 'nova'];
    let key = order[this.patternIndex % 3];
    this.patternIndex++;
    if (key === 'brood' && game.countAdds() >= (this.phase === 2 ? 5 : 4)) key = 'nova';
    this.lastAttack = key;
    if (key === 'web') this.startWeaverWeb(game);
    else if (key === 'brood') this.startWeaverBrood(game);
    else this.startWeaverNova(game);
  }

  startWeaverWeb(game) {
    const def = this.def;
    const enr = this.phase === 2;
    const windup = enr ? def.webWindupPhase2 : def.webWindup;
    const count = enr ? def.webCountPhase2 : def.webCount;
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    const base = Math.atan2(p.y - this.y, p.x - this.x);
    const spread = 0.42;
    this.state = 'cast';
    this.castKind = 'web';
    this.stateTimer = windup;
    this.telegraphing = true;
    this.attackCd = 1.1;
    this.webAngles = [];
    for (let i = 0; i < count; i++) {
      const angle = base + (i - (count - 1) / 2) * spread;
      this.webAngles.push(angle);
      game.effects.telegraph({
        shape: 'lane',
        follow: this,
        angle,
        length: def.webLength,
        width: def.webWidth,
        life: windup,
        color: enr ? '255, 120, 220' : '190, 120, 255',
        source: this,
      });
    }
    game.audio.play('slamWarn');
  }

  executeWeaverWeb(game) {
    const def = this.def;
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    this.telegraphing = false;
    const angles = this.webAngles || [];
    for (const angle of angles) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const dx = p.x - this.x;
      const dy = p.y - this.y;
      const proj = dx * cos + dy * sin;
      if (proj < 0 || proj > def.webLength) continue;
      const perp = Math.abs(-dx * sin + dy * cos);
      if (perp <= def.webWidth * 0.5 + p.radius * 0.6) {
        if (p.takeDamage(def.webDamage * this.dmgMul, game, { source: 'web' })) {
          p.slowTimer = Math.max(p.slowTimer || 0, 1.4);
          p.slowMul = 0.55;
        }
      }
      const ex = this.x + cos * def.webLength;
      const ey = this.y + sin * def.webLength;
      game.effects.ring(ex, ey, {
        startRadius: 8,
        endRadius: 40,
        life: 0.35,
        width: 4,
        color: this.phase === 2 ? '255, 120, 220' : '190, 120, 255',
      });
    }
    game.effects.ring(this.x, this.y, {
      startRadius: this.radius,
      endRadius: 180,
      life: 0.45,
      width: 8,
      color: this.phase === 2 ? '255, 120, 220' : '190, 120, 255',
    });
    game.effects.shake(6);
    game.audio.play('zone');
    this.state = 'recover';
    this.stateTimer = 0.5;
    this.attackCd = this.phase === 2 ? 0.65 : 0.9;
  }

  startWeaverBrood(game) {
    const def = this.def;
    const enr = this.phase === 2;
    const windup = enr ? def.broodWindupPhase2 : def.broodWindup;
    const count = enr ? def.broodCountPhase2 : def.broodCount;
    this.state = 'cast';
    this.castKind = 'brood';
    this.stateTimer = windup;
    this.telegraphing = true;
    this.attackCd = 1.1;
    this.pendingSummons = [];
    const types = enr ? ['runner', 'runner', 'caster', 'runner'] : ['runner', 'runner', 'ground'];
    const baseAngle = Math.random() * TAU;
    for (let i = 0; i < count; i++) {
      const a = baseAngle + (i / count) * TAU;
      const rr = 120 + (i % 2) * 30;
      const x = clamp(this.x + Math.cos(a) * rr, BOUNDS.minX + 78, BOUNDS.maxX - 78);
      const y = clamp(this.y + Math.sin(a) * rr, BOUNDS.minY + 78, BOUNDS.maxY - 78);
      const delay = i * 0.07;
      const life = windup + delay;
      this.pendingSummons.push({ type: types[i % types.length], x, y, timer: life });
      game.effects.telegraph({ shape: 'circle', x, y, radius: 30, life, color: '190, 120, 255', source: this });
    }
    game.audio.play('slamWarn');
  }

  startWeaverNova(game) {
    const def = this.def;
    const enr = this.phase === 2;
    const windup = enr ? def.novaWindupPhase2 : def.novaWindup;
    const count = enr ? def.novaCountPhase2 : def.novaCount;
    this.state = 'cast';
    this.castKind = 'nova';
    this.stateTimer = windup;
    this.castCount = count;
    this.castOffset = Math.random() * TAU;
    this.telegraphing = true;
    this.attackCd = 1.1;
    game.effects.telegraph({
      shape: 'radial',
      follow: this,
      radius: 620,
      count,
      offset: this.castOffset,
      life: windup,
      color: enr ? '255, 120, 220' : '190, 120, 255',
      source: this,
    });
    game.audio.play('slamWarn');
  }

  executeWeaverCast(game) {
    this.telegraphing = false;
    if (this.castKind === 'web') {
      this.executeWeaverWeb(game);
      return;
    }
    if (this.castKind === 'nova') {
      const enr = this.phase === 2;
      const count = this.castCount || 10;
      const offset = this.castOffset || 0;
      for (let i = 0; i < count; i++) {
        const a = offset + (i / count) * TAU;
        game.combat.spawnEnemyOrb(
          this.x + Math.cos(a) * (this.radius + 10),
          this.y + Math.sin(a) * (this.radius + 10),
          a,
          {
            speed: enr ? 252 : 236,
            radius: 8.5,
            damage: this.def.novaDamage * this.dmgMul,
            rgb: enr ? '255, 120, 220' : '190, 120, 255',
            range: 1080,
            source: 'weaver',
          }
        );
      }
      game.effects.ring(this.x, this.y, {
        startRadius: this.radius * 0.5,
        endRadius: 150,
        life: 0.4,
        width: 8,
        color: enr ? '255, 120, 220' : '190, 120, 255',
      });
      game.audio.play('nova');
    }
    this.state = 'recover';
    this.stateTimer = 0.5;
    this.attackCd = this.phase === 2 ? 0.65 : 0.9;
  }

  startWeaverBlink(game, toPlayer) {
    const def = this.def;
    const away = toPlayer + Math.PI + rand(-0.5, 0.5);
    const dist = def.blinkDistance;
    const nx = clamp(this.x + Math.cos(away) * dist, BOUNDS.minX + 110, BOUNDS.maxX - 110);
    const ny = clamp(this.y + Math.sin(away) * dist, BOUNDS.minY + 110, BOUNDS.maxY - 110);
    game.effects.ring(this.x, this.y, { startRadius: 10, endRadius: 90, life: 0.35, width: 6, color: '190, 120, 255' });
    game.effects.burst(this.x, this.y, {
      count: 14,
      colors: ['#c084fc', '#f0abfc', '#ffffff'],
      speed: [50, 220],
      life: [0.25, 0.55],
      size: [2, 4.5],
      type: 'ember',
    });
    this.x = nx;
    this.y = ny;
    game.effects.ring(nx, ny, { startRadius: 10, endRadius: 110, life: 0.4, width: 7, color: '255, 140, 230' });
    game.effects.burst(nx, ny, {
      count: 16,
      colors: ['#c084fc', '#f0abfc', '#ffffff'],
      speed: [60, 260],
      life: [0.3, 0.6],
      size: [2, 5],
      type: 'spark',
    });
    game.audio.play('enemyShoot');
    this.state = 'recover';
    this.stateTimer = 0.35;
    this.blinkCd = this.phase === 2 ? 4.5 : 6;
  }

  updatePendingWeaver(dt, game) {
    if (!this.pendingSummons || !this.pendingSummons.length) return;
    for (let i = this.pendingSummons.length - 1; i >= 0; i--) {
      const s = this.pendingSummons[i];
      s.timer -= dt;
      if (s.timer <= 0) {
        game.spawnBossAdd(s.type, s.x, s.y);
        game.effects.ring(s.x, s.y, { startRadius: 8, endRadius: 48, life: 0.35, width: 4, color: '190, 120, 255' });
        game.effects.burst(s.x, s.y, {
          count: 10,
          colors: ['#c084fc', '#f0abfc', '#ffffff'],
          speed: [40, 190],
          life: [0.25, 0.55],
          size: [2, 4],
          type: 'ember',
        });
        game.audio.play('enemyShoot');
        this.pendingSummons.splice(i, 1);
      }
    }
  }

  // ============================================================ ВЛАДЫКА ХАОСА
  updateChaosLord(dt, game) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    this.touchCd = Math.max(0, this.touchCd - dt);

    if (this.phase === 1 && this.hp <= this.maxHp * 0.5) {
      this.enterPhase2(game);
    }

    this.updatePendingChaos(dt, game);

    if (this.stun > 0) {
      this.stun -= dt;
      this.moveWithKnockback(dt);
      return;
    }

    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const toPlayer = Math.atan2(dy, dx);
    const enr = this.phase === 2;
    const speed = this.speed * (enr ? 1.28 : 1) * this.slowFactor();
    this.clampInside(2);

    switch (this.state) {
      case 'intro': {
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 4.5));
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          this.state = 'idle';
          this.telegraphing = false;
        }
        break;
      }

      case 'idle': {
        this.attackCd -= dt;
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 4.5));
        this.moveWithKnockback(dt);

        // Позиционирование: держится на средней дистанции и кружит.
        let mx = 0;
        let my = 0;
        if (d > 370) {
          mx = dx / d;
          my = dy / d;
        } else if (d < 205) {
          mx = -dx / d;
          my = -dy / d;
        } else {
          mx = (-dy / d) * this.orbitDir * 0.55;
          my = (dx / d) * this.orbitDir * 0.55;
        }
        // Не прижиматься к стенам
        const edge = 150;
        if (this.x < BOUNDS.minX + edge) mx += 1;
        else if (this.x > BOUNDS.maxX - edge) mx -= 1;
        if (this.y < BOUNDS.minY + edge) my += 1;
        else if (this.y > BOUNDS.maxY - edge) my -= 1;
        const ml = Math.hypot(mx, my);
        if (ml > 1) {
          mx /= ml;
          my /= ml;
        }
        this.x += mx * speed * dt;
        this.y += my * speed * dt;

        if (d < this.radius + p.radius - 8 && this.touchCd <= 0 && !p.dead) {
          if (p.takeDamage(this.touchDamage * this.dmgMul, game, { source: 'boss' })) this.touchCd = 0.9;
        }

        if (this.attackCd <= 0 && !p.dead) {
          this.chooseChaosAttack(game, d);
        }
        break;
      }

      case 'slam': {
        this.stateTimer -= dt;
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 1.2));
        this.moveWithKnockback(dt);
        if (this.stateTimer <= 0) this.executeChaosSlam(game);
        break;
      }

      case 'cast': {
        this.stateTimer -= dt;
        this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 1.2));
        this.moveWithKnockback(dt);
        if (this.stateTimer <= 0) this.executeChaosCast(game);
        break;
      }

      case 'recover': {
        this.stateTimer -= dt;
        this.moveWithKnockback(dt);
        if (this.stateTimer <= 0) {
          this.state = 'idle';
          this.telegraphing = false;
        }
        break;
      }

      default:
        this.state = 'idle';
    }
  }

  enterPhase2(game) {
    this.phase = 2;
    this.orbitDir *= -1;
    this.attackCd = Math.min(this.attackCd, 0.55);
    this.stun = 0;
    game.audio.play('roar');
    game.effects.flash('180, 70, 255', 0.42, 2.2);
    game.effects.shake(18);
    game.effects.ring(this.x, this.y, { startRadius: 40, endRadius: 400, life: 0.85, width: 13, color: '255, 90, 160' });
    game.effects.ring(this.x, this.y, { startRadius: 20, endRadius: 270, life: 0.65, width: 9, color: '190, 110, 255' });
    game.effects.burst(this.x, this.y, {
      count: 36,
      colors: ['#f472b6', '#c084fc', '#67e8f9', '#ffffff'],
      speed: [120, 440],
      life: [0.5, 1.0],
      size: [2.5, 6],
      type: 'spark',
    });
    game.effects.text(this.x, this.y - this.radius - 44, 'ЯРОСТЬ ХАОСА!', { color: '#f9a8d4', size: 28, life: 1.5 });
  }

  chooseChaosAttack(game, d) {
    const enr = this.phase === 2;
    // Вблизи босс чередует сокрушающий удар с круговой новой / зонами / призывом,
    // чтобы ближний бой не сводился к одному повторяющемуся удару.
    if (d < 238 && this.lastAttack !== 'slam') {
      this.lastAttack = 'slam';
      this.startChaosSlam(game);
      return;
    }

    const order = ['nova', 'zones', 'summon'];
    let key = order[this.patternIndex % 3];
    this.patternIndex++;

    if (key === 'summon' && game.countAdds() >= (enr ? 4 : 3)) {
      key = 'nova';
    }
    this.lastAttack = key;

    if (key === 'nova') this.startChaosNova(game);
    else if (key === 'zones') this.startChaosZones(game);
    else this.startChaosSummon(game);
  }

  startChaosSlam(game) {
    const def = this.def;
    const enr = this.phase === 2;
    const windup = enr ? def.slamWindupPhase2 : def.slamWindup;
    const radius = enr ? def.slamRadius + 14 : def.slamRadius;
    this.slamRadius = radius;
    this.state = 'slam';
    this.stateTimer = windup;
    this.telegraphing = true;
    this.attackCd = 1.4;
    game.effects.telegraph({
      shape: 'circle',
      follow: this,
      radius,
      life: windup,
      color: enr ? '255, 100, 170' : '190, 110, 255',
      source: this,
    });
    game.audio.play('slamWarn');
  }

  executeChaosSlam(game) {
    const def = this.def;
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    const radius = this.slamRadius;
    this.telegraphing = false;
    game.effects.ring(this.x, this.y, { startRadius: 50, endRadius: radius + 36, life: 0.55, width: 12, color: '220, 120, 255' });
    game.effects.ring(this.x, this.y, { startRadius: 30, endRadius: radius * 0.7, life: 0.4, width: 7, color: '255, 230, 255' });
    game.effects.burst(this.x, this.y, {
      count: 30,
      colors: ['#c084fc', '#f472b6', '#67e8f9', '#ffffff'],
      speed: [120, 460],
      life: [0.35, 0.85],
      size: [2, 5.5],
      type: 'spark',
    });
    game.effects.shake(15);
    game.audio.play('slam');

    if (!p.dead && Math.hypot(p.x - this.x, p.y - this.y) <= radius + 4) {
      p.takeDamage(def.slamDamage * this.dmgMul, game, { source: 'slam' });
    }

    this.state = 'recover';
    this.stateTimer = 0.6;
    this.attackCd = this.phase === 2 ? 0.7 : 1.0;
  }

  startChaosNova(game) {
    const def = this.def;
    const enr = this.phase === 2;
    const windup = enr ? def.novaWindupPhase2 : def.novaWindup;
    const count = enr ? NOVA_COUNT_P2 : NOVA_COUNT_P1;
    this.state = 'cast';
    this.castKind = 'nova';
    this.stateTimer = windup;
    this.castCount = count;
    this.castOffset = Math.random() * TAU;
    this.telegraphing = true;
    this.attackCd = 1.2;
    game.effects.telegraph({
      shape: 'radial',
      follow: this,
      radius: 640,
      count,
      offset: this.castOffset,
      life: windup,
      color: enr ? '255, 100, 170' : '200, 110, 255',
      source: this,
    });
    game.audio.play('slamWarn');
  }

  fireRadialRing(game, count, offset) {
    const enr = this.phase === 2;
    const speed = enr ? 282 : 266;
    const startR = this.radius + 12;
    const rgb = enr ? '255, 100, 170' : '190, 110, 255';
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * TAU;
      game.combat.spawnEnemyOrb(this.x + Math.cos(a) * startR, this.y + Math.sin(a) * startR, a, {
        speed,
        radius: 9.5,
        damage: this.def.novaDamage * this.dmgMul,
        rgb,
        range: 1150,
        source: 'boss',
      });
    }
  }

  startChaosZones(game) {
    const def = this.def;
    const enr = this.phase === 2;
    const windup = enr ? def.zonesWindupPhase2 : def.zonesWindup;
    const count = enr ? def.zonesCountPhase2 : def.zonesCount;
    const radius = def.zonesRadius;
    const color = enr ? '255, 90, 150' : '190, 100, 255';

    this.state = 'cast';
    this.castKind = 'zones';
    this.stateTimer = windup;
    this.telegraphing = true;
    this.attackCd = 1.1;
    this.pendingZones = [];

    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    const px = p.x;
    const py = p.y;
    const placed = [];

    for (let i = 0; i < count; i++) {
      let tx = px;
      let ty = py;
      if (i > 0) {
        let ok = false;
        for (let tries = 0; tries < 18 && !ok; tries++) {
          const a = Math.random() * TAU;
          const rr = rand(125, 260);
          tx = clamp(px + Math.cos(a) * rr, BOUNDS.minX + radius * 0.7, BOUNDS.maxX - radius * 0.7);
          ty = clamp(py + Math.sin(a) * rr, BOUNDS.minY + radius * 0.7, BOUNDS.maxY - radius * 0.7);
          ok = placed.every((q) => Math.hypot(q.x - tx, q.y - ty) > radius * 1.55);
        }
      }
      placed.push({ x: tx, y: ty });
      const delay = i * 0.09;
      const life = windup + delay;
      this.pendingZones.push({ x: tx, y: ty, radius, timer: life, exploded: false });
      game.effects.telegraph({ shape: 'circle', x: tx, y: ty, radius, life, color, source: this });
    }
    game.audio.play('slamWarn');
  }

  startChaosSummon(game) {
    const def = this.def;
    const enr = this.phase === 2;
    const windup = enr ? 0.75 : 0.9;
    const count = enr ? def.summonCountPhase2 : def.summonCount;
    const types = enr ? ['flyer', 'ground', 'flyer', 'ground'] : ['flyer', 'ground', 'flyer'];

    this.state = 'cast';
    this.castKind = 'summon';
    this.stateTimer = windup;
    this.telegraphing = true;
    this.attackCd = 1.2;
    this.pendingSummons = [];

    const baseAngle = Math.random() * TAU;
    for (let i = 0; i < count; i++) {
      const a = baseAngle + (i / count) * TAU;
      const rr = 118 + (i % 2) * 34;
      const x = clamp(this.x + Math.cos(a) * rr, BOUNDS.minX + 78, BOUNDS.maxX - 78);
      const y = clamp(this.y + Math.sin(a) * rr, BOUNDS.minY + 78, BOUNDS.maxY - 78);
      const delay = i * 0.06;
      const life = windup + delay;
      this.pendingSummons.push({ type: types[i % types.length], x, y, timer: life });
      game.effects.telegraph({ shape: 'circle', x, y, radius: 32, life, color: '110, 220, 255', source: this });
    }
    game.audio.play('slamWarn');
  }

  executeChaosCast(game) {
    const enr = this.phase === 2;
    this.telegraphing = false;

    if (this.castKind === 'nova') {
      this.fireRadialRing(game, this.castCount, this.castOffset);
      game.effects.ring(this.x, this.y, {
        startRadius: this.radius * 0.5,
        endRadius: 165,
        life: 0.45,
        width: 9,
        color: enr ? '255, 100, 170' : '200, 110, 255',
      });
      game.audio.play('nova');
      game.effects.shake(7);
      if (enr) {
        // Вторая, разреженная волна сфер в шахматном порядке.
        this.secondWaveTimer = 0.46;
        this.secondCount = NOVA_SECOND_COUNT;
        this.secondOffset = this.castOffset + Math.PI / this.castCount;
      }
    }

    this.state = 'recover';
    this.stateTimer = this.castKind === 'zones' ? 0.45 : 0.5;
    this.attackCd = enr ? 0.7 : 1.0;
  }

  updatePendingChaos(dt, game) {
    // Вторая волна новы
    if (this.secondWaveTimer > 0) {
      this.secondWaveTimer -= dt;
      if (this.secondWaveTimer <= 0 && !this.dead) {
        this.secondWaveTimer = 0;
        this.fireRadialRing(game, this.secondCount, this.secondOffset);
        game.effects.ring(this.x, this.y, {
          startRadius: this.radius * 0.5,
          endRadius: 150,
          life: 0.4,
          width: 7,
          color: '255, 100, 170',
        });
        game.audio.play('enemyShoot');
      }
    }

    // Зоны взрыва
    if (this.pendingZones.length) {
      const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
      for (let i = this.pendingZones.length - 1; i >= 0; i--) {
        const z = this.pendingZones[i];
        z.timer -= dt;
        if (z.timer <= 0) {
          if (!z.exploded) {
            z.exploded = true;
            if (!p.dead && Math.hypot(p.x - z.x, p.y - z.y) <= z.radius + 2) {
              p.takeDamage(this.def.zonesDamage * this.dmgMul, game, { source: 'zone' });
            }
            const color = this.phase === 2 ? '255, 90, 150' : '190, 110, 255';
            game.effects.ring(z.x, z.y, { startRadius: z.radius * 0.3, endRadius: z.radius + 18, life: 0.42, width: 9, color });
            game.effects.ring(z.x, z.y, { startRadius: z.radius * 0.15, endRadius: z.radius * 0.75, life: 0.32, width: 5, color: '255, 235, 255' });
            game.effects.burst(z.x, z.y, {
              count: 16,
              colors: ['#f472b6', '#c084fc', '#67e8f9', '#ffffff'],
              speed: [80, 320],
              life: [0.3, 0.65],
              size: [2, 5],
              type: 'spark',
            });
            game.effects.shake(5);
            game.audio.play('zoneBoom');
          }
          this.pendingZones.splice(i, 1);
        }
      }
    }

    // Призыв прислужников
    if (this.pendingSummons.length) {
      for (let i = this.pendingSummons.length - 1; i >= 0; i--) {
        const s = this.pendingSummons[i];
        s.timer -= dt;
        if (s.timer <= 0) {
          game.spawnBossAdd(s.type, s.x, s.y);
          game.effects.ring(s.x, s.y, { startRadius: 8, endRadius: 52, life: 0.4, width: 5, color: '110, 220, 255' });
          game.effects.burst(s.x, s.y, {
            count: 12,
            colors: ['#c084fc', '#67e8f9', '#ffffff'],
            speed: [50, 220],
            life: [0.3, 0.6],
            size: [2, 4.5],
            type: 'ember',
          });
          game.audio.play('enemyShoot');
          this.pendingSummons.splice(i, 1);
        }
      }
    }
  }
}

export const _bossInternals = { pick, rand };
