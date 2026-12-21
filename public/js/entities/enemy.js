// Обычные враги:
//  - ground «Гуль»: преследует игрока, бьёт в ближнем бою после замаха;
//  - flyer «Плакальщик»: держит дистанцию, стреляет самонаводящимися
//    по прицелу снарядами (игрок может уклониться).

import { EnemyBase } from './enemyBase.js';
import { BOUNDS } from '../game/config.js';
import { TAU, rand, randInt, clamp, normAngle, angleDiff } from '../core/utils.js';

export const ENEMY_TYPES = {
  ground: {
    name: 'Гуль',
    baseHp: 44,
    baseSpeed: 112,
    baseDamage: 10,
    xp: 10,
  },
  flyer: {
    name: 'Плакальщик',
    baseHp: 32,
    baseSpeed: 136,
    baseDamage: 6,
    xp: 14,
  },
};

export class Enemy extends EnemyBase {
  constructor(kind, opts) {
    const type = ENEMY_TYPES[kind];
    if (!type) throw new Error(`Unknown enemy kind: ${kind}`);
    const radius = kind === 'ground' ? rand(15.5, 18.5) : 15;
    super(opts.x, opts.y, radius);

    this.kind = kind;
    this.name = type.name;
    this.wave = opts.wave || 1;
    this.dmgMul = opts.dmgMul || 1;
    this.hpMul = opts.hpMul || 1;
    this.facing = opts.facing || 0;
    this.xp = Math.round(type.xp * (Number.isFinite(opts.xpMul) ? opts.xpMul : 1));

    if (kind === 'ground') {
      this.maxHp = type.baseHp * this.hpMul * rand(0.92, 1.1);
      this.hp = this.maxHp;
      this.speed = type.baseSpeed * (opts.speedMul || 1) * rand(0.92, 1.08);
      this.damage = type.baseDamage * this.dmgMul;
      this.state = 'chase';
      this.stateTimer = 0;
      this.attackCd = rand(0.25, 0.9);
      this.windupDuration = 0.4;
      this.lockAngle = this.facing;
      this.lungeHit = false;
    } else {
      this.maxHp = type.baseHp * this.hpMul * rand(0.92, 1.08);
      this.hp = this.maxHp;
      this.speed = type.baseSpeed * (opts.speedMul || 1) * rand(0.92, 1.08);
      this.damage = type.baseDamage * this.dmgMul;
      this.hover = 26;
      this.preferredRange = rand(265, 345);
      this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      this.state = 'approach';
      this.stateTimer = 0;
      this.shootCd = rand(1.2, 2.2);
      this.windupDuration = 0.55;
      this.aimAngle = this.facing;
      this.aimDistance = 300;
    }
  }

  update(dt, game) {
    if (this.dead) return;
    this.decayTimers(dt);

    if (this.kind === 'ground') this.updateGround(dt, game);
    else this.updateFlyer(dt, game);
  }

