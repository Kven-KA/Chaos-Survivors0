// Игрок: движение, прицеливание, атака, получение урона, опыт и улучшения.

import { GAME, BOUNDS, STAT_CAPS, MAGE, MAGE_SPECS } from '../game/config.js';
import { clamp, rand } from '../core/utils.js';
import { CLASSES, createBasePlayerState, normalizeMode } from './classes.js';
import { applyUpgrade as applyUpgradeToState } from '../game/upgrades.js';

function finiteMul(value, fallback = 1) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export class Player {
  constructor(classId, x, y, mode = 'classic') {
    Object.assign(this, createBasePlayerState(classId));
    this.mode = normalizeMode(mode);

    this.x = x;
    this.y = y;
    this.facing = 0;
    this.attackTimer = 0;
    this.iframes = 0;
    this.hurtFlash = 0;
    this.dead = false;
    this.slowTimer = 0;
    this.slowMul = 1;
    this.regenTimer = 0;

    // Анимация взмаха мечника
    this.slashAnim = 0;
    this.slashDuration = 0.26;
    this.slashArc = this.arc || 0;
    this.slashSign = 1;

    // Анимация шага
    this.moving = false;
    this.movePhase = 0;

    // Сетевое управление (для союзников в кооперативе): {x,y,angle,firing}.
    this.netInput = null;
    this.isAlly = false;

    this.dustTimer = 0;

    // Маг 2.1: постоянная управляемая сфера, мана и усиление.
    this.empowered = false;
    this.manaExhausted = false;
    this._earthApplied = false;
    this._earthHpBonus = 0;
    this._earthDrBonus = 0;
    this.sphere = null;
    if (CLASSES[this.classId]?.attackKind === 'sphere') {
      const idleDist = this.getSphereRange() * MAGE.base.idleDistanceFactor;
      this.sphere = {
        x: clamp(x + Math.cos(this.facing) * idleDist, BOUNDS.minX, BOUNDS.maxX),
        y: clamp(y + Math.sin(this.facing) * idleDist, BOUNDS.minY, BOUNDS.maxY),
        radius: this.sphereRadius,
        attackRadius: this.sphereAttackRadius,
        tickTimer: 0.18,
        pulseAnim: 0,
        empowered: false,
      };
    }
  }

  get attackCooldown() {
    return 1 / Math.max(0.1, this.attackSpeed);
  }

  get isMage() {
    return CLASSES[this.classId]?.attackKind === 'sphere';
  }

  // Прогресс взмаха 0..1 или -1, если взмаха нет.
  getSlashProgress() {
    if (this.slashAnim <= 0) return -1;
    return clamp(1 - this.slashAnim / this.slashDuration, 0, 1);
  }

  // ------------------------------------------------------------ Маг 2.1
  getMageSpec() {
    return MAGE[this.mageElement] || MAGE.neutral;
  }

  getSphereRange() {
    const value = Number.isFinite(this.range) ? this.range : 430;
    return clamp(value, 60, STAT_CAPS.mageRange);
  }

  getSphereRadius() {
    const base = Number.isFinite(this.sphereRadius) ? this.sphereRadius : MAGE.base.radius;
    const emp = this.empowered ? MAGE.empowered.radiusMul : 1;
    return clamp(base * emp, 6, 120);
  }

  getSphereAttackRadius() {
    const base = Number.isFinite(this.sphereAttackRadius) ? this.sphereAttackRadius : MAGE.base.attackRadius;
    const spec = this.getMageSpec();
    const areaMul = Number.isFinite(this.sphereAreaMul) ? clamp(this.sphereAreaMul, 0.5, 3) : 1;
    const emp = this.empowered ? MAGE.empowered.areaMul : 1;
    return clamp(base * (spec.areaMul || 1) * areaMul * emp, 20, STAT_CAPS.sphereArea);
  }

  getSphereTickInterval() {
    const base = Number.isFinite(this.sphereTickInterval) ? this.sphereTickInterval : 0.42;
    const as = Number.isFinite(this.attackSpeed) ? clamp(this.attackSpeed, 0.1, STAT_CAPS.attackSpeed) : 2.2;
    return clamp((base * 2.2) / as, 0.08, 2);
  }

  // Выбор стихии мага. До выбора сфера нейтральная (голубая).
  setMageElement(elementId) {
    if (!this.isMage) return false;
    let id = elementId;
    if (id === 'neutral' || id === undefined) id = null;
    if (id !== null && !MAGE_SPECS.includes(id)) return false;
    if (this.mageElement === id) return true;

    // Снимаем прежние бонусы Земли, если стихия меняется.
    if (this._earthApplied) {
      this.maxHp = Math.max(1, this.maxHp - this._earthHpBonus);
      this.hp = Math.min(this.hp, this.maxHp);
      this.damageReduction = Math.max(0, (this.damageReduction || 0) - this._earthDrBonus);
      this._earthApplied = false;
      this._earthHpBonus = 0;
      this._earthDrBonus = 0;
    }

    this.mageElement = id;
    if (id === 'earth') {
      const spec = MAGE.earth;
      const before = this.maxHp;
      const next = clamp(this.maxHp * (spec.hpMul || 1), 1, STAT_CAPS.maxHp);
      const added = next - before;
      this.maxHp = next;
      if (added > 0) this.hp = Math.min(this.maxHp, this.hp + added);
      const drBefore = Number.isFinite(this.damageReduction) ? this.damageReduction : 0;
      const drNext = clamp(drBefore + (spec.damageReduction || 0), 0, STAT_CAPS.damageReduction);
      this._earthApplied = true;
      this._earthHpBonus = added;
      this._earthDrBonus = drNext - drBefore;
      this.damageReduction = drNext;
    }
    return true;
  }

  updateMageSphere(dt, game, aim) {
    if (!this.sphere) return;
    const sphere = this.sphere;
    const range = this.getSphereRange();

    // Очки прицела: мышь/палец задают точку, стик — направление и дальность.
    let tx;
    let ty;
    if (aim) {
      if (Number.isFinite(aim.worldX) && Number.isFinite(aim.worldY)) {
        tx = aim.worldX;
        ty = aim.worldY;
      } else {
        const ang = Number.isFinite(aim.angle) ? aim.angle : this.facing;
        let dist;
        if (aim.stick) {
          const len = Number.isFinite(aim.stickLen) ? clamp(aim.stickLen, 0, 1) : 1;
          dist = range * clamp(0.28 + 0.72 * len, 0.28, 1);
        } else {
          dist = range * MAGE.base.idleDistanceFactor;
        }
        tx = this.x + Math.cos(ang) * dist;
        ty = this.y + Math.sin(ang) * dist;
      }
      if (Number.isFinite(aim.angle)) this.facing = aim.angle;
    } else {
      const dist = range * MAGE.base.idleDistanceFactor;
      tx = this.x + Math.cos(this.facing) * dist;
      ty = this.y + Math.sin(this.facing) * dist;
    }

    // Точка прицела не может быть дальше range от игрока.
    let dx = tx - this.x;
    let dy = ty - this.y;
    let d = Math.hypot(dx, dy);
    if (d > range && d > 0.0001) {
      tx = this.x + (dx / d) * range;
      ty = this.y + (dy / d) * range;
    }
    tx = clamp(tx, BOUNDS.minX + 8, BOUNDS.maxX - 8);
    ty = clamp(ty, BOUNDS.minY + 8, BOUNDS.maxY - 8);
    dx = tx - this.x;
    dy = ty - this.y;
    d = Math.hypot(dx, dy);
    if (d > range && d > 0.0001) {
      tx = this.x + (dx / d) * range;
      ty = this.y + (dy / d) * range;
    }

    // Плавное движение сферы к цели.
    const sdx = tx - sphere.x;
    const sdy = ty - sphere.y;
    const sd = Math.hypot(sdx, sdy);
    if (sd > 0.0001) {
      const step = Math.min(sd, MAGE.base.followSpeed * dt);
      sphere.x += (sdx / sd) * step;
      sphere.y += (sdy / sd) * step;
    }

    // Страховка: сфера всегда в пределах range от игрока и на арене.
    let ex = sphere.x - this.x;
    let ey = sphere.y - this.y;
    const ed = Math.hypot(ex, ey);
    if (ed > range && ed > 0.0001) {
      ex = (ex / ed) * range;
      ey = (ey / ed) * range;
      sphere.x = this.x + ex;
      sphere.y = this.y + ey;
    }
    sphere.x = clamp(sphere.x, BOUNDS.minX + 8, BOUNDS.maxX - 8);
    sphere.y = clamp(sphere.y, BOUNDS.minY + 8, BOUNDS.maxY - 8);

    sphere.empowered = this.empowered;
    sphere.radius = this.getSphereRadius();
    sphere.attackRadius = this.getSphereAttackRadius();

    if (sphere.pulseAnim > 0) sphere.pulseAnim = Math.max(0, sphere.pulseAnim - dt * 3.2);

    // Периодический урон по области вокруг сферы.
    sphere.tickTimer -= dt;
    if (sphere.tickTimer <= 0) {
      const interval = this.getSphereTickInterval();
      sphere.tickTimer = interval;
      if (game && game.combat && typeof game.combat.mageSphereTick === 'function') {
        game.combat.mageSphereTick(this, game, this.empowered);
      }
      sphere.pulseAnim = 1;
    }
  }

  updateMageMana(dt, aim) {
    const wantEmpower = !!(aim && (aim.empower === true || aim.firing === true));
    if (this.manaExhausted && !wantEmpower) this.manaExhausted = false;

    const maxMana = Number.isFinite(this.maxMana) ? Math.max(0, this.maxMana) : 0;
    if (maxMana <= 0) {
      this.mana = 0;
      this.empowered = false;
      return;
    }

    const costMul = Number.isFinite(this.manaCostMul) ? clamp(this.manaCostMul, 0.05, 5) : 1;
    const canEmpower = wantEmpower && !this.manaExhausted && this.mana > 0;
    if (canEmpower) {
      this.empowered = true;
      const drain = (Number.isFinite(this.empoweredDrain) ? this.empoweredDrain : MAGE.empowered.drainPerSecond) * costMul;
      this.mana = Math.max(0, this.mana - Math.max(0.01, drain) * dt);
      if (this.mana <= 0) {
        this.mana = 0;
        this.empowered = false;
        this.manaExhausted = true;
      }
    } else {
      this.empowered = false;
      const regen = Number.isFinite(this.manaRegen) ? Math.max(0, this.manaRegen) : 0;
      this.mana = Math.min(maxMana, this.mana + regen * dt);
    }
  }

  update(dt, game) {
    if (this.dead) return;

    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this.iframes = Math.max(0, this.iframes - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 4.5);
    this.slashAnim = Math.max(0, this.slashAnim - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.slowTimer <= 0) this.slowMul = 1;

    // Пассивная регенерация (жрица, улучшения).
    if (this.regen > 0 && this.hp < this.maxHp && this.hp > 0) {
      this.regenTimer += dt;
      if (this.regenTimer >= 0.5) {
        this.regenTimer -= 0.5;
        this.hp = Math.min(this.maxHp, this.hp + this.regen * 0.5);
      }
    }

    // Сетевое управление (для союзников в кооперативе): {x,y,angle,firing}.
    // Если игрок — союзник, ввод берётся из netInput.
    let input = game.input;
    if (this.netInput) {
      const ni = this.netInput;
      input = {
        getMove: () => ({ x: ni.x || 0, y: ni.y || 0 }),
        getAim: () => ({ angle: Number.isFinite(ni.angle) ? ni.angle : 0, firing: !!ni.firing }),
      };
    }
    const move = input.getMove();
    const mag = Math.min(1, Math.hypot(move.x, move.y));
    this.moving = mag > 0.06;
    const chaosMul =
      game && typeof game.playerSpeedMultiplier === 'function' ? game.playerSpeedMultiplier() : 1;
    const slowResist = Number.isFinite(this.slowResist) ? clamp(this.slowResist, 0, 0.9) : 0;
    const slowFactor =
      this.slowTimer > 0
        ? 1 - (1 - clamp(Number.isFinite(this.slowMul) ? this.slowMul : 1, 0, 1)) * (1 - slowResist)
        : 1;
    const moveSpeed = this.speed * slowFactor * finiteMul(chaosMul);

    if (this.moving) {
      this.x += move.x * moveSpeed * dt;
      this.y += move.y * moveSpeed * dt;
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
          vy: -move.y * 26 + rand(-18, 8),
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

    if (this.isMage) {
      this.updateMageMana(dt, aim);
      if (aim && Number.isFinite(aim.angle)) this.facing = aim.angle;
      this.updateMageSphere(dt, game, aim);
      return;
    }

    if (aim) {
      this.facing = aim.angle;
      if (aim.firing && this.attackTimer <= 0) {
        this.performAttack(game);
      }
    }
  }

  performAttack(game) {
    const mul =
      game && typeof game.playerAttackSpeedMultiplier === 'function'
        ? finiteMul(game.playerAttackSpeedMultiplier())
        : 1;
    this.attackTimer = this.attackCooldown / mul;
    const def = CLASSES[this.classId];
    const kind = def ? def.attackKind : 'slash';

    if (kind === 'arrow') {
      game.combat.fireArrows(this, game);
    } else if (kind === 'bolt') {
      game.combat.fireBolts(this, game);
    } else if (kind === 'sphere') {
      if (game.combat && typeof game.combat.mageSphereTick === 'function') {
        game.combat.mageSphereTick(this, game, this.empowered);
      }
    } else if (kind === 'pulse') {
      this.slashAnim = this.slashDuration;
      this.slashArc = Math.PI * 2;
      game.combat.playerPulse(this, game);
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

    // Убийца: шанс полностью уклониться от атаки.
    const dodge = Number.isFinite(this.dodgeChance) ? clamp(this.dodgeChance, 0, 0.8) : 0;
    if (dodge > 0 && !opts.ignoreDodge && Math.random() < dodge) {
      this.iframes = Math.max(this.iframes, 0.22);
      if (game && game.effects) {
        game.effects.text(this.x, this.y - 34, 'УКЛОНЕНИЕ', { color: '#f9a8d4', size: 16, life: 0.65 });
      }
      return false;
    }

    const reduction = Number.isFinite(this.damageReduction) ? clamp(this.damageReduction, 0, 0.8) : 0;
    let dmg = Math.max(1, Math.round(amount * (1 - reduction)));

    // Щит поглощает урон до здоровья.
    if (Number.isFinite(this.shield) && this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
      if (absorbed > 0) {
        game.effects.text(this.x, this.y - 34, `щит −${Math.round(absorbed)}`, {
          color: '#93c5fd',
          size: 15,
          life: 0.7,
        });
      }
    }

    if (dmg > 0) this.hp = Math.max(0, this.hp - dmg);
    this.iframes = GAME.playerHitIFrames;
    this.hurtFlash = 1;

    game.audio.play('hurt');
    game.effects.flash('255, 45, 45', Math.min(0.5, 0.2 + dmg / 95), 3.2);
    game.effects.shake(5 + Math.min(10, dmg * 0.22));
    if (dmg > 0) {
      game.effects.text(this.x, this.y - 34, `-${dmg}`, { color: '#ff6b6b', size: 20, life: 0.85 });
    }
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
      if (this.isAlly && typeof game.onAllyDeath === 'function') game.onAllyDeath(this);
      else if (typeof game.onPlayerDeath === 'function') game.onPlayerDeath();
    } else if (opts.attacker && !opts.attacker.dead && Number.isFinite(this.thorns) && this.thorns > 0) {
      // Шипы защитника возвращают часть полученного урона атакующему.
      const reflect = Math.round(dmg * clamp(this.thorns, 0, STAT_CAPS.thorns));
      if (reflect > 0) opts.attacker.takeDamage(reflect, game, { silent: true, source: 'thorns' });
    }
    return true;
  }

  heal(amount, opts = {}) {
    if (this.dead) return;
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const raw = opts && opts.raw === true;
    const power = raw
      ? 1
      : Number.isFinite(this.healingPower)
        ? clamp(this.healingPower, 0, 10)
        : 1;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount * power);
    return this.hp - before;
  }

  gainXp(amount, game) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.xp += amount;
    let leveled = false;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.xpToNext = GAME.xpBase + (this.level - 1) * GAME.xpStep;
      const def = CLASSES[this.classId];
      const hpGrow = def && def.hpPerLevel ? def.hpPerLevel : GAME.levelUpMaxHp;
      const healAmt = def && def.healPerLevel ? def.healPerLevel : GAME.levelUpHeal;
      this.maxHp = Math.min(STAT_CAPS.maxHp, this.maxHp + hpGrow);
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
    if (this.mageElement) {
      // Пересчитать визуальные параметры сферы после усилений.
      if (this.sphere) {
        this.sphere.radius = this.getSphereRadius();
        this.sphere.attackRadius = this.getSphereAttackRadius();
      }
    }
    if (typeof game?.onUpgradeApplied === 'function') game.onUpgradeApplied(upgrade);
  }
}
