// Обычные враги 2.0. Семь визуально и механически разных типов:
//  - ground «Гуль»: ближний бой, замах и рывок;
//  - flyer «Плакальщик»: держит дистанцию, стреляет самонаводящимися сгустками;
//  - runner «Гончая»: очень быстрая, короткий замах;
//  - brute «Громила»: медленный танк, сокрушающий удар по площади;
//  - caster «Культист»: дальний бой, телеграф-линия и веер снарядов;
//  - support «Глашатай»: усиливает и лечит соседних врагов;
//  - elite «Элита Бездны»: танк с дальней радиальной атакой и ударом по площади.

import { EnemyBase } from './enemyBase.js';
import { BOUNDS } from '../game/config.js';
import { TAU, rand, randInt, clamp, normAngle, angleDiff } from '../core/utils.js';

export const ENEMY_TYPES = {
  ground: {
    name: 'Гуль',
    role: 'melee',
    baseHp: 44,
    baseSpeed: 112,
    baseDamage: 10,
    xp: 10,
    radius: [15.5, 18.5],
  },
  flyer: {
    name: 'Плакальщик',
    role: 'ranged',
    baseHp: 32,
    baseSpeed: 136,
    baseDamage: 6,
    xp: 14,
    radius: [14, 16],
    hover: 26,
  },
  runner: {
    name: 'Гончая Хаоса',
    role: 'melee',
    baseHp: 30,
    baseSpeed: 208,
    baseDamage: 8,
    xp: 13,
    radius: [13, 15],
  },
  brute: {
    name: 'Громила',
    role: 'brute',
    baseHp: 138,
    baseSpeed: 78,
    baseDamage: 16,
    xp: 26,
    radius: [23, 26],
  },
  caster: {
    name: 'Культист',
    role: 'ranged',
    baseHp: 54,
    baseSpeed: 104,
    baseDamage: 9,
    xp: 18,
    radius: [15, 17],
  },
  support: {
    name: 'Глашатай',
    role: 'support',
    baseHp: 72,
    baseSpeed: 118,
    baseDamage: 5,
    xp: 24,
    radius: [17, 19],
    hover: 10,
  },
  elite: {
    name: 'Элита Бездны',
    role: 'elite',
    baseHp: 230,
    baseSpeed: 122,
    baseDamage: 18,
    xp: 58,
    radius: [27, 30],
  },
};

function radiusFor(kind) {
  const r = ENEMY_TYPES[kind].radius;
  return rand(r[0], r[1]);
}

export class Enemy extends EnemyBase {
  constructor(kind, opts) {
    const type = ENEMY_TYPES[kind];
    if (!type) throw new Error(`Unknown enemy kind: ${kind}`);
    super(opts.x, opts.y, radiusFor(kind));

    this.kind = kind;
    this.name = type.name;
    this.role = type.role;
    this.wave = opts.wave || 1;
    this.dmgMul = opts.dmgMul || 1;
    this.hpMul = opts.hpMul || 1;
    this.facing = opts.facing || 0;
    this.xp = Math.round(type.xp * (Number.isFinite(opts.xpMul) ? opts.xpMul : 1));
    this.buffTimer = 0;
    this.buffSpeed = 1;
    this.buffDamage = 1;
    this.attackCd = rand(0.25, 0.9);
    this.state = 'chase';
    this.stateTimer = 0;
    this.lockAngle = this.facing;
    this.lungeHit = false;
    this.windupDuration = 0.4;
    this.hover = type.hover || 0;

    this.maxHp = type.baseHp * this.hpMul * rand(0.92, 1.1);
    this.hp = this.maxHp;
    this.speed = type.baseSpeed * (opts.speedMul || 1) * rand(0.92, 1.08);
    this.damage = type.baseDamage * this.dmgMul;

    switch (kind) {
      case 'ground':
        break;
      case 'flyer':
        this.preferredRange = rand(265, 345);
        this.strafeDir = Math.random() < 0.5 ? -1 : 1;
        this.state = 'approach';
        this.shootCd = rand(1.2, 2.2);
        this.windupDuration = 0.55;
        this.aimAngle = this.facing;
        this.aimDistance = 300;
        break;
      case 'runner':
        this.windupDuration = 0.28;
        this.lungeImpulse = 520;
        this.attackCd = rand(0.15, 0.5);
        break;
      case 'brute':
        this.windupDuration = 0.78;
        this.slamRadius = 96;
        this.slamDamage = this.damage * 1.5;
        this.attackCd = rand(0.8, 1.4);
        break;
      case 'caster':
        this.preferredRange = rand(310, 410);
        this.strafeDir = Math.random() < 0.5 ? -1 : 1;
        this.state = 'approach';
        this.shootCd = rand(1.7, 2.8);
        this.windupDuration = 0.7;
        this.aimAngle = this.facing;
        this.burstCount = this.wave >= 10 ? 3 : 1;
        break;
      case 'support':
        this.preferredRange = rand(250, 330);
        this.strafeDir = Math.random() < 0.5 ? -1 : 1;
        this.state = 'approach';
        this.pulseCd = rand(2.2, 3.6);
        this.windupDuration = 0.5;
        break;
      case 'elite':
        this.windupDuration = 0.62;
        this.slamRadius = 126;
        this.slamDamage = this.damage * 1.35;
        this.radialCount = 8;
        this.attackCd = rand(0.6, 1.1);
        this.attackMode = 'radial';
        break;
      default:
        break;
    }
  }