  // ---------------------------------------------------------------- Гуль
  updateGround(dt, game) {
    const p = game.player;
    this.moveWithKnockback(dt);

    if (this.stun > 0) {
      this.stun -= dt;
      return;
    }

    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const dirX = dx / d;
    const dirY = dy / d;
    this.attackCd -= dt;

    switch (this.state) {
      case 'chase': {
        this.facing = Math.atan2(dy, dx);
        const attackRange = this.radius + p.radius + 24;
        if (d <= attackRange + 26 && this.attackCd <= 0 && !p.dead) {
          this.state = 'windup';
          this.stateTimer = this.windupDuration;
          this.lockAngle = this.facing;
          game.audio.play('enemyWindup');
          break;
        }
        // Лёгкое покачивание траектории, чтобы толпа не шла одной линией.
        const wob = Math.sin(game.time * 2.6 + this.seed) * 0.22;
        const c = Math.cos(wob);
        const s = Math.sin(wob);
        const mx = dirX * c - dirY * s;
        const my = dirX * s + dirY * c;
        this.x += mx * this.speed * dt;
        this.y += my * this.speed * dt;
        break;
      }

      case 'windup': {
        this.stateTimer -= dt;
        // Медленно подаётся вперёд, но направление уже зафиксировано.
        this.x += Math.cos(this.lockAngle) * 28 * dt;
        this.y += Math.sin(this.lockAngle) * 28 * dt;
        if (this.stateTimer <= 0) {
          this.state = 'lunge';
          this.stateTimer = 0.2;
          this.lungeHit = false;
          this.applyImpulse(Math.cos(this.lockAngle) * 380, Math.sin(this.lockAngle) * 380);
          if (Math.hypot(p.x - this.x, p.y - this.y) <= this.radius + p.radius + 28) {
            p.takeDamage(this.damage, game, { source: 'goul' });
            this.lungeHit = true;
          }
        }
        break;
      }

      case 'lunge': {
        this.stateTimer -= dt;
        if (!this.lungeHit && !p.dead) {
          if (Math.hypot(p.x - this.x, p.y - this.y) <= this.radius + p.radius + 18) {
            p.takeDamage(this.damage, game, { source: 'goul' });
            this.lungeHit = true;
          }
        }
        if (this.stateTimer <= 0) {
          this.state = 'recover';
          this.stateTimer = 0.55;
          this.attackCd = 0.35;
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

  separateFromGround(game, dt) {
    let px = 0;
    let py = 0;
    for (const o of game.enemies) {
      if (o === this || o.dead) continue;
      if (o.kind !== 'ground' && !o.isBoss) continue;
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

  // ---------------------------------------------------------------- Плакальщик
  updateFlyer(dt, game) {
    const p = game.player;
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
      // Во время замаха почти не двигается — можно уйти с линии огня.
      this.x += this.strafeDir * -dirY * this.speed * 0.18 * dt;
      this.y += this.strafeDir * dirX * this.speed * 0.18 * dt;
      if (this.stateTimer <= 0) {
        this.fire(game, p);
        this.state = 'approach';
        this.shootCd = rand(2.3, 3.4);
      }
      this.clampToArena(40);
      return;
    }

    // Плавный поворот к игроку
    const da = angleDiff(targetAngle, this.facing);
    this.facing = normAngle(this.facing + da * Math.min(1, dt * 10));

    // Движение: держим дистанцию и кружим вокруг игрока.
    let mx = 0;
    let my = 0;
    if (d > this.preferredRange + 40) {
      mx = dirX;
      my = dirY;
    } else if (d < 205) {
      mx = -dirX * 1.25;
      my = -dirY * 1.25;
      // Уворачиваемся в сторону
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
    this.x += mx * this.speed * dt;
    this.y += my * this.speed * dt;

    // Если упёрлись в стену — меняем направление облёта.
    const m = 46;
    if (this.x < BOUNDS.minX + m || this.x > BOUNDS.maxX - m || this.y < BOUNDS.minY + m || this.y > BOUNDS.maxY - m) {
      if (Math.random() < dt * 4) this.strafeDir *= -1;
    }
    this.clampToArena(40);

    // Стрельба
    this.shootCd -= dt;
    if (this.shootCd <= 0 && d < 580 && !p.dead) {
      this.state = 'windup';
      this.stateTimer = this.windupDuration;
      this.aimAngle = Math.atan2(p.y - (this.y - this.hover), p.x - this.x);
      this.facing = this.aimAngle;
      this.aimDistance = Math.min(520, Math.max(240, d + 30));
      game.audio.play('enemyWindup');
    }
  }

  fire(game, player) {
    const originX = this.x + Math.cos(this.aimAngle) * 18;
    const originY = this.y - this.hover + Math.sin(this.aimAngle) * 18;
    // Целится в текущую позицию игрока, но прицел зафиксирован на замахе:
    // направление берём из aimAngle, чтобы игрок мог уклониться шагом.
    game.combat.spawnEnemyOrb(originX, originY, this.aimAngle, {
      speed: 245,
      radius: 8.5,
      damage: this.damage,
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

  clampToArena(margin) {
    const m = margin ?? 4;
    const lo = BOUNDS.minX + this.radius * 0.6 + m;
    const hiX = BOUNDS.maxX - this.radius * 0.6 - m;
    const hiY = BOUNDS.maxY - this.radius * 0.6 - m;
    if (this.x < lo) {
      this.x = lo;
      this.strafeDir *= -1;
    } else if (this.x > hiX) {
      this.x = hiX;
      this.strafeDir *= -1;
    }
    if (this.y < lo) {
      this.y = lo;
      this.strafeDir *= -1;
    } else if (this.y > hiY) {
      this.y = hiY;
      this.strafeDir *= -1;
    }
  }
}

// Экспорт для тестовых утилит.
export const _enemyInternals = { rand, randInt, TAU };
