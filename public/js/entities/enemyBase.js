// Базовый класс врага: здоровье, вспышка урона, отбрасывание, оглушение.
// Наследуется обычными врагами (Enemy) и боссами (Boss).

import { BOUNDS } from '../game/config.js';
import { clamp } from '../core/utils.js';

let nextEnemyId = 1;

export function resetEnemyIds() {
  nextEnemyId = 1;
}

export class EnemyBase {
  constructor(x, y, radius) {
    this.id = nextEnemyId++;
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.vx = 0;
    this.vy = 0;
    this.hp = 1;
    this.maxHp = 1;
    this.flash = 0;
    this.stun = 0;
    this.stunScale = 1;
    this.slowTimer = 0;
    this.slowMul = 1;
    this.knockbackResist = 1;
    this.dead = false;
    this.isBoss = false;
    this.facing = 0;
    this.seed = Math.random() * 100;
    this.xp = 10;
    this.kind = 'enemy';
    this.state = 'idle';
    this.stateTimer = 0;
    this.telegraphing = false;
  }

  // Толчок/отбрасывание (импульс, затухает в moveWithKnockback).
  applyImpulse(vx, vy) {
    this.vx += vx * this.knockbackResist;
    this.vy += vy * this.knockbackResist;
  }

  moveWithKnockback(dt) {
    if (this.vx === 0 && this.vy === 0) return;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const decay = Math.exp(-7.5 * dt);
    this.vx *= decay;
    this.vy *= decay;
    if (Math.abs(this.vx) < 1) this.vx = 0;
    if (Math.abs(this.vy) < 1) this.vy = 0;
    this.x = clamp(this.x, BOUNDS.minX + this.radius * 0.6, BOUNDS.maxX - this.radius * 0.6);
    this.y = clamp(this.y, BOUNDS.minY + this.radius * 0.6, BOUNDS.maxY - this.radius * 0.6);
  }

  decayTimers(dt) {
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 5);
    if (this.slowTimer > 0) {
      this.slowTimer = Math.max(0, this.slowTimer - dt);
      if (this.slowTimer <= 0) this.slowMul = 1;
    }
  }

  // Множитель скорости от эффектов замедления (например, сферы Земли мага).
  slowFactor() {
    if (!(this.slowTimer > 0)) return 1;
    return clamp(Number.isFinite(this.slowMul) ? this.slowMul : 1, 0.1, 1);
  }

  takeDamage(amount, game, opts = {}) {
    if (this.dead) return 0;
    if (!Number.isFinite(amount)) return 0;
    const dmg = Math.max(1, Math.round(amount));
    this.hp -= dmg;
    this.flash = 1;
    if (game) game.damageDealt = (game.damageDealt || 0) + dmg;

    if (opts.knockback) {
      this.applyImpulse(opts.knockback.x, opts.knockback.y);
    }
    if (opts.stun) {
      const s = opts.stun * this.stunScale;
      if (s > 0.01) {
        this.stun = Math.max(this.stun, s);
        if (this.isBoss && this.state === 'charge') {
          // Рывок босса не прерывается оглушением.
        }
      }
    }

    if (!opts.silent) {
      game.effects.text(this.x, this.y - this.radius - 10, String(dmg), {
        color: opts.textColor || '#fff3d6',
        size: opts.big ? 22 : 16,
        life: opts.big ? 0.95 : 0.7,
      });
      game.effects.burst(this.x, this.y, {
        count: opts.isSlash ? 6 : 4,
        colors: opts.colors || ['#ffd166', '#fff3c4', '#fb923c'],
        speed: [70, 210],
        life: [0.16, 0.4],
        size: [1.6, 3.6],
        type: 'spark',
        angle: opts.hitAngle ?? null,
        spread: 1.9,
      });
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.die(game, opts);
      return dmg;
    }

    game.audio.play('hit');
    if (typeof this.onDamaged === 'function') this.onDamaged(game, opts);
    return dmg;
  }

  die(game, opts = {}) {
    if (this.dead) return;
    this.dead = true;
    game.onEnemyKilled(this, opts);
  }
}