  get isElite() {
    return this.kind === 'elite';
  }

  effectiveSpeed() {
    return this.speed * (this.buffTimer > 0 ? this.buffSpeed : 1) * this.slowFactor();
  }

  effectiveDamage() {
    return this.damage * (this.buffTimer > 0 ? this.buffDamage : 1);
  }

  update(dt, game) {
    if (this.dead) return;
    this.decayTimers(dt);
    if (this.buffTimer > 0) this.buffTimer -= dt;

    switch (this.kind) {
      case 'ground':
        this.updateGround(dt, game);
        break;
      case 'runner':
        this.updateRunner(dt, game);
        break;
      case 'brute':
        this.updateBrute(dt, game);
        break;
      case 'flyer':
        this.updateFlyer(dt, game);
        break;
      case 'caster':
        this.updateCaster(dt, game);
        break;
      case 'support':
        this.updateSupport(dt, game);
        break;
      case 'elite':
        this.updateElite(dt, game);
        break;
      default:
        this.updateGround(dt, game);
    }
  }

  // ---------------------------------------------------------------- общий ближний бой
  meleeChase(dt, game, opts = {}) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const dirX = dx / d;
    const dirY = dy / d;
    this.attackCd -= dt;

    switch (this.state) {
      case 'chase': {
        this.facing = Math.atan2(dy, dx);
        const attackRange = this.radius + p.radius + (opts.reach ?? 24);
        if (d <= attackRange + (opts.extraRange ?? 26) && this.attackCd <= 0 && !p.dead) {
          this.state = 'windup';
          this.stateTimer = this.windupDuration;
          this.lockAngle = this.facing;
          this.telegraphing = true;
          game.audio.play('enemyWindup');
          if (opts.slamRadius) {
            game.effects.telegraph({
              shape: 'circle',
              follow: this,
              radius: opts.slamRadius,
              life: this.windupDuration,
              color: opts.color || '255, 110, 60',
              source: this,
            });
          }
          break;
        }
        const wob = Math.sin(game.time * (opts.wobble ?? 2.6) + this.seed) * 0.22;
        const c = Math.cos(wob);
        const s = Math.sin(wob);
        this.x += (dirX * c - dirY * s) * this.effectiveSpeed() * dt;
        this.y += (dirX * s + dirY * c) * this.effectiveSpeed() * dt;
        break;
      }

      case 'windup': {
        this.stateTimer -= dt;
        this.x += Math.cos(this.lockAngle) * 28 * dt;
        this.y += Math.sin(this.lockAngle) * 28 * dt;
        if (this.stateTimer <= 0) {
          if (opts.slamRadius) {
            this.executeSlam(game, opts);
          } else {
            this.state = 'lunge';
            this.stateTimer = 0.2;
            this.lungeHit = false;
            this.telegraphing = false;
            const impulse = opts.lungeImpulse ?? 380;
            this.applyImpulse(Math.cos(this.lockAngle) * impulse, Math.sin(this.lockAngle) * impulse);
            if (Math.hypot(p.x - this.x, p.y - this.y) <= this.radius + p.radius + 28) {
              p.takeDamage(this.effectiveDamage(), game, { source: this.kind, attacker: this });
              this.lungeHit = true;
            }
          }
        }
        break;
      }

      case 'lunge': {
        this.stateTimer -= dt;
        if (!this.lungeHit && !p.dead) {
          if (Math.hypot(p.x - this.x, p.y - this.y) <= this.radius + p.radius + 18) {
            p.takeDamage(this.effectiveDamage(), game, { source: this.kind, attacker: this });
            this.lungeHit = true;
          }
        }
        if (this.stateTimer <= 0) {
          this.state = 'recover';
          this.stateTimer = opts.recover ?? 0.55;
          this.attackCd = opts.recoverCd ?? 0.35;
        }
        break;
      }

      case 'recover': {
        this.stateTimer -= dt;
        this.facing = Math.atan2(dy, dx);
        if (this.stateTimer <= 0) this.state = 'chase';
        break;
      }

      default:
        this.state = 'chase';
    }

