// Игрок: движение, прицеливание, атака, получение урона, опыт и улучшения.

import { GAME, BOUNDS } from '../game/config.js';
import { clamp, rand } from '../core/utils.js';
import { CLASSES, createBasePlayerState } from './classes.js';
import { applyUpgrade as applyUpgradeToState } from '../game/upgrades.js';

export class Player {
  constructor(classId, x, y, mode = 'classic') {
    Object.assign(this, createBasePlayerState(classId));
    this.mode = mode === 'endless' ? 'endless' : 'classic';

    this.x = x;
    this.y = y;
    this.facing = 0;
    this.attackTimer = 0;
    this.iframes = 0;
    this.hurtFlash = 0;
    this.dead = false;

    // Анимация взмаха мечника
    this.slashAnim = 0;
    this.slashDuration = 0.26;
    this.slashArc = this.arc || 0;
    this.slashSign = 1;

    // Анимация шага
    this.moving = false;
    this.movePhase = 0;

    this.dustTimer = 0;
  }

  get attackCooldown() {
    return 1 / Math.max(0.1, this.attackSpeed);
  }

  // Прогресс взмаха 0..1 или -1, если взмаха нет.
  getSlashProgress() {
    if (this.slashAnim <= 0) return -1;
    return clamp(1 - this.slashAnim / this.slashDuration, 0, 1);
  }

  update(dt, game) {
    if (this.dead) return;

    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this.iframes = Math.max(0, this.iframes - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 4.5);
    this.slashAnim = Math.max(0, this.slashAnim - dt);

    const input = game.input;
    const move = input.getMove();
    const mag = Math.min(1, Math.hypot(move.x, move.y));
    this.moving = mag > 0.06;

    if (this.moving) {
      this.x += move.x * this.speed * dt;
      this.y += move.y * this.speed * dt;
      this.movePhase += dt * 11 * (0.55 + mag * 0.45);

      // Пыль из-под ног
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.09;
        game.effects.addParticle({
          type: 'smoke',
          x: this.x - move.x * 14 + rand(-5, 5),
          y: this.y + 10 + rand(-4, 4),
          vx: -move.x * 26 + rand(-14, 14),
          vy: -move.y * 26 - 12 + rand(-8, 8),
          life: 0.42,
          maxLife: 0.42,
          size: rand(4, 7),
          color: '#6b6480',
          drag: 2.2,
          gravity: 0,
        });
      }
    }

    const r = this.radius;
    this.x = clamp(this.x, BOUNDS.minX + r, BOUNDS.maxX - r);
    this.y = clamp(this.y, BOUNDS.minY + r, BOUNDS.maxY - r);

    // Прицеливание и атака
    const aim = input.getAim(this, game.camera);
    if (aim) {
      this.facing = aim.angle;
      if (aim.firing && this.attackTimer <= 0) {
        this.performAttack(game);
      }
    }
  }

  performAttack(game) {
    this.attackTimer = this.attackCooldown;

    if (this.classId === 'archer') {
      game.combat.fireArrows(this, game);
    } else {
      this.slashAnim = this.slashDuration;
      this.slashArc = this.arc;
      game.combat.playerSlash(this, game);
    }
  }

  takeDamage(amount, game, opts = {}) {
    if (this.dead) return false;
    // Защита от некорректного урона (NaN/Infinity): иначе здоровье «залипает» в NaN.
    if (!Number.isFinite(amount)) return false;
    if (this.iframes > 0 && !opts.ignoreIFrames) return false;

    const reduction = Number.isFinite(this.damageReduction) ? clamp(this.damageReduction, 0, 0.8) : 0;
    const dmg = Math.max(1, Math.round(amount * (1 - reduction)));
    this.hp = Math.max(0, this.hp - dmg);
    this.iframes = GAME.playerHitIFrames;
    this.hurtFlash = 1;

    game.audio.play('hurt');
    game.effects.flash('255, 45, 45', Math.min(0.5, 0.2 + dmg / 95), 3.2);
    game.effects.shake(5 + Math.min(10, dmg * 0.22));
    game.effects.text(this.x, this.y - 34, `-${dmg}`, { color: '#ff6b6b', size: 20, life: 0.85 });
    game.effects.burst(this.x, this.y, {
      count: 9,
      colors: ['#ff5c5c', '#ffb4a2', '#7f1d1d'],
      speed: [70, 220],
      life: [0.25, 0.5],
      size: [2, 4.5],
      type: 'spark',
    });
    if (typeof game.onPlayerDamaged === 'function') game.onPlayerDamaged(dmg);

    if (this.hp <= 0) {
      this.dead = true;
      game.onPlayerDeath();
    }
    return true;
  }

  heal(amount) {
    if (this.dead) return;
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const power = Number.isFinite(this.healingPower) ? clamp(this.healingPower, 0, 10) : 1;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount * power);
    return this.hp - before;
  }

  gainXp(amount, game) {
    this.xp += amount;
    let leveled = false;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.xpToNext = GAME.xpBase + (this.level - 1) * GAME.xpStep;
      const def = CLASSES[this.classId];
      const hpGrow = def && def.hpPerLevel ? def.hpPerLevel : GAME.levelUpMaxHp;
      const healAmt = def && def.healPerLevel ? def.healPerLevel : GAME.levelUpHeal;
      this.maxHp += hpGrow;
      this.heal(healAmt);
      leveled = true;
    }
    if (leveled) {
      game.audio.play('levelup');
      game.effects.ring(this.x, this.y, { startRadius: 18, endRadius: 112, life: 0.55, width: 5, color: '110, 231, 183' });
      game.effects.burst(this.x, this.y, {
        count: 16,
        colors: ['#6ee7b7', '#a7f3d0', '#fef3c7'],
        speed: [60, 230],
        life: [0.4, 0.8],
        size: [2, 4.5],
        type: 'ember',
      });
      game.effects.text(this.x, this.y - 46, `Уровень ${this.level}!`, { color: '#a7f3d0', size: 18, life: 1.15 });
      if (typeof game.onLevelUp === 'function') game.onLevelUp(this.level);
    }
  }

  applyUpgrade(upgrade, game) {
    applyUpgradeToState(this, upgrade);
    this.hp = Math.min(this.hp, this.maxHp);
    this.attackTimer = Math.min(this.attackTimer, this.attackCooldown);
    if (typeof game.onUpgradeApplied === 'function') game.onUpgradeApplied(upgrade);
  }
}