    this.separateFromGround(game, dt);
    this.clampToArena(4);
  }

  executeSlam(game, opts) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    const radius = opts.slamRadius;
    this.telegraphing = false;
    this.state = 'recover';
    this.stateTimer = opts.recover ?? 0.7;
    this.attackCd = opts.recoverCd ?? 0.7;
    game.effects.ring(this.x, this.y, {
      startRadius: radius * 0.3,
      endRadius: radius + 20,
      life: 0.4,
      width: 8,
      color: opts.color || '255, 110, 60',
    });
    game.effects.burst(this.x, this.y, {
      count: 16,
      colors: opts.colors || ['#ff8a4c', '#ffd166', '#7f1d1d'],
      speed: [70, 300],
      life: [0.3, 0.6],
      size: [2, 5],
      type: 'spark',
    });
    game.effects.shake(7);
    game.audio.play('slam');
    if (!p.dead && Math.hypot(p.x - this.x, p.y - this.y) <= radius + p.radius * 0.5) {
      p.takeDamage(opts.slamDamage ?? this.effectiveDamage(), game, { source: this.kind, attacker: this });
    }
  }

  // ---------------------------------------------------------------- Гуль
  updateGround(dt, game) {
    this.moveWithKnockback(dt);
    if (this.stun > 0) {
      this.stun -= dt;
      return;
    }
    this.meleeChase(dt, game, { reach: 24, extraRange: 26, lungeImpulse: 380 });
  }

  // ---------------------------------------------------------------- Гончая
  updateRunner(dt, game) {
    this.moveWithKnockback(dt);
    if (this.stun > 0) {
      this.stun -= dt;
      return;
    }
    this.meleeChase(dt, game, {
      reach: 16,
      extraRange: 18,
      lungeImpulse: this.lungeImpulse || 520,
      recover: 0.32,
      recoverCd: 0.2,
      wobble: 5.2,
    });
  }

  // ---------------------------------------------------------------- Громила
  updateBrute(dt, game) {
    this.moveWithKnockback(dt);
    if (this.stun > 0) {
      this.stun -= dt;
      return;
    }
    this.meleeChase(dt, game, {
      reach: 20,
      extraRange: 16,
      slamRadius: this.slamRadius || 96,
      slamDamage: this.slamDamage,
      color: '255, 120, 70',
      colors: ['#d97706', '#f59e0b', '#7c2d12', '#fde68a'],
      recover: 0.85,
      recoverCd: 0.9,
      wobble: 1.8,
    });
  }

  // ---------------------------------------------------------------- Плакальщик
  updateFlyer(dt, game) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    this.moveWithKnockback(dt);

    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const dirX = dx / d;
    const dirY = dy / d;
    const targetAngle = Math.atan2(dy, dx);

    if (this.stun > 0) {
      this.stun -= dt;
      return;
    }

    if (this.state === 'windup') {
      this.stateTimer -= dt;
      this.facing = this.aimAngle;
      this.x += this.strafeDir * -dirY * this.effectiveSpeed() * 0.18 * dt;
      this.y += this.strafeDir * dirX * this.effectiveSpeed() * 0.18 * dt;
      if (this.stateTimer <= 0) {
        this.fire(game);
        this.state = 'approach';
        this.shootCd = rand(2.3, 3.4);
        this.telegraphing = false;
      }
      this.clampToArena(40);
      return;
    }

    const da = angleDiff(targetAngle, this.facing);
    this.facing = normAngle(this.facing + da * Math.min(1, dt * 10));

    let mx = 0;
    let my = 0;
    if (d > this.preferredRange + 40) {
      mx = dirX;
      my = dirY;
    } else if (d < 205) {
      mx = -dirX * 1.25;
      my = -dirY * 1.25;
      mx += -dirY * this.strafeDir * 0.6;
      my += dirX * this.strafeDir * 0.6;
    } else {
      const pull = clamp((d - this.preferredRange) / 70, -1, 1);
      mx = -dirY * this.strafeDir * 0.9 + dirX * pull * 0.85;
      my = dirX * this.strafeDir * 0.9 + dirY * pull * 0.85;
    }
    const ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
    }
    this.x += mx * this.effectiveSpeed() * dt;
    this.y += my * this.effectiveSpeed() * dt;

    const m = 46;
    if (this.x < BOUNDS.minX + m || this.x > BOUNDS.maxX - m || this.y < BOUNDS.minY + m || this.y > BOUNDS.maxY - m) {
      if (Math.random() < dt * 4) this.strafeDir *= -1;
    }
    this.clampToArena(40);

    this.shootCd -= dt;
    if (this.shootCd <= 0 && d < 580 && !p.dead) {
      this.state = 'windup';
      this.stateTimer = this.windupDuration;
      this.telegraphing = true;
      this.aimAngle = Math.atan2(p.y - (this.y - this.hover), p.x - this.x);
      this.facing = this.aimAngle;
      this.aimDistance = Math.min(520, Math.max(240, d + 30));
      game.effects.telegraph({
        shape: 'lane',
        follow: this,
        x: 0,
        y: -this.hover,
        angle: this.aimAngle,
        length: 520,
        width: 22,
        life: this.windupDuration,
        color: '244, 114, 182',
        source: this,
      });
      game.audio.play('enemyWindup');
    }
  }

  fire(game) {
    const originX = this.x + Math.cos(this.aimAngle) * 18;
    const originY = this.y - this.hover + Math.sin(this.aimAngle) * 18;
    game.combat.spawnEnemyOrb(originX, originY, this.aimAngle, {
      speed: 245,
      radius: 8.5,
      damage: this.effectiveDamage(),
      rgb: '244, 114, 182',
      range: 760,
      source: 'flyer',
    });
    game.audio.play('enemyShoot');
    game.effects.ring(originX, originY, {
      startRadius: 4,
      endRadius: 26,
      life: 0.25,
      width: 3,
      color: '244, 114, 182',
    });
  }

  // ---------------------------------------------------------------- Культист
  updateCaster(dt, game) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    this.moveWithKnockback(dt);
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const targetAngle = Math.atan2(dy, dx);

    if (this.stun > 0) {
      this.stun -= dt;
      return;
    }

    if (this.state === 'windup') {
      this.stateTimer -= dt;
      this.facing = this.aimAngle;
      if (this.stateTimer <= 0) {
        this.fireCaster(game);
        this.state = 'approach';
        this.shootCd = rand(1.9, 2.9);
        this.telegraphing = false;
      }
      this.clampToArena(30);
      return;
    }

    const da = angleDiff(targetAngle, this.facing);
    this.facing = normAngle(this.facing + da * Math.min(1, dt * 6));

    // Держит дистанцию и медленно кружит.
    let mx = 0;
    let my = 0;
    if (d > this.preferredRange + 55) {
      mx = dx / d;
      my = dy / d;
    } else if (d < this.preferredRange - 70) {
      mx = -dx / d;
      my = -dy / d;
    } else {
      mx = (-dy / d) * this.strafeDir * 0.5;
      my = (dx / d) * this.strafeDir * 0.5;
    }
    const ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
    }
    this.x += mx * this.effectiveSpeed() * dt;
    this.y += my * this.effectiveSpeed() * dt;
    this.clampToArena(30);

    this.shootCd -= dt;
    if (this.shootCd <= 0 && d < 650 && !p.dead) {
      this.state = 'windup';
      this.stateTimer = this.windupDuration;
      this.telegraphing = true;
      this.aimAngle = Math.atan2(p.y - this.y, p.x - this.x);
      this.facing = this.aimAngle;
      game.effects.telegraph({
        shape: 'lane',
        follow: this,
        angle: this.aimAngle,
        length: 560,
        width: 26,
        life: this.windupDuration,
        color: '168, 85, 247',
        source: this,
      });
      game.audio.play('enemyWindup');
    }
  }

  fireCaster(game) {
    const count = this.burstCount || 1;
    const spread = count > 1 ? 0.26 : 0;
    for (let i = 0; i < count; i++) {
      const offset = count === 1 ? 0 : (i - (count - 1) / 2) * spread;
      const angle = this.aimAngle + offset;
      game.combat.spawnEnemyOrb(
        this.x + Math.cos(angle) * (this.radius + 8),
        this.y + Math.sin(angle) * (this.radius + 8),
        angle,
        {
          speed: 230,
          radius: 9,
          damage: this.effectiveDamage(),
          rgb: '168, 85, 247',
          range: 720,
          source: 'caster',
        }
      );
    }
    game.audio.play('enemyShoot');
    game.effects.ring(this.x, this.y, {
      startRadius: 5,
      endRadius: 36,
      life: 0.28,
      width: 4,
      color: '168, 85, 247',
    });
  }

  // ---------------------------------------------------------------- Глашатай
  updateSupport(dt, game) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    this.moveWithKnockback(dt);
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;

    if (this.stun > 0) {
      this.stun -= dt;
      return;
    }

    if (this.state === 'windup') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.pulseAura(game);
        this.state = 'approach';
        this.pulseCd = rand(2.6, 4.0);
        this.telegraphing = false;
      }
      this.clampToArena(30);
      return;
    }

    this.facing = Math.atan2(dy, dx);

    let mx = 0;
    let my = 0;
    if (d > this.preferredRange + 50) {
      mx = dx / d;
      my = dy / d;
    } else if (d < this.preferredRange - 60) {
      mx = -dx / d;
      my = -dy / d;
    } else {
      mx = (-dy / d) * this.strafeDir * 0.55;
      my = (dx / d) * this.strafeDir * 0.55;
    }
    this.x += mx * this.effectiveSpeed() * dt;
    this.y += my * this.effectiveSpeed() * dt;
    this.clampToArena(30);

    this.pulseCd -= dt;
    if (this.pulseCd <= 0 && !p.dead) {
      this.state = 'windup';
      this.stateTimer = this.windupDuration;
      this.telegraphing = true;
      game.effects.telegraph({
        shape: 'circle',
        follow: this,
        radius: 190,
        life: this.windupDuration,
        color: '253, 230, 138',
        source: this,
      });
      game.audio.play('enemyWindup');
    }
  }

  pulseAura(game) {
    this.telegraphing = false;
    const radius = 190;
    game.effects.ring(this.x, this.y, {
      startRadius: 20,
      endRadius: radius,
      life: 0.45,
      width: 6,
      color: '253, 230, 138',
    });
    game.audio.play('zone');
    for (const o of game.enemies) {
      if (o === this || o.dead || o.isBoss) continue;
      if (Math.hypot(o.x - this.x, o.y - this.y) <= radius + o.radius) {
        o.buffTimer = 4.5;
        o.buffSpeed = 1.2;
        o.buffDamage = 1.18;
        const heal = o.maxHp * 0.06;
        o.hp = Math.min(o.maxHp, o.hp + heal);
        game.effects.ring(o.x, o.y, {
          startRadius: 4,
          endRadius: 24,
          life: 0.3,
          width: 3,
          color: '253, 230, 138',
        });
      }
    }
  }

  // ---------------------------------------------------------------- Элита
  updateElite(dt, game) {
    const p = typeof game.getTarget === 'function' ? game.getTarget(this) || game.player : game.player;
    this.moveWithKnockback(dt);
    if (this.stun > 0) {
      this.stun -= dt;
      return;
    }
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const toPlayer = Math.atan2(dy, dx);

    if (this.state === 'chase') {
      this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 5));
      this.attackCd -= dt;
      const speed = this.effectiveSpeed();
      if (d > this.radius + p.radius + 30) {
        this.x += Math.cos(toPlayer) * speed * dt;
        this.y += Math.sin(toPlayer) * speed * dt;
      }
      if (this.attackCd <= 0 && !p.dead) {
        if (d < 170) {
          this.attackMode = 'slam';
          this.startEliteSlam(game);
        } else if (d < 620) {
          this.attackMode = 'radial';
          this.startEliteRadial(game);
        }
      }
      this.separateFromGround(game, dt);
      this.clampToArena(4);
      return;
    }

    if (this.state === 'windup') {
      this.stateTimer -= dt;
      this.facing = normAngle(this.facing + angleDiff(toPlayer, this.facing) * Math.min(1, dt * 1.5));
      if (this.stateTimer <= 0) {
        if (this.attackMode === 'slam') this.executeEliteSlam(game);
        else this.executeEliteRadial(game);
      }
      this.clampToArena(4);
      return;
    }

    if (this.state === 'recover') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'chase';
        this.telegraphing = false;
      }
      this.clampToArena(4);
    }
  }

  startEliteSlam(game) {
    this.state = 'windup';
    this.stateTimer = this.windupDuration;
    this.telegraphing = true;
    this.attackCd = 1.1;
    game.effects.telegraph({
      shape: 'circle',
      follow: this,
      radius: this.slamRadius,
      life: this.windupDuration,
      color: '236, 72, 153',
      source: this,
    });
    game.audio.play('slamWarn');
  }

  executeEliteSlam(game) {
    this.telegraphing = false;
    this.state = 'recover';
    this.stateTimer = 0.6;
    this.attackCd = 1.1;
    this.executeSlam(game, {
      slamRadius: this.slamRadius,
      slamDamage: this.slamDamage,
      color: '236, 72, 153',
      colors: ['#ec4899', '#c084fc', '#ffffff'],
      recover: 0.6,
      recoverCd: 1.1,
    });
  }

  startEliteRadial(game) {
    this.state = 'windup';
    this.stateTimer = this.windupDuration;
    this.telegraphing = true;
    this.attackCd = 1.3;
    game.effects.telegraph({
      shape: 'radial',
      follow: this,
      radius: 520,
      count: this.radialCount,
      offset: Math.random() * TAU,
      life: this.windupDuration,
      color: '236, 72, 153',
      source: this,
    });
    game.audio.play('slamWarn');
  }

  executeEliteRadial(game) {
    this.telegraphing = false;
    this.state = 'recover';
    this.stateTimer = 0.55;
    this.attackCd = 1.3;
    const count = this.radialCount || 8;
    const offset = Math.random() * TAU;
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * TAU;
      game.combat.spawnEnemyOrb(
        this.x + Math.cos(a) * (this.radius + 8),
        this.y + Math.sin(a) * (this.radius + 8),
        a,
        {
          speed: 220,
          radius: 8,
          damage: this.effectiveDamage(),
          rgb: '236, 72, 153',
          range: 760,
          source: 'elite',
        }
      );
    }
    game.audio.play('nova');
    game.effects.ring(this.x, this.y, {
      startRadius: this.radius,
      endRadius: 130,
      life: 0.4,
      width: 7,
      color: '236, 72, 153',
    });
  }

  // ---------------------------------------------------------------- окружение
  separateFromGround(game, dt) {
    let px = 0;
    let py = 0;
    for (const o of game.enemies) {
      if (o === this || o.dead) continue;
      if (o.kind === 'flyer' || o.kind === 'caster' || o.kind === 'support') continue;
      if (o.kind !== 'ground' && o.kind !== 'runner' && o.kind !== 'brute' && o.kind !== 'elite' && !o.isBoss) continue;
      const dx = this.x - o.x;
      const dy = this.y - o.y;
      const minD = this.radius + o.radius + (o.isBoss ? 4 : 2);
      const d2 = dx * dx + dy * dy;
      if (d2 < minD * minD && d2 > 0.01) {
        const d = Math.sqrt(d2);
        const push = ((minD - d) / minD) * (o.isBoss ? 240 : 110);
        px += (dx / d) * push;
        py += (dy / d) * push;
      }
    }
    if (px !== 0 || py !== 0) {
      this.x += px * dt;
      this.y += py * dt;
    }
  }

  clampToArena(margin) {
    const m = margin ?? 4;
    const lo = BOUNDS.minX + this.radius * 0.6 + m;
    const hiX = BOUNDS.maxX - this.radius * 0.6 - m;
    const hiY = BOUNDS.maxY - this.radius * 0.6 - m;
    if (this.x < lo) {
      this.x = lo;
      this.strafeDir = (this.strafeDir || 1) * -1;
    } else if (this.x > hiX) {
      this.x = hiX;
      this.strafeDir = (this.strafeDir || 1) * -1;
    }
    if (this.y < lo) {
      this.y = lo;
      this.strafeDir = (this.strafeDir || 1) * -1;
    } else if (this.y > hiY) {
      this.y = hiY;
      this.strafeDir = (this.strafeDir || 1) * -1;
    }
  }
}

// Экспорт для тестовых утилит.
export const _enemyInternals = { rand, randInt, TAU, clamp };
